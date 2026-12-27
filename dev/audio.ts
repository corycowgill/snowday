/** Audio harness. Click a case to hear it live; tools/audio/capture.mjs renders the same cases offline for measuring. */
import { createBus, type Bus, type GamePhase } from '../src/core/contracts';
import { DAYS, dayStateAt } from '../src/core/day';
import { addLimiter, createAudio, Engine, type FrameState } from '../src/audio/index';
import { loadBank, SFX, RATE, type SfxName } from '../src/audio/bank';

interface Ctl { t: number; dt: number; s: FrameState; bus: Bus; engine: Engine | null; at(time: number, f: () => void): void; every(gap: number, f: (i: number) => void): void; hour(h: number, day?: number): void }
interface Case { sec: number; run: (c: Ctl) => void; music?: number; sfx?: number }
const P = { x: 0, y: 0.2, z: 1 };
const E: Record<string, never> = {};

const phase = (c: Ctl, to: GamePhase) => { if (c.s.phase !== to) { const from = c.s.phase; c.s.phase = to; c.bus.emit('phase', { from, to }); } };
const music = (p: GamePhase, hour: (t: number) => number, day = 0, sec = 60): Case => ({ sec, sfx: 0, run: (c) => { phase(c, p); c.hour(hour(c.t), day); } });
const walk = (depth: number, surface: 'snow' | 'ice' | 'bare', day: number, hour: number): Case => ({ sec: 6, music: 0, run: (c) => {
  c.hour(hour, day); phase(c, 'build');
  c.every(0.42, (i) => c.bus.emit('footstep', { pos: P, foot: i % 2 ? 'L' : 'R', depth, speed: 1.6, surface }));
} });
const roll = (wetness: number): Case => ({ sec: 10, music: 0, run: (c) => { c.hour(10); phase(c, 'build'); const k = c.t / 10; c.s.rolling = { speed: 0.3 + 1.9 * Math.sin(Math.PI * k) ** 0.7, mass: 2 + 118 * k * k, wetness }; } });

const CASES: Record<string, Case> = {
  'music-title': music('title', () => 9),
  'music-daySelect': music('daySelect', () => 9),
  'music-build-early': music('build', (t) => 8 + t / 60),
  'music-build-full': music('build', (t) => 11 + t / 60, 1),
  'music-build-thaw': music('build', (t) => 12.5 + t / 30, 2),
  'music-decorate': music('decorate', () => 11),
  'music-survival': music('survival', (t) => 16 + t / 20),
  'music-build-long': music('build', (t) => 8 + t / 60, 0, 330),
  'music-win': { sec: 60, sfx: 0, run: (c) => { c.hour(17); if (c.t < 2) phase(c, 'survival'); c.at(2, () => { phase(c, 'results'); c.bus.emit('resultsShown', { stars: 3 }); }); } },
  'music-modest': { sec: 60, sfx: 0, run: (c) => { c.hour(17); if (c.t < 2) phase(c, 'survival'); c.at(2, () => { phase(c, 'results'); c.bus.emit('resultsShown', { stars: 0 }); }); } },
  'walk-powder-deep': walk(0.34, 'snow', 1, 8), 'walk-shallow': walk(0.08, 'snow', 0, 9), 'walk-wet': walk(0.14, 'snow', 2, 13), 'walk-ice': walk(0, 'ice', 0, 9), 'walk-bare': walk(0, 'bare', 0, 9),
  'roll-powder': roll(0.004), 'roll-pack': roll(0.035), 'roll-wet': roll(0.12),
  hands: { sec: 12, music: 0, run: (c) => {
    c.hour(9); phase(c, 'build'); const b = c.bus, n = { x: 0, y: 0, z: 1 };
    c.at(0.3, () => b.emit('scoop', { pos: P })); c.at(1.3, () => b.emit('ballCreated', { ball: 1, pos: P }));
    for (let i = 0; i < 12; i++) c.at(2.6 + i * 0.33, () => b.emit('packed', { ball: 1, pos: P, normal: n, quality: i / 11 }));
    c.at(7, () => b.emit('jointPacked', { ball: 1, pos: P, strength: 0.2 })); c.at(7.7, () => b.emit('jointPacked', { ball: 1, pos: P, strength: 0.9 }));
    c.at(8.5, () => b.emit('liftStart', { mass: 30, effort: 0.8 })); c.s.effort = c.t > 8.6 && c.t < 10.4 ? 0.9 : 0; c.at(10.8, () => b.emit('liftFail', { mass: 44 }));
  } },
  stacking: { sec: 8, music: 0, run: (c) => {
    c.hour(9); phase(c, 'build');
    for (let i = 0; i < 3; i++) c.at(0.4 + i * 1.6, () => c.bus.emit('stacked', { ball: i, index: i, pos: P, offset: i === 2 ? 0.2 : 0.02 }));
    (['snow', 'wood', 'ice'] as const).forEach((surface, i) => c.at(5.2 + i * 0.8, () => c.bus.emit('impact', { pos: P, strength: 0.6, surface })));
  } },
  creaks: { sec: 24, music: 0, run: (c) => { c.hour(12); phase(c, 'build'); c.at(0.1, () => c.bus.emit('stacked', { ball: 1, index: 1, pos: P, offset: 0 })); c.s.stability = Math.max(0, 0.55 - 0.55 * (c.t / 23)); } },
  collapse: { sec: 9, music: 0, run: (c) => {
    c.hour(13); phase(c, 'build');
    [0.2, 0.45, 0.8].forEach((s, i) => c.at(0.3 + i * 0.6, () => c.bus.emit('crack', { ball: 1, pos: P, severity: s })));
    c.at(2.2, () => { c.bus.emit('jointBroke', { ball: 1, pos: P }); c.bus.emit('collapse', { pos: P, mass: 110, ballsLost: 2 }); c.bus.emit('ballBroke', { ball: 1, pos: P, radius: 0.3, reason: 'drop' }); });
    [2.7, 2.9, 3.4].forEach((t) => c.at(t, () => c.bus.emit('decorFell', { decor: 1, pos: P })));
  } },
  'collapse-music': { sec: 12, run: (c) => { c.hour(10); phase(c, 'build'); c.at(6, () => c.bus.emit('collapse', { pos: P, mass: 110, ballsLost: 2 })); } },
  melt: { sec: 8, music: 0, run: (c) => { c.hour(14, 2); phase(c, 'build'); c.every(0.35, (i) => c.bus.emit('drip', { pos: P, size: (i % 6) / 5 })); c.at(5, () => c.bus.emit('slump', { ball: 1, pos: P })); } },
  decor: { sec: 16, music: 0, run: (c) => {
    c.hour(9); phase(c, 'decorate');
    ['stick', 'scarf', 'bucket', 'coal', 'button', 'button', 'carrot', 'boots', 'lights', 'umbrella', 'birdie'].forEach((id, i) => c.at(0.3 + i * 1.1, () => c.bus.emit('decorPlaced', { id, pos: P, normal: P, points: 100 })));
    for (let i = 0; i < 3; i++) c.at(12.8 + i, () => c.bus.emit('decorPicked', { id: 'coal', pos: P }));
  } },
  ui: { sec: 14, music: 0, run: (c) => {
    c.hour(9); const b = c.bus;
    for (let i = 0; i < 4; i++) c.at(0.3 + i * 0.2, () => b.emit('uiMove', E));
    c.at(1.3, () => b.emit('uiSelect', E)); c.at(1.9, () => b.emit('uiBack', E));
    (['zipper', 'snowball', 'iris', 'frost'] as const).forEach((kind, i) => { c.at(2.8 + i * 2, () => b.emit('transition', { kind, stage: 'cover' })); c.at(3.7 + i * 2, () => b.emit('transition', { kind, stage: 'reveal' })); });
    c.at(11, () => b.emit('photo', E)); ([1, 2, 3] as const).forEach((index) => c.at(11.4 + index * 0.6, () => b.emit('starSlam', { index })));
  } },
  stings: { sec: 14, run: (c) => { c.hour(10); phase(c, 'build'); c.at(4, () => c.bus.emit('milestone', { title: '', detail: '' })); ([1, 2, 3] as const).forEach((level) => c.at(5 + level * 2, () => c.bus.emit('thawWarning', { level }))); } },
  'ambience-cold': { sec: 40, music: 0, run: (c) => { c.hour(8, 1); phase(c, 'build'); } },
  'ambience-thaw': { sec: 40, music: 0, run: (c) => { c.hour(14, 2); phase(c, 'build'); } },
  pause: { sec: 14, run: (c) => { c.hour(11); if (c.t < 5) phase(c, 'build'); c.at(5, () => phase(c, 'paused')); c.at(9, () => phase(c, 'build')); } },
  /** everything at once at full volume: limiter, voice limit and master peak */
  stress: { sec: 20, music: 1, sfx: 1, run: (c) => {
    c.hour(13.5, 2); phase(c, 'build'); c.s.rolling = { speed: 2, mass: 120, wetness: 0.1 }; c.s.effort = 1; c.s.stability = 0.05;
    c.at(0.1, () => c.bus.emit('stacked', { ball: 1, index: 1, pos: P, offset: 0.3 }));
    c.every(0.05, () => c.bus.emit('drip', { pos: P, size: Math.random() })); c.every(0.16, (i) => c.bus.emit('footstep', { pos: P, foot: 'L', depth: 0.2, speed: 4, surface: i % 9 ? 'snow' : 'ice' }));
    c.every(0.3, () => { c.bus.emit('packed', { ball: 1, pos: P, normal: P, quality: 1 }); c.bus.emit('crack', { ball: 1, pos: P, severity: Math.random() }); });
    c.every(4, () => c.bus.emit('collapse', { pos: P, mass: 200, ballsLost: 3 }));
  } },
};

function controller(bus: Bus, k: Case): Ctl {
  const day = dayStateAt(DAYS[0], 9);
  const c: Ctl = {
    t: 0, dt: 0, bus, engine: null,
    s: { day, phase: 'boot', listener: { x: 0, y: 1.5, z: 4 }, listenerYaw: Math.PI, rolling: null, effort: 0, stability: 1,
      settings: { music: k.music ?? 0.6, sfx: k.sfx ?? 0.8, quality: 'high', invertY: false, sensitivity: 1, shake: true } },
    at(time, f) { if (c.t >= time && c.t - c.dt < time) f(); },
    every(gap, f) { const i = Math.floor(c.t / gap); if (i !== Math.floor((c.t - c.dt) / gap)) f(i); },
    hour(h, d = 0) { dayStateAt(DAYS[d], h, c.s.day); },
  };
  return c;
}

const bankP = loadBank();
async function offline(k: Case): Promise<{ buffer: AudioBuffer; info: object }> {
  const ctx = new OfflineAudioContext(2, Math.ceil(k.sec * RATE), RATE), bus = createBus(), limiter = !location.search.includes('nolimiter') && await addLimiter(ctx);
  const engine = new Engine(ctx, await bankP, bus, limiter, 5), c = controller(bus, k), STEP = 6 * 128;   // about 60 fps
  c.engine = engine;
  let voices = 0;
  const frame = () => {
    const t = ctx.currentTime; c.dt = t - c.t; c.t = t;
    k.run(c); engine.update(c.dt, c.s); voices = Math.max(voices, engine.voices.active());
  };
  // Registering a suspend for each frame up front would be slow; chain them instead.
  const chain = (f: number) => { if (f < ctx.length - 256) void ctx.suspend(f / RATE).then(() => { frame(); chain(f + STEP); void ctx.resume(); }); };
  chain(0);
  const buffer = await ctx.startRendering();
  return { buffer, info: { limiter, voices, droppedSfx: engine.voices.dropped, droppedNotes: engine.music.dropped } };
}

function b64(buf: AudioBuffer): string {
  const l = buf.getChannelData(0), r = buf.getChannelData(1), i16 = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i++) { i16[2 * i] = l[i]; i16[2 * i + 1] = r[i]; }
  const u8 = new Uint8Array(i16.buffer); let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const tools = {
  cases: Object.keys(CASES), samples: Object.keys(SFX),
  async render(name: string) { const { buffer, info } = await offline(CASES[name]); return { pcm: b64(buffer), info }; },
  /** one line of every variant of a sample at unity through the real graph */
  async sample(name: SfxName) {
    const { buffer } = await offline({ sec: Math.min(10, 0.5 + SFX[name].reduce((a, c) => a + c.d + 0.15, 0)), music: 0, sfx: 1, run: (c) => {
      let at = 0.1; SFX[name].forEach((clip, variant) => { c.at(at, () => c.engine!.voices.play(name, { variant, bus: 'ui' })); at += clip.d + 0.15; });
    } });
    return { pcm: b64(buffer), info: {} };
  },
};
Object.assign(window, { audioTools: tools });

// ── live page
const canvas = document.querySelector('canvas')!, g = canvas.getContext('2d')!, names = Object.keys(CASES);
let live: { c: Ctl; k: Case; t0: number } | null = null;
let api: ReturnType<typeof createAudio> | null = null, bus = createBus();
const COLS = 4, H = 44;
function draw() {
  canvas.width = innerWidth; canvas.height = innerHeight; const w = innerWidth / COLS;
  g.font = '16px sans-serif'; g.textBaseline = 'middle';
  names.forEach((n, i) => {
    const x = (i % COLS) * w, y = Math.floor(i / COLS) * H, on = live && CASES[n] === live.k;
    g.fillStyle = on ? '#ffb000' : '#0f5c55'; g.fillRect(x + 4, y + 4, w - 8, H - 8); g.fillStyle = on ? '#2b1b4a' : '#fff6ec'; g.fillText(n, x + 16, y + H / 2);
  });
}
canvas.addEventListener('pointerdown', (e) => {
  const n = names[Math.floor(e.clientY / H) * COLS + Math.floor(e.clientX / (innerWidth / COLS))];
  if (!n) return;
  if (!api) { api = createAudio(bus); api.unlock(); }
  const was = live?.c.s.phase ?? 'boot';
  live = { c: controller(bus, CASES[n]), k: CASES[n], t0: performance.now() / 1000 }; live.c.s.phase = was; draw();
});
(function tick() {
  requestAnimationFrame(tick);
  const l = live as { c: Ctl; k: Case; t0: number } | null, a = api as ReturnType<typeof createAudio> | null;
  if (!l || !a) return;
  const t = performance.now() / 1000 - l.t0; l.c.dt = t - l.c.t; l.c.t = t;
  l.k.run(l.c); a.update(l.c.dt, l.c.s);
})();
addEventListener('resize', draw); draw();
