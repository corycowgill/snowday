/** What the screen really shows during the intro and loading: gaps between frames the compositor put out. node tools/intro-smooth.mjs [url] */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } }), c = await p.context().newCDPSession(p), at = [];
  c.on('Page.screencastFrame', (e) => { at.push(e.metadata.timestamp * 1000); c.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); });
  await p.goto('about:blank'); await c.send('Page.startScreencast', { format: 'jpeg', quality: 20, maxWidth: 320, maxHeight: 180 });
  await p.addInitScript(() => addEventListener('playing', () => (window.on = performance.now()), { capture: true, once: true }));
  await p.goto(process.argv[2] ?? 'http://127.0.0.1:4180/?debug&intro', { waitUntil: 'commit' }); const o = await p.evaluate(() => performance.timeOrigin);
  await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 120000 });
  const r = await p.evaluate(() => ({ playing: Math.round(window.on), title: Math.round(performance.now()), q: performance.getEntriesByName('boot:ui:7')[0]?.startTime }));
  const f = at.map((x) => x - o).filter((x) => x > 0), gaps = f.slice(1).map((x, i) => [Math.round(f[i]), Math.round(x - f[i])]).filter((g) => g[1] > 200);
  console.log(JSON.stringify(r), 'frames', f.length, 'first', Math.round(f[0]), 'gaps over 200 ms', JSON.stringify(gaps));
} finally { await b.close(); }
