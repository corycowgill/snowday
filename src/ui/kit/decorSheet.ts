/** Decoration pictures: the props artist's PNGs when they exist, a felt initial when they do not. */
import * as THREE from 'three';
import { DECOR } from '../../core/decor';
import { circ, sew } from './embroider';

const FELT = ['#f2442e', '#ffb000', '#1f8a7c', '#7a6fc4', '#3f8fe0', '#ff8a5c'];
export const decorCell = (id: string) => Math.max(0, DECOR.findIndex((d) => d.id === id));
export async function loadDecorSheet(font: string): Promise<THREE.CanvasTexture> {
  const cv = new OffscreenCanvas(2048, 2048), g = cv.getContext('2d', { willReadFrequently: true })!, base = `${import.meta.env.BASE_URL}textures/ui-decor/`;
  const fetchImg = async (u: string) => { try { const r = await fetch(u); if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image')) return null; return await createImageBitmap(await r.blob()); } catch { return null; } };
  const imgs = await Promise.all(DECOR.map((d) => fetchImg(`${base}${d.id}.png`)));
  DECOR.forEach((d, i) => {
    g.save(); g.translate((i % 8) * 256, Math.floor(i / 8) * 256); const im = imgs[i];
    if (im) { const s = Math.min(232 / im.width, 232 / im.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 128 - (im.width * s) / 2, 128 - (im.height * s) / 2, im.width * s, im.height * s); im.close(); }
    else { g.scale(2.56, 2.56); sew(g, circ(50, 50, 36), FELT[i % FELT.length], { angle: 0.5 + i, border: 6, edge: '#fff1dc' }); g.font = `44px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(30,12,60,.45)'; g.fillText(d.name[0], 50, 54.5); g.fillStyle = '#fff6ec'; g.fillText(d.name[0], 50, 52.5); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv as unknown as HTMLCanvasElement); t.premultiplyAlpha = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
