/** How long the loading screen freezes: gaps between animation frames until the title. node tools/stalls.mjs [url] */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.addInitScript(() => { const g = (window.__gaps = []); let l = performance.now(); const f = (t) => { if (t - l > 150) g.push([Math.round(l), Math.round(t - l)]); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await p.goto(process.argv[2] ?? 'http://127.0.0.1:5173/?debug'); await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 120000 });
  const r = await p.evaluate(() => ({ t: Math.round(performance.now()), gaps: window.__gaps, marks: performance.getEntriesByType('mark').filter((m) => m.name.startsWith('boot:')).map((m) => [Math.round(m.startTime), m.name.slice(5)]) }));
  console.log('title at', r.t, 'ms; frozen', r.gaps.reduce((a, g) => a + g[1], 0), 'ms; worst', Math.max(0, ...r.gaps.map((g) => g[1])), 'ms'); console.log('gaps [start, length]', JSON.stringify(r.gaps)); console.log('stages', JSON.stringify(r.marks));
} finally { await b.close(); }
