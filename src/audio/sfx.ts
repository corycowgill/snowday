import type { Bus, GameEvents, GamePhase, V3 } from '../core/contracts';
import type { DayState } from '../core/day';
import type { SfxName } from './bank';
import { clamp01, lerp, smooth, type Mixer } from './mixer';
import type { Voices } from './voices';

/** What the event handlers need to know about the moment. Written by the engine every frame. */
export interface Scene {
  day: DayState | null; phase: GamePhase;
  /** rough yard-wide snow wetness; footsteps and pats carry none of their own */
  wetness: number;
  /** a stack of two or more exists, so `stability` means something */
  stacked: boolean;
  collapsed: boolean;
}
export type Sting = 'milestone' | 'warn1' | 'warn2' | 'warn3' | 'photo';
export interface MusicHooks { sting(k: Sting): void; results(stars: number): void }

const MATERIAL: Record<string, SfxName> = {
  carrot: 'deco_carrot', coal: 'deco_stone', button: 'deco_button', pebble: 'deco_stone', stick: 'deco_wood', mitten: 'deco_cloth',
  scarf: 'deco_cloth', tophat: 'deco_cloth', beanie: 'deco_cloth', earmuffs: 'deco_cloth', bucket: 'deco_plastic', sunglasses: 'deco_plastic',
  pipe: 'deco_plastic', pinecone: 'deco_wood', broom: 'deco_wood', umbrella: 'deco_umbrella', bowtie: 'deco_cloth', lights: 'deco_lights',
  boots: 'deco_rubber', birdie: 'deco_cloth',
};

export function wireSfx(bus: Bus, v: Voices, mix: Mixer, scene: Scene, music: MusicHooks, rnd: () => number): () => void {
  const off: (() => void)[] = [];
  const on = <K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) => { off.push(bus.on(k, f)); };
  const vary = (r: number) => 1 + (rnd() * 2 - 1) * r;
  const near = (p: V3, r: number): V3 => ({ x: p.x + (rnd() - 0.5) * r, y: p.y, z: p.z + (rnd() - 0.5) * r });

  on('footstep', (e) => {
    const run = clamp01(e.speed / 3.5), heel = e.foot === 'L' ? 0.985 : 1.015;
    const gain = lerp(0.38, 0.66, run), rate = heel * vary(0.06) * lerp(0.95, 1.1, run);
    const play = (n: SfxName, g: number, r = rate) => v.play(n, { pos: e.pos, gain: gain * g, rate: r, priority: 1 });
    if (e.surface === 'ice') play('foot_ice', 0.8);
    else if (e.surface === 'bare' || e.depth < 0.015) { play('foot_bare', 0.7); if (scene.wetness > 0.06) play('foot_wet', 0.35); }
    else {
      // Three things blend: how deep, how wet, and the crisp crust on top.
      const wet = smooth(0.05, 0.11, scene.wetness), deep = smooth(0.14, 0.32, e.depth) * (1 - wet * 0.6);
      if (wet < 0.85) play('foot_dry', Math.sqrt(1 - wet) * (1 - 0.55 * deep));
      if (deep > 0.1) play('foot_deep', deep * 0.95, rate * lerp(1.12, 0.92, deep));
      if (wet > 0.15) play('foot_wet', Math.sqrt(wet) * 0.95);
      const cold = scene.day ? smooth(0, -5, scene.day.airTemp) : 0;
      if (rnd() < 0.15 + 0.6 * cold && wet < 0.3 && e.depth < 0.3) {
        v.play('squeak', { pos: e.pos, gain: gain * (0.08 + 0.2 * cold), rate: rate * lerp(0.9, 1.15, run), delay: 0.05, priority: 0 });
      }
    }
  });

  // ── hands
  on('ballCreated', (e) => { v.play('scoop', { pos: e.pos, gain: 0.55 }); v.play('smear', { pos: e.pos, gain: 0.5, delay: 0.22 }); });
  on('packed', (e) => {
    const q = clamp01(e.quality), gap = 0.05;
    v.play('pat_soft', { pos: e.pos, gain: lerp(0.62, 0.3, q), rate: lerp(0.9, 1.05, q) * vary(0.05), gap });
    v.play('pat_firm', { pos: e.pos, gain: lerp(0.06, 0.6, q), rate: lerp(0.86, 1.14, q) * vary(0.04), gap });
  });
  on('jointPacked', (e) => v.play('smear', { pos: e.pos, gain: 0.55, rate: lerp(0.92, 1.12, clamp01(e.strength)) * vary(0.04), gap: 0.12 }));
  on('scoop', (e) => v.play('scoop', { pos: e.pos, gain: 0.55, rate: lerp(1.05, 0.88, smooth(0.03, 0.12, scene.wetness)) * vary(0.05), gap: 0.1 }));
  on('liftStart', (e) => v.play('lift', { gain: lerp(0.2, 0.5, clamp01(e.effort)), rate: lerp(1.1, 0.85, clamp01(e.mass / 40)), priority: 2 }));
  on('liftFail', () => v.play('lift_fail', { gain: 0.6, rate: vary(0.05), priority: 2, gap: 0.3 }));

  // ── building and breaking
  on('impact', (e) => {
    const s = clamp01(e.strength);
    if (s < 0.03) return;
    v.play(e.surface === 'wood' ? 'hit_wood' : e.surface === 'ice' ? 'hit_ice' : 'hit_snow', { pos: e.pos, gain: 0.12 + 0.65 * s, rate: lerp(1.2, 0.85, s) * vary(0.06), gap: 0.06 });
  });
  on('stacked', (e) => {
    // Upper balls are smaller by design, so the seat gets lighter with height; a crooked one complains.
    const up = clamp01(e.index / 3);
    v.play('whump_l', { pos: e.pos, gain: lerp(0.85, 0.35, up), rate: lerp(0.92, 1.3, up), priority: 3 });
    v.play('whump_s', { pos: e.pos, gain: lerp(0.35, 0.65, up), rate: lerp(0.9, 1.1, up), priority: 3 });
    v.play('smear', { pos: e.pos, gain: 0.3, delay: 0.09, rate: 0.85 });
    if (Math.abs(e.offset) > 0.08) v.play('groan', { pos: e.pos, gain: Math.min(0.5, Math.abs(e.offset) * 2.2), delay: 0.24, priority: 3 });
    if (e.index >= 1) scene.stacked = true;
  });
  on('crack', (e) => {
    const s = clamp01(e.severity);
    v.play(s < 0.35 ? 'crack0' : s < 0.7 ? 'crack1' : 'crack2', { pos: e.pos, gain: 0.3 + 0.55 * s, rate: lerp(1.15, 0.92, s) * vary(0.08), priority: 4, gap: 0.09, send: 0.25 });
    if (s > 0.45) v.play('groan', { pos: e.pos, gain: 0.35 * s, delay: 0.1, rate: lerp(1.1, 0.8, s), priority: 3, gap: 0.5 });
  });
  on('jointBroke', (e) => { v.play('crack2', { pos: e.pos, gain: 0.8, priority: 5, gap: 0.1, send: 0.25 }); v.play('slide', { pos: e.pos, gain: 0.45, delay: 0.12, priority: 3 }); });
  on('ballBroke', (e) => {
    const big = clamp01((e.radius - 0.12) / 0.45);
    v.play('crumble', { pos: e.pos, gain: lerp(0.45, 0.85, big), rate: lerp(1.25, 0.82, big) * vary(0.05), priority: 4, gap: 0.06 });
    if (e.reason === 'crush' || e.reason === 'impact') v.play('crack1', { pos: e.pos, gain: 0.45, priority: 3 });
    if (e.reason !== 'crumble') v.play('whump_s', { pos: e.pos, gain: 0.5, rate: lerp(1.2, 0.85, big), priority: 3 });
  });
  on('collapse', (e) => {
    const m = clamp01(e.mass / 130), at = lerp(1.7, 2.3, m);
    scene.collapsed = true;
    mix.duck(0.72, at + 0.6);
    v.play('collapse', { pos: e.pos, gain: lerp(0.55, 0.95, m), rate: lerp(1.18, 0.86, m), priority: 9, send: 0.3, gap: 0.4 });
    v.play('whump_l', { pos: e.pos, gain: lerp(0.3, 0.8, m), rate: lerp(1.1, 0.75, m), delay: 0.17, priority: 8, gap: 0.4 });
    v.play('slide', { pos: e.pos, gain: 0.4, delay: 0.7, priority: 6, gap: 0.4 });
    for (let i = 0, n = 4 + Math.round(6 * m); i < n; i++) {
      v.play('chunk', { pos: near(e.pos, 4), gain: 0.5 * (1 - 0.6 * (i / n)), rate: vary(0.3), delay: 0.5 + (i / n) * 1.3 + rnd() * 0.15, priority: 4 });
    }
    v.play('comic', { pos: near(e.pos, 3), gain: 0.42, delay: at, priority: 8, send: 0.22, gap: 2 });
  });
  on('decorFell', (e) => { v.play('fell', { pos: e.pos, gain: 0.5, rate: vary(0.15), priority: 2, gap: 0.05 }); });

  // ── melting
  on('drip', (e) => {
    const s = clamp01(e.size), i = Math.round(lerp(7, 0, s) + rnd() * 1.6 - 0.8);
    v.play('drip', { pos: e.pos, variant: Math.max(0, Math.min(7, i)), gain: lerp(0.1, 0.32, s), rate: vary(0.05), priority: 0, gap: 0.045 });
    if (s > 0.6) v.play('plop', { pos: e.pos, gain: 0.22 * s, delay: 0.16, rate: vary(0.12), priority: 0, gap: 0.2 });
  });
  on('slump', (e) => v.play('slump', { pos: e.pos, gain: 0.7, rate: vary(0.08), priority: 4, gap: 0.2 }));

  // ── dressing up
  on('decorPicked', (e) => v.play('pickup', { pos: e.pos, gain: 0.5, priority: 3, send: 0.2 }));
  on('decorPlaced', (e) => {
    v.play(MATERIAL[e.id] ?? 'deco_cloth', { pos: e.pos, gain: 0.7, rate: e.id === 'coal' ? 0.85 : e.id === 'broom' ? 0.8 : e.id === 'button' ? 1 : vary(0.04), priority: 4 });
    if (e.id === 'birdie') v.play('bird', { pos: e.pos, variant: 2, gain: 0.3, delay: 0.35, priority: 4 });
  });
  on('milestone', () => music.sting('milestone'));
  on('thawWarning', (e) => { music.sting(`warn${e.level}` as Sting); v.play('plop', { gain: 0.4, bus: 'ui', delay: 0.05 }); });
  on('photo', () => { mix.duck(0.55, 0.9); v.play('shutter', { bus: 'ui', gain: 0.85, priority: 8 }); music.sting('photo'); });

  // ── menus
  on('uiMove', () => v.play('ui_move', { bus: 'ui', gain: 0.32, rate: vary(0.06), gap: 0.03 }));
  on('uiSelect', () => v.play('ui_select', { bus: 'ui', gain: 0.5, rate: vary(0.03), gap: 0.05, priority: 5 }));
  on('uiBack', () => v.play('ui_back', { bus: 'ui', gain: 0.4, rate: vary(0.04), gap: 0.05, priority: 5 }));
  on('starSlam', (e) => { mix.duck(0.35, 0.5); v.play('star', { bus: 'ui', variant: Math.max(0, Math.min(2, e.index - 1)), gain: 0.95, priority: 8 }); });
  on('resultsShown', (e) => music.results(e.stars));

  let explicit = false;                       // once real transition events arrive, stop guessing from phases
  const wipe = (kind: GameEvents['transition']['kind'], cover: boolean) => {
    const p = { bus: 'ui' as const, priority: 6 };
    if (kind === 'zipper') v.play(cover ? 'zip_close' : 'zip_open', { ...p, gain: 0.55 });
    else if (kind === 'snowball') v.play(cover ? 'splat' : 'splat_slide', { ...p, gain: cover ? 0.85 : 0.4 });
    else if (kind === 'frost') v.play('frost', { ...p, gain: 0.4, rate: cover ? 1 : 1.2 });
    else v.play('fwip', { ...p, gain: 0.5, rate: cover ? 0.92 : 1.12 });
  };
  on('transition', (e) => { explicit = true; wipe(e.kind, e.stage === 'cover'); });
  on('phase', (e) => {
    if (e.to === 'build' && e.from !== 'paused' && e.from !== 'decorate') scene.stacked = false;
    if (e.to === 'survival') scene.collapsed = false;
    if (explicit) return;
    if (e.to === 'daySelect') wipe('zipper', e.from === 'title');
    else if (e.to === 'intro') wipe('zipper', false);
    else if (e.to === 'title' && e.from !== 'boot') wipe('snowball', false);
    else if (e.to === 'survival') wipe('frost', true);
    else if (e.to === 'results') wipe('iris', false);
  });
  return () => off.forEach((f) => f());
}
