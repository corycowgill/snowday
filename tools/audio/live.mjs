/** Real AudioContext smoke test through createAudio: silent before unlock, sounds after, no burst after a suspend, CPU and node churn. */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true });      // default autoplay policy on purpose
try {
  const p = await b.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await p.addInitScript(() => {
    const w = window; w.made = 0;
    const AC = w.AudioContext; w.AudioContext = class extends AC { constructor(o) { super(o); w.ac = this; } };
    const con = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (d, ...r) { if (w.ac && d === w.ac.destination) { w.an = w.ac.createAnalyser(); w.an.fftSize = 32768; con.call(this, w.an); } return con.call(this, d, ...r); };
    const mk = BaseAudioContext.prototype.createBufferSource; BaseAudioContext.prototype.createBufferSource = function () { w.made++; return mk.call(this); };
    w.peak = () => { const a = new Float32Array(32768); w.an?.getFloatTimeDomainData(a); return +Math.max(...a.map(Math.abs)).toFixed(3); };
  });
  await p.goto('http://127.0.0.1:5173/dev/audio.html');
  await p.evaluate(async () => {
    const { createAudio } = await import('/src/audio/index.ts'), { createBus } = await import('/src/core/contracts.ts'), { DAYS, dayStateAt } = await import('/src/core/day.ts');
    const bus = window.bus = createBus(), a = window.api = createAudio(bus), P = { x: 0, y: 0, z: 0 };
    const s = window.st = { day: dayStateAt(DAYS[0], 10), phase: 'build', listener: P, rolling: { speed: 1, mass: 30, wetness: .03 }, effort: 0, stability: 1, settings: { music: .6, sfx: .8 } };
    let l = performance.now(); window.cost = 0; window.frames = 0;
    (function f() { requestAnimationFrame(f); const n = performance.now(); a.update((n - l) / 1000, s); window.cost += performance.now() - n; window.frames++; l = n; })();
    window.ev = () => { bus.emit('footstep', { pos: P, foot: 'L', depth: .1, speed: 1.5, surface: 'snow' }); bus.emit('milestone', { title: '', detail: '' }); };
    window.ev(); addEventListener('pointerdown', () => a.unlock(), true);
  });
  await p.waitForTimeout(800);
  console.log('before unlock: context', await p.evaluate('window.ac?.state ?? "none"'), '| errors', errs.length);
  await p.evaluate(() => { document.querySelector('canvas').style.pointerEvents = 'none'; });
  await p.mouse.click(5, 5); await p.waitForTimeout(4000);
  console.log('running:', await p.evaluate('({state: ac.state, peak: peak(), latency: ac.baseLatency})'));
  await p.evaluate(() => { window.made = 0; cost = 0; frames = 0; }); await p.waitForTimeout(6000);
  console.log('6 s steady: ', await p.evaluate('({sourcesPerSec: made / 6, msPerFrame: +(cost / frames).toFixed(4), frames})'));
  await p.evaluate(async () => { await ac.suspend(); made = 0; for (let i = 0; i < 200; i++) ev(); }); await p.waitForTimeout(500);
  console.log('suspended, 200 events: sources made', await p.evaluate('made'));
  await p.evaluate(async () => { api.unlock(); }); await p.waitForTimeout(1500);
  console.log('resumed:', await p.evaluate('({state: ac.state, peak: peak()})'));
  await p.evaluate(() => { const t = performance.now(); while (performance.now() - t < 3000); }); await p.waitForTimeout(1200);
  console.log('after a 3 s main-thread stall:', await p.evaluate('peak()'));
  await p.evaluate(() => { st.settings.music = 0; st.settings.sfx = 0; }); await p.waitForTimeout(2500);
  console.log('volumes at 0: peak', await p.evaluate('peak()'), '| errors', errs);
} finally { await b.close(); }
