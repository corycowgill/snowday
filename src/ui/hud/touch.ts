import type { HudModel, Prompt, UIInput, Verb } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { BADGE, BODY_OUT, NUM_OUT } from '../ctx';
import { I } from '../kit/icons';
import { Label } from '../kit/text';
import { C, clamp01, type RGB } from '../kit/theme';
import { Spring, approach } from '../kit/spring';

/** Offsets from the big button, one place per verb so thumbs can learn them. */
const SPOT: [number, number][] = [[0, 0], [-196, 34], [-158, -134], [16, -196], [-346, 34], [-318, -128], [-478, -106], [-494, 34]];
const HOME: Partial<Record<Verb, number>> = { primary: 0, lift: 1, remove: 1, pat: 2, rotate: 2, scoop: 3, back: 3, flatten: 4, shave: 4, bag: 5, ramp: 5, photo: 6, next: 7 };
const ICON: Partial<Record<Verb, I>> = { primary: I.Snowball, lift: I.Arrow, pat: I.Mitten, scoop: I.Flake, flatten: I.Stack, shave: I.Break, ramp: I.Ruler, bag: I.Bag, photo: I.Camera, back: I.Check, remove: I.Break, rotate: I.Round, pause: I.Menu };
const COL: Partial<Record<Verb, RGB>> = { primary: C.tomato, lift: C.spruceLit, back: C.spruceLit, pat: C.plumLit, photo: C.marigoldDeep };
const BIG = 188, SMALL = 128, FACE = { ...BADGE, edgeW: 8, shadow: 0.5 };

class Btn { on = new Spring(0, 260, 21); hit = new Spring(0, 420, 24); label = new Label('bold', '', 5.2); prog = 0; spot = 0; seen = -1; dis = false; constructor(readonly verb: Verb) {} }
interface Zone { verb: Verb | 'ui'; x0: number; y0: number; x1: number; y1: number; round: boolean }

/** Thumb controls. What the player can do right now, as buttons under the right thumb; a stick appears wherever the left one lands. */
export class Touch {
  private btns = new Map<Verb, Btn>(); private frame = 0; private zones: Zone[] = []; private n = 0;
  private stick = new Spring(0, 240, 22); private sx = 0; private sy = 0;
  private a = { x: 0, y: 0 }; private b = { x: 0, y: 0 };
  /** Forget last frame's hit areas. */
  begin() { this.n = 0; }
  /** What is under a finger, in virtual screen units. */
  at(x: number, y: number): Verb | 'ui' | null {
    let best: Zone | null = null, bd = 1e9;
    for (let i = 0; i < this.n; i++) {
      const z = this.zones[i], cx = (z.x0 + z.x1) / 2, cy = (z.y0 + z.y1) / 2, r = (z.x1 - z.x0) / 2, d = Math.hypot(x - cx, y - cy);
      // round ones forgive a near miss; the closest wins
      if (z.round ? d < r * 1.22 && d / r < bd : x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1 && bd > 1.3) { best = z; bd = z.round ? d / r : 1.3; }
    }
    return best?.verb ?? null;
  }
  zone(c: Ctx, verb: Verb | 'ui', x: number, y: number, w: number, h: number, round = false) {
    c.p.toScreen(x - w / 2, y - h / 2, this.a); c.p.toScreen(x + w / 2, y + h / 2, this.b);
    const z = this.zones[this.n] ?? (this.zones[this.n] = { verb, x0: 0, y0: 0, x1: 0, y1: 0, round }); this.n++;
    z.verb = verb; z.x0 = this.a.x; z.y0 = this.a.y; z.x1 = this.b.x; z.y1 = this.b.y; z.round = round;
  }
  draw(c: Ctx, m: HudModel, input: UIInput, show: boolean, deco: boolean, floor: number) {
    const { p, dt, t } = c, f = ++this.frame, held = input.touch?.verbs;
    if (show) for (const q of m.prompts) this.want(q, f);
    // a button stays under the thumb that holds it, whatever else is on offer
    if (show && held) for (const v of held) { const b = this.btns.get(v); if (b && b.on.x > 0.02) b.seen = f; }
    if (show && !deco) this.fixed(c, held, this.btns.get('bag')?.seen === f);
    const px = c.x1 - BIG / 2 - 10, py = floor - BIG / 2 - 6, teach = m.tutorial?.verb ?? null;
    for (const b of this.btns.values()) {
      const live = b.seen === f, o = clamp01(b.on.step(dt, live ? 1 : 0)); if (o < 0.02) { b.spot = -1; continue; }
      const down = !!held?.has(b.verb), k = b.hit.step(dt, down ? 1 : 0), [dx, dy] = SPOT[b.spot] ?? SPOT[0], d = b.spot === 0 ? BIG : SMALL, x = px + dx, y = py + dy;
      if (live) this.zone(c, b.verb, x, y, d, d, true);
      const pulse = teach === b.verb && !down ? 0.5 + 0.5 * Math.sin(t * 5) : 0, s = (0.7 + 0.3 * o) * (1 - k * 0.09 + pulse * 0.05);
      p.push(x, y, 0, s, s, o * (b.dis ? 0.6 : 0.94));
      if (pulse > 0) p.ring(0, 0, d / 2 + 12, 7, 1, C.marigold, C.marigold, 0.2);
      p.patch(0, 0, d, d, FACE, 140 + b.spot, b.dis ? C.grey : COL[b.verb] ?? C.plumLit, k > 0.4 ? C.marigold : C.cream);
      if (b.prog > 0.01) p.ring(0, 0, d / 2 + 5, 11, b.prog, C.marigold, C.plumDeep, 0.2);
      const ic = ICON[b.verb], z = d * 0.46, big = d === BIG, fs = big ? 29 : 24, lines = b.label.lines;
      if (ic !== undefined) { p.push(0, -d * 0.16 - (lines - 1) * 6, b.verb === 'lift' ? (m.prompts.some((q) => q.verb === 'lift' && q.label === 'Put down') ? 1.5708 : -1.5708) : 0); p.sprite(ic, 0, 0, z, 0, C.white, 0.4, 1, b.dis ? 1 : 0); p.pop(); }
      p.text(b.label, 0, d * 0.22 - (lines - 1) * fs * 0.34, fs, BODY_OUT, 0.5, 1, C.cream, 0.92); p.pop();
    }
    this.thumb(c, input, show, floor);
  }
  private want(q: Prompt, f: number) {
    const home = HOME[q.verb]; if (home === undefined || (q.verb === 'next')) return;
    let b = this.btns.get(q.verb); if (!b) { b = new Btn(q.verb); b.spot = -1; this.btns.set(q.verb, b); }
    if (b.spot < 0 || (b.spot !== home && !this.taken(home, f, b))) b.spot = this.free(home, f, b);
    b.label.set(q.label); b.dis = !!q.disabled; b.seen = f; b.prog = approach(b.prog, clamp01(q.progress ?? 0), 20, 1 / 60);
  }
  private taken(s: number, f: number, me: Btn) { for (const o of this.btns.values()) if (o !== me && o.spot === s && o.seen >= f - 1) return true; return false; }
  private free(home: number, f: number, me: Btn) { if (!this.taken(home, f, me)) return home; for (let i = 1; i < SPOT.length; i++) if (!this.taken(i, f, me)) return i; return home; }
  /** pause and bag, always there, between the clock and the score */
  private fixed(c: Ctx, held: ReadonlySet<Verb> | undefined, bagged: boolean) {
    const { p } = c, y = c.y0 + 44;
    for (const [i, v] of (['pause', 'bag'] as const).entries()) {
      if (v === 'bag' && bagged) continue; // it is down by the thumb right now
      const x = c.x1 - 372 - i * 108, k = held?.has(v) ? 0.92 : 1; this.zone(c, v, x, y, 98, 98, true);
      p.push(x, y, 0, k, k, 0.94); p.patch(0, 0, 92, 92, FACE, 150 + i, C.plumLit, C.cream);
      if (v === 'pause') { p.soft(-12, 0, 13, 40, 5, 2, C.cream, 1); p.soft(12, 0, 13, 40, 5, 2, C.cream, 1); } else p.sprite(I.Bag, 0, 0, 66); p.pop();
    }
  }
  private thumb(c: Ctx, input: UIInput, show: boolean, floor: number) {
    const { p, dt } = c, s = input.touch?.stick, on = !!s?.on, k = this.stick.step(dt, show ? (on ? 1 : 0.45) : 0); if (k < 0.02) return;
    const r = 92, z = c.m.phase === 'decorate' ? 0.8 : 1; let x = c.x0 + 150, y = floor - (c.m.phase === 'decorate' ? 62 : 128);
    if (on) { const u = input.touch!.unit; x = s!.x * u; y = s!.y * u; } else { this.sx = approach(this.sx, 0, 20, dt); this.sy = approach(this.sy, 0, 20, dt); }
    if (on) { this.sx = s!.dx; this.sy = s!.dy; }
    const l = Math.hypot(this.sx, this.sy), run = l > 1.3, q = l > 1 ? 1 / l : 1;
    p.push(x, y, 0, z, z, clamp01(k)); p.ring(0, 0, r, 12, 1, run ? C.marigold : C.cream, C.cream, 0.35); p.patch(this.sx * q * r * 0.8, this.sy * q * r * 0.8, 92, 92, FACE, 160, run ? C.tomato : C.plumLit, C.cream);
    if (run) p.text(RUN, 0, -r - 34, 28, NUM_OUT, 0.5, 1, C.marigold); p.pop();
  }
}
const RUN = new Label('num', 'Run');
