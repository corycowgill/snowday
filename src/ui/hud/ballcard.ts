import type { HudModel } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { BODY, INK, LABEL, NUM, PLUM_FLAT } from '../ctx';
import { Label, NumLabel } from '../kit/text';
import { C, clamp01, lerp, type RGB } from '../kit/theme';
import { Spring, approach } from '../kit/spring';
import { kindOf } from './gauge';

type B = NonNullable<HudModel['ball']>;
const LIFT = { easy: { t: 'Easy lift', col: C.good }, strain: { t: 'Heave!', col: C.marigold }, impossible: { t: 'No way', col: C.tomato } } as const;
const KINDS = ['easy', 'strain', 'impossible'] as const, ZONE: RGB[] = [C.good, C.marigold, C.tomato], DIM = ZONE.map((q): RGB => [q[0] * 0.55, q[1] * 0.5, q[2] * 0.6]);
/** Everything about the ball in your mittens. */
export class BallCard {
  private kg = new NumLabel('num', (v) => (v < 10 ? v.toFixed(1) : String(Math.round(v))), 0.1); private unit = new Label('num', 'kg'); private lift = new Label('bold'); private state = new Label('bold'); private kind = new Label('body');
  private cap = [new Label('body', 'Packed'), new Label('body', 'Round'), new Label('body', 'Across')]; private val = [new NumLabel('num', (v) => `${v}%`), new NumLabel('num', (v) => `${v}%`), new NumLabel('num', (v) => `${v} cm`)];
  
  private mark = new Spring(0, 160, 15); private show = new Spring(0, 170, 19); private held: B | null = null; private pack = 0; private round = 0; private wob = new Spring(1, 240, 12); private lastKind = '';
  draw(c: Ctx, ball: B | null, want: boolean, top: number | null = null) {
    if (ball) this.held = ball; const b = this.held, s = this.show.step(c.dt, ball && want ? 1 : 0); if (!b || s < 0.01) return;
    const { p, dt } = c, w = 452, h = 270, k = LIFT[b.lift?.kind ?? 'easy'] ?? LIFT.easy; if (this.lastKind !== k.t) { this.lastKind = k.t; this.wob.kick(4); }
    if (top === null) p.push(c.x1 - w / 2 + 6, c.y1 - h / 2 + 2 + (1 - s) * (h + 120), (1 - s) * 0.12); else p.push(c.x1 - w * 0.38 + 6 + (1 - s) * (w + 120), top + h * 0.38, (1 - s) * 0.12, 0.76);
    p.puffer(0, 0, w, h, PLUM_FLAT, 3); 
    // state label sewn over the top edge
    this.state.set(b.stateLabel || 'Snowball'); const sw = this.state.width * 26 + 46; p.push(-w / 2 + 34 + sw / 2, -h / 2 + 2, -0.025); p.tape(0, 0, sw, 42, LABEL, 4); p.text(this.state, 0, 1, 26, INK, 0.5); p.pop();
    this.kg.num(b.mass); const kx = -w / 2 + 34; p.text(this.kg, kx, -76, 60, NUM); p.text(this.unit, kx + this.kg.width * 60 + 10, -66, 32, NUM, 0, 1, C.blush);
    this.lift.set(k.t); const q = this.wob.step(dt, 1); p.push(w / 2 - 34 - this.lift.width * 17, -80, 0, q, q); p.text(this.lift, 0, -10, 34, BODY, 0.5, 1, k.col); this.kind.set(kindOf(b.kind).name + ' snow'); p.text(this.kind, 0, 23, 22, BODY, 0.5, 1, C.lilac); p.pop();
    this.band(c, b, w - 68, 0);
    this.pack = approach(this.pack, clamp01(b.packing), 8, dt); this.round = approach(this.round, clamp01(b.roundness), 8, dt);
    this.val[0].num(this.pack * 100); this.val[1].num(this.round * 100); this.val[2].num(b.radius * 200);
    for (let i = 0; i < 3; i++) { const x = (i - 1) * 134; p.text(this.cap[i], x, 73, 22, BODY, 0.5, 1, C.lilac); p.text(this.val[i], x, 102, 29, NUM, 0.5); }
    p.pop();
  }
  /** easy / strain / no way strip; the pull sits at the ball's mass */
  private band(c: Ctx, b: B, w: number, y: number) {
    const { p } = c, max = b.lift?.max || 38, easy = 16 / 38, full = 1.32, e = easy / full, s = 1 / full, x0 = -w / 2;
    for (let i = 0; i < 3; i++) { const u = i === 0 ? 0 : i === 1 ? e : s, z = i === 0 ? e : i === 1 ? s : 1; p.bar(x0 + ((u + z) / 2) * w, y, (z - u) * w - 5, 24, 1, b.lift?.kind === KINDS[i] ? ZONE[i] : DIM[i], C.plum); }
    const m = this.mark.step(c.dt, clamp01(b.mass / max / full)); p.push(lerp(x0 + 6, x0 + w - 6, clamp01(m)), y, -this.mark.v * 0.12); p.cap(0, 0, 20, 46, 9, C.cream, C.bark, 0, 0); p.pop();
  }
}
