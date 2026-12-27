import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try { const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), t = Date.now(), T = () => ((Date.now() - t) / 1000).toFixed(1);
p.on('pageerror', (e) => console.log(T(), 'ERR', String(e.stack).slice(0, 500))); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(T(), m.type(), m.text().slice(0, 300), m.location().url)); p.on('response', (r) => r.status() >= 400 && console.log(T(), r.status(), r.url())); p.on('requestfailed', (r) => console.log(T(), 'failed', r.url())); p.on('crash', () => console.log(T(), 'CRASH'));
await p.goto(process.argv[2], { timeout: 60000 }); console.log(T(), 'loaded');
await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 110000 }).then(() => console.log(T(), 'TITLE'), (e) => console.log(T(), e.message.split('\n')[0]));
console.log(await Promise.race([p.evaluate(() => performance.getEntriesByType('mark').map((m) => Math.round(m.startTime) + ' ' + m.name).join(' | ')), new Promise((f) => setTimeout(() => f('page does not answer'), 5000))]));
} catch (e) { console.log('FAILED', e.message.slice(0, 200)); } finally { await b.close(); }
