import type { AudioApi, Bus, CreateAudio } from '../core/contracts';
import { loadBank, type Bank } from './bank';
import { Loops } from './loops';
import { clamp01, createMixer, mulberry, type Mixer } from './mixer';
import { Music } from './music';
import { wireSfx, type Scene } from './sfx';
import { Voices } from './voices';

export type FrameState = Parameters<AudioApi['update']>[1];

/** The whole instrument on any BaseAudioContext, so the test page can render exactly what the game plays. */
export class Engine {
  readonly mix: Mixer; readonly voices: Voices; readonly music: Music;
  private loops: Loops;
  private scene: Scene = { day: null, phase: 'boot', wetness: 0.03, stacked: false, collapsed: false };
  readonly dispose: () => void;

  constructor(ctx: BaseAudioContext, bank: Bank, bus: Bus, limiter: boolean, seed = 1) {
    const rnd = mulberry(seed);
    this.mix = createMixer(ctx, limiter);
    this.voices = new Voices(ctx, bank, this.mix, rnd);
    this.music = new Music(ctx, bank, this.mix, rnd);
    this.loops = new Loops(ctx, bank, this.mix, this.voices, rnd);
    this.dispose = wireSfx(bus, this.voices, this.mix, this.scene, this.music, rnd);
  }

  update(dt: number, s: FrameState) {
    const c = this.scene, l = this.voices.listener;
    c.day = s.day; c.phase = s.phase;
    c.wetness = s.day.config.snowWetness + 0.055 * s.day.thaw * clamp01(s.day.progress);
    l.x = s.listener.x; l.y = s.listener.y; l.z = s.listener.z;
    this.voices.yaw = s.listenerYaw ?? null;
    this.mix.apply(s.settings, s.phase === 'paused');
    this.music.fellDown = c.collapsed;
    this.loops.update(dt, c, s.rolling, s.effort, s.stability);
    const live = c.stacked && (s.phase === 'build' || s.phase === 'survival' || s.phase === 'decorate');
    this.music.set({ phase: s.phase, progress: s.day.progress, thaw: s.day.thaw, danger: live ? clamp01((0.4 - s.stability) / 0.4) : 0 });
  }
}

/** Worklets need a secure context (https or localhost); without one the mixer falls back to a compressor. */
export async function addLimiter(ctx: BaseAudioContext): Promise<boolean> {
  try { await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}audio/limiter.js`); return true; } catch { return false; }
}

export const createAudio: CreateAudio = (bus) => {
  const bank = loadBank().catch((e) => { console.warn('[audio] no sound:', e); return null; });
  let ctx: AudioContext | null = null, engine: Engine | null = null;

  const start = async (c: AudioContext) => {
    const [b, limiter] = await Promise.all([bank, addLimiter(c)]);
    if (!b) return;
    const e = engine = new Engine(c, b, bus, limiter, (Math.random() * 1e9) | 0);
    // Frames can stall while a level loads; the score must not.
    setInterval(() => { if (c.state === 'running') e.music.pump(); }, 150);
  };
  const resume = () => { if (ctx && ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx?.suspend().catch(() => {}); else resume();
  });

  return {
    unlock() {
      if (!ctx) {
        try { ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); } catch { return; }
        void start(ctx);
      }
      resume();
    },
    update(dt, s) { if (engine && ctx?.state === 'running') engine.update(dt, s); },
  };
};
