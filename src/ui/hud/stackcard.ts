import type { HudModel } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { BODY, INSET, NUM, PLUM_ONE, RIBBON } from '../ctx';
import { Label, NumLabel } from '../kit/text';
import { C, clamp01, mixInto, type RGB } from '../kit/theme';
import { Spring, approach } from '../kit/spring';

type S = NonNullable<HudModel['stack']>;
const word = (s: number) => (s > 0.66 ? 'Solid' : s > 0.36 ? 'Wobbly' : 'About to go');
const loadCol = (o: number[], l: number): RGB => (l < 0.55 ? mixInto(o, C.good, C.marigold, l / 0.55) : mixInto(o, C.marigold, C.tomato, clamp01((l - 0.55) / 0.35)));
/** Live portrait of the snowman: balls, seams under load, lean, and a tape measure. */
export class StackCard {
  private show = new Spring(0, 170, 19); private last: S | null = null; private cm = new NumLabel('num', (v) => String(v)); private unit = new Label('num', 'cm'); private word = new Label('bold'); private span = 1.2; private lean = new Spring(0, 60, 5); private n = 0; private pop = new Spring(1, 200, 11); private col = [0, 0, 0]; private kg = new NumLabel('body', (v) => `${v} kg`);
  draw(c: Ctx, st: S | null, want: boolean) {
    if (st) this.last = st; const s0 = this.last, k = this.show.step(c.dt, st && want ? 1 : 0); if (!s0 || k < 0.01) return;
    const { p, dt, t } = c, w = 268, h = 418;
    if (s0.balls.length !== this.n) { this.n = s0.balls.length; this.pop.kick(3.5); } const q = this.pop.step(dt, 1);
    p.push(c.x0 + w / 2 - 4 - (1 - k) * (w + 120), c.y0 + h / 2 - 4, (1 - k) * -0.1); p.puffer(0, 0, w, h, PLUM_ONE, 7);
    this.cm.num(s0.height * 100); const tw = this.cm.width * 56 + 8 + this.unit.width * 26; p.text(this.cm, -tw / 2, -h / 2 + 52, 56, NUM); p.text(this.unit, -tw / 2 + this.cm.width * 56 + 8, -h / 2 + 61, 26, NUM, 0, 1, C.blush);
    const top = -h / 2 + 92, bot = h / 2 - 66; p.felt(0, (top + bot) / 2, w - 44, bot - top, INSET, 8);
    this.span = approach(this.span, Math.max(1.15, s0.height * 1.12), 3, dt); const H = bot - top - 26, u = H / this.span, base = bot - 16;
    p.scene(4, w / 2 - 44, base - H / 2, 26, H, C.marigold, C.plum, C.plum, u / 100, s0.height * u);
    const ln = this.lean.step(dt, s0.lean * 1.6), risk = clamp01(1 - s0.stability), cx = -20, wob = Math.sin(t * 9) * 0.006 * risk * risk * 3;
    p.soft(cx, base + 1, (s0.balls[0]?.r ?? 0.3) * u * 2.1, 8, 4, 6, C.black, 0.5);
    for (let i = 0; i < s0.balls.length; i++) { const b = s0.balls[i], r = b.r * u; p.push(cx + Math.sin(ln + wob) * b.y * u, base - b.y * u, ln, i === this.n - 1 ? q : 1, i === this.n - 1 ? 2 - q : 1); p.scene(2, 0, 0, r * 2, r * 2, C.tomato, C.cream, C.cream, clamp01(b.melt), i * 0.31 + 0.1, 0, 0, 0, 0, 0, 0, 20); p.pop(); }
    for (let i = 0; i < s0.joints.length; i++) {
      const j = s0.joints[i], weak = i === s0.weakest, pulse = weak ? (0.5 + 0.5 * Math.sin(t * (4 + j.load * 6))) * clamp01(j.load * 1.4) : 0, r = Math.min(s0.balls[i]?.r ?? 0.2, s0.balls[i + 1]?.r ?? 0.2) * u * 0.74, z = 1 + pulse * 0.16;
      const col = loadCol(this.col, j.load); p.push(cx + Math.sin(ln + wob) * j.y * u, base - j.y * u, ln, z, z); if (weak && j.load > 0.5) p.soft(0, 0, r * 2.2, 20, 10, 16, C.tomato, pulse * 0.8); p.scene(3, 0, 0, r * 2, 19, col, C.cream, C.cream, pulse, 2.1, 0, 0, 0, 0, 0, 0, 5); p.pop();
    }
    this.word.set(s0.joints.length ? word(s0.stability) : 'Good base'); p.push(0, h / 2 - 34, 0, 1 + (risk > 0.64 ? 0.03 * Math.sin(t * 8) : 0)); p.tape(0, 0, w + 26, 50, RIBBON, 9, 1, s0.stability > 0.66 || !s0.joints.length ? C.spruce : s0.stability > 0.36 ? C.marigoldDeep : C.tomato); p.text(this.word, 0, 1, 28, BODY, 0.5); p.pop();
    p.pop(); void this.kg;
  }
}
