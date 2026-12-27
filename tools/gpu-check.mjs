/** Is WebGL usable on this machine right now? Run before blaming the game for a hang. */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage(), t = Date.now();
  console.log(await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return g ? g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : 'no webgl2'; }), Date.now() - t, 'ms');
} catch (e) { console.log('FAILED', e.message.slice(0, 200)); } finally { await b.close(); }
