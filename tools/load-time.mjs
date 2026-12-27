import { chromium } from 'playwright'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const d = mkdtempSync(join(tmpdir(), 'snow-'));
for (const n of ['first', 'second', 'third']) { const c = await chromium.launchPersistentContext(d, { channel: 'chrome', headless: true, viewport: { width: 1600, height: 900 }, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
 const p = await c.newPage(), t = Date.now(); await p.goto(process.argv[2]); await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 120000 }); console.log(n, 'visit to title', ((Date.now() - t) / 1000).toFixed(1), 's'); await p.waitForTimeout(3000); await c.close(); }
