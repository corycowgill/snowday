import { SFX, type Bank, type SfxName } from './bank';
import { clamp01, Glide, lerp, smooth, type Mixer } from './mixer';
import type { Scene } from './sfx';
import type { Voices } from './voices';

interface Loop { gain: Glide; rate: Glide; cut: Glide }

/** Everything continuous: rolling, wind, meltwater, and the sounds that recur on their own (birds, strain, creaks). */
export class Loops {
  private roll: { dry: Loop; pack: Loop; wet: Loop; low: Loop };
  private wind: [Loop, Loop]; private water: [Loop, Loop];
  private phase = 0; private time = 0;
  private tBird = 4; private tGust = 9; private tDrip = 2; private tStrain = 0; private tCreak = 1.5; private tSqueak = 1;

  constructor(private ctx: BaseAudioContext, private bank: Bank, mix: Mixer, private v: Voices, private rnd: () => number) {
    this.roll = { dry: this.loop('roll_dry', mix.world), pack: this.loop('roll_pack', mix.world), wet: this.loop('roll_wet', mix.world), low: this.loop('rumble', mix.world) };
    // One mono loop read from two places and panned apart makes a wide, uncorrelated bed.
    this.wind = [this.loop('wind', mix.ambience, -0.8, 0), this.loop('wind', mix.ambience, 0.8, 0.5)];
    this.water = [this.loop('trickle', mix.ambience, -0.6, 0), this.loop('trickle', mix.ambience, 0.7, 0.45)];
  }

  private loop(name: SfxName, to: AudioNode, pan = 0, at = 0): Loop {
    const c = SFX[name][0], s = this.ctx.createBufferSource(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    s.buffer = this.bank.sfx; s.loop = true; s.loopStart = c.t; s.loopEnd = c.t + c.d;
    f.type = 'lowpass'; f.Q.value = 0.3;
    s.connect(f).connect(g);
    if (pan) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(to); } else g.connect(to);
    s.start(this.ctx.currentTime, c.t + at * c.d);
    return { gain: new Glide(this.ctx, g.gain, 0), rate: new Glide(this.ctx, s.playbackRate, 1), cut: new Glide(this.ctx, f.frequency, 20000) };
  }

  update(dt: number, scene: Scene, rolling: { speed: number; mass: number; wetness: number } | null, effort: number, stability: number) {
    this.time += dt;
    this.updateRoll(dt, rolling, scene);
    if (scene.phase === 'paused') return;
    this.updateAir(dt, scene);

    if (effort > 0.12) {
      this.tStrain -= dt;
      if (this.tStrain <= 0) {
        this.v.play('lift', { gain: lerp(0.12, 0.42, clamp01(effort)), rate: lerp(1.12, 0.84, effort) * (0.94 + 0.12 * this.rnd()), priority: 2 });
        this.tStrain = lerp(1.3, 0.55, clamp01(effort)) * (0.8 + 0.4 * this.rnd());
      }
    } else this.tStrain = Math.min(this.tStrain, 0.15);

    const live = scene.phase === 'build' || scene.phase === 'decorate' || scene.phase === 'photo' || scene.phase === 'survival';
    const d = live && scene.stacked ? clamp01((0.5 - stability) / 0.5) : 0;
    if (d > 0.02) this.updateCreaks(dt, d); else this.tCreak = Math.min(this.tCreak, 0.8);
  }

  /** The ear warning: rare low groans at first, then ticks, then splits; both the rate and the pitch climb. */
  private updateCreaks(dt: number, d: number) {
    this.tCreak -= dt;
    if (this.tCreak > 0) return;
    const r = this.rnd(), g = lerp(0.16, 0.6, d);
    this.v.play('groan', { gain: g * (d > 0.75 ? 0.8 : 1), rate: lerp(0.78, 1.45, d) * (0.94 + 0.12 * r), priority: 5, send: 0.22 });
    if (d > 0.3) this.v.play('crack0', { gain: g * 0.8, delay: 0.1 + r * 0.25, priority: 5, send: 0.22 });
    if (d > 0.62) this.v.play('crack1', { gain: g * 0.9, delay: 0.2 + r * 0.2, rate: lerp(0.9, 1.2, r), priority: 5, send: 0.22 });
    this.tCreak = lerp(6.5, 0.5, d ** 0.6) * (0.7 + 0.6 * this.rnd());
  }

  private updateRoll(dt: number, r: { speed: number; mass: number; wetness: number } | null, scene: Scene) {
    const v = r ? clamp01(r.speed / 2.2) : 0, L = this.roll;
    if (!r || v < 0.015) { L.dry.gain.to(0, 0.07); L.pack.gain.to(0, 0.07); L.wet.gain.to(0, 0.07); L.low.gain.to(0, 0.1); return; }
    const heavy = clamp01(Math.log1p(r.mass) / Math.log(130)), radius = Math.cbrt(r.mass / 1257) + 0.05;
    this.phase += (r.speed / radius) * dt;
    const lump = 1 + (0.12 + 0.16 * heavy) * Math.sin(this.phase) + 0.08 * Math.sin(this.phase * 2.7 + 1);
    const wet = smooth(0.045, 0.1, r.wetness), dry = 1 - smooth(0.008, 0.025, r.wetness), pack = Math.max(0, 1 - wet - dry);
    const g = 0.44 * v ** 0.65 * lerp(0.5, 1, heavy) * lump, rate = lerp(0.72, 1.2, v) * lerp(1.18, 0.8, heavy), cut = lerp(1800, 12000, v) * lerp(1.1, 0.7, heavy);
    const set = (l: Loop, w: number) => { l.gain.to(g * Math.sqrt(w), 0.05); l.rate.to(rate, 0.1); l.cut.to(cut, 0.1); };
    set(L.dry, dry * 0.8); set(L.pack, pack); set(L.wet, wet);
    L.low.gain.to(0.7 * heavy ** 2 * v ** 0.5 * lump, 0.06); L.low.rate.to(lerp(0.7, 1.35, v) * lerp(1.25, 0.8, heavy), 0.1);
    this.tSqueak -= dt * v;
    if (this.tSqueak <= 0 && wet < 0.4) {
      const cold = scene.day ? smooth(1, -4, scene.day.airTemp) : 0;
      this.v.play('squeak', { gain: 0.07 + 0.1 * cold, rate: lerp(0.95, 0.6, heavy) * (0.9 + 0.2 * this.rnd()), priority: 0 });
      this.tSqueak = 0.25 + this.rnd() * 0.8;
    }
  }

  private updateAir(dt: number, scene: Scene) {
    const day = scene.day, thaw = day ? day.thaw : 0.2, snowing = day ? day.config.snowfall : 0, hour = day ? day.hour : 9, on = scene.phase === 'boot' ? 0 : 1;
    const breathe = 0.8 + 0.2 * Math.sin(this.time * 0.21) + 0.12 * Math.sin(this.time * 0.077 + 2);
    this.wind.forEach((w, i) => {
      w.gain.to(on * breathe * (0.17 * (1 - 0.6 * thaw) + 0.1 * snowing), 0.8);
      w.rate.to(lerp(1.05, 0.82, thaw) + i * 0.04, 1); w.cut.to(lerp(5200, 1500, thaw), 1);
    });
    const water = smooth(0.35, 1, thaw);
    this.water.forEach((w, i) => { w.gain.to(on * 0.12 * water, 1); w.rate.to(0.9 + i * 0.13 + 0.12 * water, 1); w.cut.to(6500, 1); });
    if (!on) return;

    const r = this.rnd;
    this.tGust -= dt;
    if (this.tGust <= 0) { this.v.play('gust', { bus: 'ambience', gain: lerp(0.24, 0.08, thaw) + 0.1 * snowing, rate: 0.75 + 0.4 * r(), pan: r() * 1.4 - 0.7, priority: 0 }); this.tGust = 11 + 18 * r(); }
    this.tBird -= dt;
    if (this.tBird <= 0) {
      const warm = smooth(0.2, 0.75, thaw), pick = r() < warm ? [0, 3, 5, 1] : [2, 4, 1];
      const o = { bus: 'ambience' as const, variant: pick[Math.floor(r() * pick.length)], rate: 0.88 + 0.14 * r(), pan: r() * 1.7 - 0.85, lowpass: lerp(3200, 6500, r()), gain: lerp(0.05, 0.12, r()) * lerp(0.75, 1.25, warm), priority: 0, send: 0.12 };
      if (hour < 17.2) { this.v.play('bird', o); if (r() < 0.35) this.v.play('bird', { ...o, pan: -o.pan, gain: o.gain * 0.5, delay: 1.6 + r() }); }
      this.tBird = lerp(15, 6, warm) * (0.6 + 0.9 * r());
    }
    this.tDrip -= dt;
    if (this.tDrip <= 0) {
      if (water > 0.02) this.v.play('drip', { bus: 'ambience', gain: 0.05 + 0.09 * water * r(), rate: 0.9 + 0.25 * r(), pan: r() * 1.6 - 0.8, lowpass: 7000, priority: 0, send: 0.15 });
      this.tDrip = lerp(2.6, 0.28, water) * (0.3 + 1.4 * r());
    }
  }
}
