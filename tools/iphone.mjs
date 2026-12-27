/** Opens the game in Safari's engine at iPhone size and reports what it can do. node tools/iphone.mjs [url] */
import { webkit, devices } from 'playwright';
const b = await webkit.launch(), c = await b.newContext({ ...devices['iPhone 15 landscape'] }), p = await c.newPage();
const log = new Map(); p.on('console', (m) => { if (m.type() !== 'log') log.set(m.type() + ' ' + m.text().slice(0, 400), 1); }); p.on('pageerror', (e) => log.set('PAGEERROR ' + String(e.stack ?? e).slice(0, 500), 1));
try {
  await p.goto(process.argv[2] ?? 'http://127.0.0.1:4180/?debug');
  console.log(JSON.stringify(await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return { ua: navigator.userAgent.slice(0, 90), gl: !!g, gpu: g?.getParameter(g.RENDERER), ext: g?.getSupportedExtensions().filter((e) => /float|parallel|timer/.test(e)), ogg: new Audio().canPlayType('audio/ogg; codecs=opus'), coarse: matchMedia('(pointer: coarse)').matches, size: [innerWidth, innerHeight, devicePixelRatio] }; })));
  await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 180000 }); await p.waitForTimeout(3000); await p.screenshot({ path: 'shots/iphone-title.png' });
  console.log(JSON.stringify(await p.evaluate(() => ({ t: Math.round(performance.now()), ...window.__game.stats }))));
} catch (e) { console.log('FAILED', e.message.slice(0, 600)); await p.screenshot({ path: 'shots/iphone-fail.png' }).catch(() => {}); } finally { for (const l of log.keys()) console.log(l); await b.close(); }
