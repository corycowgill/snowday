import type { V3 } from '../core/contracts';
import { SFX, type Bank, type SfxName } from './bank';
import { isLive, type Mixer } from './mixer';

export interface PlayOpts {
  gain?: number; rate?: number; variant?: number;
  pos?: V3; pan?: number; bus?: 'world' | 'ui' | 'ambience';
  delay?: number; lowpass?: number; send?: number;
  /** Higher survives when voices run out. */
  priority?: number;
  /** Ignore if the same sound started less than this many seconds ago. */
  gap?: number;
}
interface Strip { filter: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode; send: GainNode; src: AudioBufferSourceNode | null; bus: string; end: number; start: number; priority: number }

const STRIPS = 36, MAX_ACTIVE = 26;
const NONE: PlayOpts = {};

/** One-shots through a fixed pool of channel strips; only the (single-use) source node is new per sound. */
export class Voices {
  readonly listener: V3 = { x: 0, y: 1, z: 0 };
  /** camera yaw, or null when the game does not tell us: then sounds stay centred instead of panning wrongly */
  yaw: number | null = null;
  dropped = 0;
  private strips: Strip[] = [];
  private lastVariant = new Map<string, number>();
  private lastTime = new Map<string, number>();

  constructor(private ctx: BaseAudioContext, private bank: Bank, private mix: Mixer, private rnd: () => number) {
    for (let i = 0; i < STRIPS; i++) {
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner(), send = ctx.createGain();
      filter.type = 'lowpass'; filter.Q.value = 0.3;
      filter.connect(gain).connect(pan).connect(mix.world);
      pan.connect(send).connect(mix.worldVerb);
      this.strips.push({ filter, gain, pan, send, src: null, bus: 'world', end: 0, start: 0, priority: 0 });
    }
  }

  active(): number { const t = this.ctx.currentTime; let n = 0; for (const s of this.strips) if (s.end > t) n++; return n; }

  play(name: SfxName, o: PlayOpts = NONE): void {
    if (!isLive(this.ctx)) return;
    const now = this.ctx.currentTime, when = now + (o.delay ?? 0), clips = SFX[name];
    if (o.gap && when - (this.lastTime.get(name) ?? -9) < o.gap) return;
    this.lastTime.set(name, when);

    let g = o.gain ?? 1, pan = o.pan ?? 0, cut = o.lowpass ?? 20000;
    if (o.pos) {
      const dx = o.pos.x - this.listener.x, dz = o.pos.z - this.listener.z, d = Math.hypot(dx, dz, o.pos.y - this.listener.y);
      g *= 1 / (1 + (d / 9) ** 1.8);
      cut = Math.min(cut, 20000 * Math.exp(-Math.max(0, d - 5) / 16) + 900);
      if (this.yaw !== null) {
        const right = -Math.cos(this.yaw) * dx + Math.sin(this.yaw) * dz;
        pan = (right / Math.max(2.5, Math.hypot(dx, dz))) * 0.75;
      }
    }
    if (g < 0.004) return;

    const s = this.take(now, o.priority ?? 1);
    if (!s) { this.dropped++; return; }
    let v = o.variant ?? Math.floor(this.rnd() * clips.length);
    if (o.variant === undefined && clips.length > 1 && v === this.lastVariant.get(name)) v = (v + 1) % clips.length;
    v = Math.min(v, clips.length - 1);
    this.lastVariant.set(name, v);

    const clip = clips[v], rate = o.rate ?? 1, src = this.ctx.createBufferSource(), bus = o.bus ?? 'world';
    if (bus !== s.bus) { s.pan.disconnect(); s.pan.connect(this.mix[bus]); s.pan.connect(s.send); s.bus = bus; }
    src.buffer = this.bank.sfx; src.playbackRate.value = rate;
    s.gain.gain.cancelScheduledValues(0); s.gain.gain.setValueAtTime(g, now);
    s.filter.frequency.setValueAtTime(cut, now);
    s.pan.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
    s.send.gain.setValueAtTime(o.send ?? (bus === 'world' ? 0.16 : 0), now);
    src.connect(s.filter);
    src.start(when, clip.t, clip.d);
    s.src = src; s.start = when; s.end = when + clip.d / rate + 0.02; s.priority = o.priority ?? 1;
    src.onended = () => { src.disconnect(); if (s.src === src) s.src = null; };
  }

  private take(now: number, priority: number): Strip | null {
    let free: Strip | null = null, worst: Strip | null = null, n = 0;
    for (const s of this.strips) {
      if (s.end <= now) { free ??= s; continue; }
      n++;
      if (s.src && (!worst || s.priority < worst.priority || (s.priority === worst.priority && s.start < worst.start))) worst = s;
    }
    if (n >= MAX_ACTIVE) {
      if (!worst || worst.priority > priority) return null;
      worst.gain.gain.setTargetAtTime(0, now, 0.006);          // steal with a fade; the new sound uses another strip
      worst.src!.stop(now + 0.04); worst.src = null; worst.end = now + 0.06;
    }
    return free;
  }
}
