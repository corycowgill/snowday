/** Scores the ready-made snowmen on every day. Usage: node tools/balance.mjs */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  for (const day of [0, 1, 2]) for (const [demo, dress] of [['good', 4], ['good', 14], ['huge', 14]]) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(240000);
    p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200)));
    await p.goto(`http://127.0.0.1:5173/dev/game.html?debug&phase=survival&day=${day}&hour=12&demo=${demo}&dress=${dress}`);
    await p.waitForFunction(() => window.ready && window.__game.state === 'results' && window.__game.model.results);
    const r = await p.evaluate(() => window.__game.model.results);
    console.log(JSON.stringify({ day, demo, dress, stars: r.stars, total: r.total, h: +r.height.toFixed(2), until: +r.survivedUntil.toFixed(1), lines: r.lines.map((l) => l.label + ':' + l.points).join(' ') }));
    await p.close();
  }
} catch (e) { console.log('FAILED', e.message); } finally { await b.close(); }
