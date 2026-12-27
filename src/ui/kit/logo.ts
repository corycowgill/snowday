/** Bakes the title lettering into distance and height fields so the shader can sew, stuff and light it. */
import * as THREE from 'three';
import { rng } from './noise';

/** exact squared euclidean distance (Felzenszwalb) from every pixel to the nearest pixel where inside==want */
export function edt(mask: Uint8Array, w: number, h: number, want: number): Float32Array {
  const INF = 1e9, d = new Float32Array(w * h), m = Math.max(w, h), f = new Float32Array(m), v = new Int32Array(m), z = new Float32Array(m + 1);
  for (let i = 0; i < d.length; i++) d[i] = (mask[i] > 127 ? 1 : 0) === want ? 0 : INF;
  const pass = (n: number, off: number, step: number) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 0; q < n; q++) f[q] = d[off + q * step];
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const e = q - v[k]; d[off + q * step] = e * e + f[v[k]]; }
  };
  for (let x = 0; x < w; x++) pass(h, x, w);
  for (let y = 0; y < h; y++) pass(w, y * w, 1);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
  return d;
}
const signed = (mask: Uint8Array, w: number, h: number) => {
  const a = edt(mask, w, h, 1), b = edt(mask, w, h, 0);
  for (let i = 0; i < a.length; i++) { const cov = mask[i] / 255; a[i] = cov > 0.02 && cov < 0.98 ? 0.5 - cov : a[i] - b[i] + (a[i] > 0 ? -0.5 : 0.5); }
  return a;
};
function blur(a: Float32Array, w: number, h: number, r: number) {
  const t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x < w; x++) { if (x + r < w) s += a[o + x + r]; if (x - r - 1 >= 0) s -= a[o + x - r - 1]; if (x >= 0) t[o + x] = s / (2 * r + 1); } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h; y++) { if (y + r < h) s += t[(y + r) * w + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x]; if (y >= 0) a[y * w + x] = s / (2 * r + 1); } }
  }
}
export const LOGO = { w: 1152, h: 560, split: 0.558, p0: 0, p1: 0 };

export async function bakeLogo(): Promise<THREE.DataTexture> {
  const face = new FontFace('SBDTitle', `url(${import.meta.env.BASE_URL}fonts/Chango-Regular.woff)`);
  await face.load(); document.fonts.add(face);
  const { w, h } = LOGO, cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.strokeStyle = '#fff';
  const row = (s: string, size: number, cx: number, base: number, gap: number, tilt: number[], lift: number[], fat: number) => {
    g.font = `${size}px SBDTitle`; g.lineWidth = fat;
    const ws = [...s].map((c) => (c === ' ' ? size * 0.2 : g.measureText(c).width)); let x = cx - (ws.reduce((a, b) => a + b, 0) + gap * (s.length - 1)) / 2;
    [...s].forEach((c, i) => { if (c !== ' ') { g.save(); g.translate(x + ws[i] / 2, base + lift[i]); g.rotate(tilt[i]); g.fillText(c, -ws[i] / 2, 0); g.strokeText(c, -ws[i] / 2, 0); g.restore(); } x += ws[i] + gap; });
  };
  row('SNOW', 232, w / 2, 288, 12, [-0.06, 0.035, -0.03, 0.05], [8, -6, 4, 2], 10);
  row('BIG DEAL', 138, w / 2, 468, 7, [-0.04, 0.03, -0.02, 0, 0.03, -0.035, 0.02, 0.05], [2, -3, 3, 0, -2, 3, -3, 4], 6);
  const px = g.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h); for (let i = 0; i < m.length; i++) m[i] = px[i * 4 + 3];
  const sd = signed(m, w, h);
  const pillow = (s: Float32Array, R: number, r: number) => { const o = new Float32Array(s.length); for (let i = 0; i < o.length; i++) { const t = Math.min(1, Math.max(0, -s[i] / R)); o[i] = Math.sqrt(1 - (1 - t) * (1 - t)); } blur(o, w, h, r); return o; };
  const hgt = pillow(sd, 34, 5);
  // Snow settles where the letter faces up: solid here, open air a noisy distance above.
  const r = rng(5), K = 48, ns = new Float32Array(K + 2).map(() => r()), sn = new Uint8Array(w * h);
  const thick = (x: number, y: number) => { const f = (x / w) * K, i = f | 0, t = f - i, s = t * t * (3 - 2 * t); return (15 + 30 * (ns[i] * (1 - s) + ns[i + 1] * s)) * (y > 310 ? 0.46 : 1); };
  for (let x = 0; x < w; x++) {
    let open = 1e3, dep = 1e3;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (sd[i] >= 0) { open++; continue; }
      if (open > 0) { dep = open > 22 ? 0 : 1e3; open = 0; }
      if (dep < 1e3 && dep++ <= thick(x, y)) sn[i] = 255;
    }
  }
  // fatten upward so it sits proud of the letter
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!sn[i]) { for (let k = 1; k <= (y > 310 ? 6 : 10) && y + k < h; k++) if (sn[i + k * w] === 255) { sn[i] = 254; break; } } }
  const soft = Float32Array.from(sn, (v) => (v ? 1 : 0)); blur(soft, w, h, 4); const sm = Uint8Array.from(soft, (v) => Math.min(255, Math.max(0, (v - 0.42) * 6 * 255)));
  const ss = signed(sm, w, h), sh = pillow(ss, 17, 4);
  const out = new Uint8Array(w * h * 2 * 4), q = (v: number) => Math.min(255, Math.max(0, Math.round(v * 255)));
  for (let i = 0, a = 0, b = w * h * 4; i < sd.length; i++, a += 4, b += 4) {
    out[a] = q(sd[i] / 96 + 0.5); out[a + 1] = q(hgt[i]); out[a + 2] = 0; out[a + 3] = q(sd[i] / 160 + 0.5);
    out[b] = q(ss[i] / 96 + 0.5); out[b + 1] = q(sh[i]); out[b + 2] = 0; out[b + 3] = 255;
  }
  const t = new THREE.DataTexture(out, w, h * 2, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
