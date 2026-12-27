/** Where the loading time goes. Usage: node tools/boot-time.mjs [url] */
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:5173/?debug';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.setDefaultTimeout(180000);
  const cdp = await p.context().newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 2000 }); await cdp.send('Profiler.start');
  const t0 = Date.now(); await p.goto(url); console.log('html+modules', Date.now() - t0);
  await p.waitForFunction(() => window.__game?.state === 'title'); console.log('title', Date.now() - t0);
  console.log('stages (ms, name, programs)', await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => m.name.startsWith('boot:')).map((m) => Math.round(m.startTime) + ' ' + m.name.slice(5)).join(' | ')));
  const { profile } = await cdp.send('Profiler.stop'), self = new Map(), by = new Map(), node = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000));
  for (const [id, ms] of self) { const f = node.get(id).callFrame, k = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-3).join('/').split('?')[0]}:${f.lineNumber + 1}`; by.set(k, (by.get(k) ?? 0) + ms); }
  for (const [k, ms] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log(String(Math.round(ms)).padStart(7), k);
  // blocking shader links, by the project code that caused them
  const up = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  const who = new Map(); for (const [id, ms] of self) if (node.get(id).callFrame.functionName === 'onFirstUse') { const t = []; for (let i = id; i !== undefined && t.length < 3; i = up.get(i)) { const f = node.get(i).callFrame; if (f.url.includes('/src/') || /Pass|Composer|n8ao|troika/i.test(f.functionName + f.url)) t.push(`${f.functionName} ${f.url.split('/').slice(-2).join('/').split('?')[0]}:${f.lineNumber + 1}`); } const k = t.join(' < '); who.set(k, (who.get(k) ?? 0) + ms); }
  console.log('blocking links by caller'); for (const [k, ms] of [...who].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(String(Math.round(ms)).padStart(7), k);
  const res = await p.evaluate(() => performance.getEntriesByType('resource').map((r) => [Math.round(r.startTime), Math.round(r.duration), r.encodedBodySize, r.name.split('/').slice(3).join('/')]));
  console.log(res.length, 'requests', (res.reduce((a, r) => a + r[2], 0) / 1e6).toFixed(1), 'MB'); for (const r of res.sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(r.join(' '));
} catch (e) { console.log('FAILED', e.message); } finally { await b.close(); }
