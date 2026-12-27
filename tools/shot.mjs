/**
 * Screenshot / drive a page in real Chrome with the GPU. Headless; closes itself.
 *   node tools/shot.mjs <url> <outPrefix> [steps.json | inline json | '-'] [--size=1600x900]
 * steps: [{wait:ms}|{shot:"name"}|{key:"w",ms:800}|{down:"w"}|{up:"w"}|{move:[x,y]}|{click:[x,y]}|{mdown:"left"}|{mup:"left"}|{eval:"js expr"}|{until:"js expr",timeout:ms}]
 * With no steps: waits 3 s and takes one shot. Console errors, "[dev]" logs and eval results go to stdout.
 */
import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2), pos = args.filter((a) => !a.startsWith('--'));
const [w, h] = (args.find((a) => a.startsWith('--size='))?.slice(7) ?? '1600x900').split('x').map(Number);
const [url, prefix, s] = pos;
const steps = s && s !== '-' ? JSON.parse(existsSync(s) ? readFileSync(s, 'utf8') : s) : [{ wait: 3000 }, { shot: '' }];
const b = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let code = 0;
try {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  const seen = new Map();
  const log = (t) => { const n = (seen.get(t) ?? 0) + 1; seen.set(t, n); if (n <= 2) console.log(t.slice(0, 1500)); };
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || m.text().startsWith('[dev]')) log(`${m.type()}: ${m.text()}`); });
  p.on('pageerror', (e) => { code = 1; log(`PAGEERROR ${e.stack ?? e}`); });
  await p.goto(url, { waitUntil: 'load' });
  for (const st of steps) {
    if (st.wait) await p.waitForTimeout(st.wait);
    if (st.until) await p.waitForFunction(st.until, null, { timeout: st.timeout ?? 30000 });
    if ('shot' in st) { const f = `${prefix}${st.shot ? '-' + st.shot : ''}.png`; await p.screenshot({ path: f }); console.log('saved', f); }
    if (st.key) { await p.keyboard.down(st.key); await p.waitForTimeout(st.ms ?? 60); await p.keyboard.up(st.key); }
    if (st.down) await p.keyboard.down(st.down);
    if (st.up) await p.keyboard.up(st.up);
    if (st.move) await p.mouse.move(...st.move, { steps: 6 });
    if (st.click) await p.mouse.click(...st.click);
    if (st.mdown) await p.mouse.down({ button: st.mdown });
    if (st.mup) await p.mouse.up({ button: st.mup });
    if (st.eval) console.log('eval:', JSON.stringify(await p.evaluate(st.eval)));
  }
} catch (e) { code = 1; console.log('SHOT FAILED', e); } finally { await b.close(); }
process.exit(code);
