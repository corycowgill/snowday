/** Which GPU-process tasks block the screen while loading. node tools/gpu-trace.mjs [url] */
import { chromium } from 'playwright';
import { readFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const f = join(tmpdir(), 'snow-trace.json'), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
await b.startTracing(p, { path: f, categories: ['gpu', 'gpu.angle', 'disabled-by-default-gpu.service', 'toplevel', 'viz', 'blink.user_timing', '__metadata'] });
await p.goto(process.argv[2] ?? 'http://127.0.0.1:5173/?debug'); if (process.argv.includes('--blank')) await p.waitForTimeout(5000); else await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 120000 }); await b.stopTracing(); await b.close();
const ev = JSON.parse(readFileSync(f)).traceEvents; rmSync(f);
const names = new Map(), procs = new Map(); for (const e of ev) { if (e.name === 'thread_name') names.set(e.pid + ':' + e.tid, e.args.name); if (e.name === 'process_name') procs.set(e.pid, e.args.name); }
const zero = Math.min(...ev.filter((e) => e.name.startsWith?.('boot:')).map((e) => e.ts)) || 0;
for (const e of ev) if (e.name.startsWith?.('boot:')) console.log('mark', ((e.ts - zero) / 1e3) | 0, e.name);
const long = ev.filter((e) => e.ph === 'X' && e.dur > 100000 && names.get(e.pid + ':' + e.tid) === 'CrGpuMain' && !/RunTask|ExecuteDeferred|RendererMain|::Flush|OnAsyncFlush/.test(e.name)).sort((a, c) => a.ts - c.ts);
for (const e of long.slice(0, 90)) console.log(((e.ts - zero) / 1e3) | 0, (e.dur / 1e3) | 0, names.get(e.pid + ':' + e.tid), e.name, JSON.stringify(e.args ?? {}).slice(0, 110));
