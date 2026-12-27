import type { Settings } from '../core/contracts';

/** An AudioParam that only schedules when its target really moved, so per-frame calls stay cheap. */
export class Glide {
  private last: number;
  constructor(private ctx: BaseAudioContext, readonly param: AudioParam, value: number) { param.value = value; this.last = value; }
  to(v: number, tau: number) {
    if (Math.abs(v - this.last) <= Math.max(1e-4, Math.abs(this.last) * 0.01) && !(v === 0 && this.last !== 0)) return;
    this.last = v;
    this.param.setTargetAtTime(v, this.ctx.currentTime, tau);
  }
}

/** False while a real context is suspended: anything started then would pile up and burst on resume. */
export const isLive = (ctx: BaseAudioContext) => ctx instanceof OfflineAudioContext || ctx.state === 'running';
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stereo impulse: early taps, then noise that gets darker as it dies. */
function impulse(ctx: BaseAudioContext, sec: number, t60: number, bright: number, taps: number[]): AudioBuffer {
  const n = Math.floor(sec * ctx.sampleRate), buf = ctx.createBuffer(2, n, ctx.sampleRate), rnd = mulberry(77);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0, hp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate, k = Math.min(0.95, bright * Math.exp(-t * 2.2) + 0.03);
      lp += (rnd() * 2 - 1 - lp) * k;
      hp += (lp - hp) * 0.02;
      d[i] = ((lp - hp) / Math.sqrt(k)) * 10 ** ((-3 * t) / t60) * Math.min(1, t / 0.012) * Math.min(1, (sec - t) * 20);
    }
    taps.forEach((ms, j) => { d[Math.floor(((ms + c * 1.7 * (j % 2 ? 1 : -1)) / 1000) * ctx.sampleRate)] += (j % 2 ? -1 : 1) * 3 / (1 + j); });
    let e = 0;
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    for (let i = 0; i < n; i++) d[i] /= Math.sqrt(e);
  }
  return buf;
}

export interface Mixer {
  music: GainNode; world: GainNode; ui: GainNode; ambience: GainNode;
  musicVerb: GainNode; worldVerb: GainNode;
  apply(s: Settings, paused: boolean): void;
  /** Pull the music down by `depth` (0..1) for `hold` seconds so a big moment is heard. */
  duck(depth: number, hold: number): void;
}

const MASTER = 0.86;            // undoes the compressor's built-in make-up gain
const MUSIC = 1.75, SFX = 1.8;   // bus trims, set from the measurements in docs/notes-audio.md

export function createMixer(ctx: BaseAudioContext, hasLimiter: boolean): Mixer {
  const g = (v: number, to?: AudioNode) => { const x = ctx.createGain(); x.gain.value = v; if (to) x.connect(to); return x; };

  const out = g(1);
  if (hasLimiter) {
    out.connect(new AudioWorkletNode(ctx, 'snow-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })).connect(ctx.destination);
  } else {
    const l = ctx.createDynamicsCompressor();       // needs headroom: this node is quick but not brickwall
    l.threshold.value = -8; l.ratio.value = 20; l.knee.value = 0; l.attack.value = 0.001; l.release.value = 0.09;
    out.connect(l).connect(g(0.6, ctx.destination));
  }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 2; comp.knee.value = 10; comp.attack.value = 0.012; comp.release.value = 0.22;
  comp.connect(g(MASTER, out));

  const musicVol = g(0, comp), sfxVol = g(0, comp);
  const duckGain = g(1, musicVol);
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.Q.value = 0.4; tone.connect(duckGain);
  const music = g(MUSIC, tone);
  const worldTone = ctx.createBiquadFilter(); worldTone.type = 'lowpass'; worldTone.Q.value = 0.4; worldTone.connect(sfxVol);
  const world = g(1, worldTone), ambience = g(0.65, worldTone), ui = g(1, sfxVol);

  const verb = (buf: AudioBuffer, ret: number, to: AudioNode) => {
    const c = ctx.createConvolver(); c.normalize = false; c.buffer = buf;
    c.connect(g(ret, to));
    return g(1, c);
  };
  const musicVerb = verb(impulse(ctx, 2.0, 1.7, 0.42, [11, 19, 31, 43]), 0.5 * MUSIC, tone);
  // Outdoors under fresh snow is nearly dead: a short dull slap off the house and trees.
  const worldVerb = verb(impulse(ctx, 0.7, 0.6, 0.16, [38, 71, 113]), 0.45, worldTone);

  const mv = new Glide(ctx, musicVol.gain, 0), sv = new Glide(ctx, sfxVol.gain, 0);
  const mt = new Glide(ctx, tone.frequency, 20000), wt = new Glide(ctx, worldTone.frequency, 20000), wg = new Glide(ctx, world.gain, 1);
  return {
    music, world, ui, ambience, musicVerb, worldVerb,
    apply(s, paused) {
      mv.to(clamp01(s.music) ** 1.2 * (paused ? 0.4 : 1), 0.12);
      sv.to(clamp01(s.sfx) ** 1.2 * SFX, 0.05);
      mt.to(paused ? 700 : 20000, paused ? 0.12 : 0.25);
      wt.to(paused ? 500 : 20000, paused ? 0.1 : 0.2);
      wg.to(paused ? 0.25 : 1, 0.12);
    },
    duck(depth, hold) {
      const t = ctx.currentTime, p = duckGain.gain;
      p.cancelScheduledValues(t);
      p.setTargetAtTime(1 - depth, t, 0.05);
      p.setTargetAtTime(1, t + hold, 0.5);
    },
  };
}
