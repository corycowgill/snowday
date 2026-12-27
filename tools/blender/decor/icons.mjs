/**
 * Renders the decoration-bag icons with the real game materials (dev server must be running).
 *   node tools/blender/decor/icons.mjs [url]
 * -> public/textures/ui-decor/<id>.png (256, straight alpha), atlas.png (5 x 4 cells) and atlas.json
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../../public/textures/ui-decor/', import.meta.url));
const url = process.argv[2] ?? 'http://127.0.0.1:5173/dev/decor.html';
/** id: [yaw, pitch, tilt] in radians */
const POSE = {
  carrot: [0.35, 0.25, 0], coal: [0.5, 0.45, 0], button: [0.38, 0.22, 0.1], pebble: [0.5, 0.45, 0], stick: [0.25, 0.1, -0.6],
  mitten: [0.3, 0.15, -0.2], scarf: [0.2, 0.3, 0], tophat: [-0.35, 0.28, 0.12], beanie: [0.4, 0.2, 0.12], earmuffs: [0.55, 0.12, 0],
  bucket: [0.35, 0.25, -0.12], sunglasses: [0.42, 0.3, -0.05], pipe: [1.15, 0.3, 0], pinecone: [0.4, 0.25, -0.35], broom: [0.15, 0.1, -0.7],
  umbrella: [0.4, 0.42, -0.35], bowtie: [0.25, 0.2, -0.1], lights: [0.2, 0.5, 0], boots: [0.65, 0.35, 0], birdie: [0.75, 0.15, 0],
};
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(url);
  await p.waitForFunction('window.dev && window.dev.ready');
  const { icons, atlas, json } = await p.evaluate(async (pose) => {
    const dev = window.dev; dev.frozen = true;
    const ids = dev.ids, S = 256, COLS = 5, ROWS = Math.ceil(ids.length / COLS), icons = {}, frames = {};
    const c = document.createElement('canvas'); c.width = COLS * S; c.height = ROWS * S; const g = c.getContext('2d');
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i], u = dev.icon(id, ...pose[id]); icons[id] = u;
      const im = new Image(); im.src = u; await im.decode();
      const x = (i % COLS) * S, y = Math.floor(i / COLS) * S; g.drawImage(im, x, y); frames[id] = { x, y, w: S, h: S };
    }
    return { icons, atlas: c.toDataURL('image/png'), json: { image: 'atlas.png', width: c.width, height: c.height, cell: S, frames } };
  }, POSE);
  const save = (f, d) => writeFileSync(OUT + f, Buffer.from(d.split(',')[1], 'base64'));
  for (const [id, d] of Object.entries(icons)) save(`${id}.png`, d);
  save('atlas.png', atlas); writeFileSync(OUT + 'atlas.json', JSON.stringify(json, null, 1));
  console.log('icons', Object.keys(icons).length);
} finally { await b.close(); }
