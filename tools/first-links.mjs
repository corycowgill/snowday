/** Which shader programs block the main thread, when, and for how long. node tools/first-links.mjs [url] */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, out = (window.__links = []), src = new WeakMap(), sh = new WeakMap(), born = new WeakMap();
    const ss = P.shaderSource; P.shaderSource = function (s, t) { sh.set(s, (t.match(/#define SHADER_NAME (\S*)/) ?? [])[1] + ' ' + (t.match(/#define SHADER_TYPE (\S*)/) ?? [])[1]); return ss.call(this, s, t); };
    const at = P.attachShader; P.attachShader = function (a, s) { src.set(a, sh.get(s)); return at.call(this, a, s); };
    const lp = P.linkProgram; P.linkProgram = function (a) { born.set(a, performance.now()); return lp.call(this, a); };
    for (const n of ['getProgramParameter', 'getProgramInfoLog', 'getActiveUniform', 'useProgram', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'readPixels', 'texSubImage2D', 'texImage2D', 'texStorage2D', 'bufferData', 'getShaderInfoLog', 'clientWaitSync', 'finish', 'getError']) {
      const o = P[n]; P[n] = function (...a) { const t = performance.now(), r = o.apply(this, a), d = performance.now() - t; if (d > 25) out.push([Math.round(t), Math.round(d), n, a[0] instanceof WebGLProgram ? src.get(a[0]) + ' linked ' + Math.round(t - born.get(a[0])) + ' ms before' : '']); return r; };
    }
  });
  await p.goto(process.argv[2] ?? 'http://127.0.0.1:5173/?debug'); await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 120000 });
  const r = await p.evaluate(() => ({ l: window.__links, m: performance.getEntriesByType('mark').filter((m) => m.name.startsWith('boot:')).map((m) => [Math.round(m.startTime), 0, m.name]) }));
  for (const x of [...r.l, ...r.m].sort((a, c) => a[0] - c[0])) console.log(x.join('  '));
} finally { await b.close(); }
