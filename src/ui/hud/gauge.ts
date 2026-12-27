import type { HudModel } from '../../core/contracts';
import type { SnowKind } from '../../core/day';
import type { Ctx } from '../ctx';
import { BADGE, BODY_OUT, NUM, RIBBON } from '../ctx';
import { Label } from '../kit/text';
import { C, type RGB } from '../kit/theme';
import { Spring } from '../kit/spring';

const KIND: Record<SnowKind, { i: number; name: string; tip: string; col: RGB }> = {
  powder: { i: 0, name: 'Powder', tip: 'Will not stick', col: [0.36, 0.42, 0.72] }, packing: { i: 1, name: 'Packing', tip: 'Rolls great', col: [0.08, 0.47, 0.36] },
  wet: { i: 2, name: 'Wet', tip: 'Sticky and heavy', col: [0.12, 0.35, 0.68] }, slush: { i: 3, name: 'Slush', tip: 'Total mush', col: [0.36, 0.27, 0.5] },
};
export const kindOf = (k: SnowKind) => KIND[k] ?? KIND.packing;
const B = [0, 0.012, 0.065, 0.14, 0.2];
export const wetToDial = (w: number) => { for (let i = 0; i < 4; i++) if (w < B[i + 1]) return (i + Math.max(0, (w - B[i]) / (B[i + 1] - B[i]))) / 4; return 1; };
/** What is under your boots. */
export class SnowGauge {
  private n = new Spring(0.3, 90, 9); private pop = new Spring(1, 220, 13); private name = new Label('num'); private tip = new Label('body'); private last = -1;
  draw(c: Ctx, s: HudModel['snow'], show: number, top: number | null = null) {
    if (show < 0.01 || !s) return; const { p, dt } = c, k = kindOf(s.kind); this.name.set(k.name); this.tip.set(s.depth < 0.03 ? 'Bare ground' : k.tip);
    if (this.last !== k.i) { if (this.last >= 0) this.pop.kick(3); this.last = k.i; }
    const q = this.pop.step(dt, 1), a = this.n.step(dt, wetToDial(s.wetness)) + Math.sin(c.t * 7) * 0.003;
    if (top === null) p.push(c.x0 + 122, c.y1 - 128 + (1 - show) * 330, 0, 2 - q, q); else p.push(top, c.y0 + 78 - (1 - show) * 330, 0, (2 - q) * 0.74, q * 0.74); // on touch the corner belongs to the thumb
    p.patch(0, 0, 228, 228, BADGE, 2, C.plum); p.scene(1, 0, 0, 194, 194, C.tomato, C.steel, C.cream, a, k.i, 14, 0, 0, 0, 0, 0, 6);
    p.tape(0, 56, 276, 62, RIBBON, 2, 1, k.col); p.text(this.name, 0, 56, this.name.width > 4.3 ? 34 : 38, NUM, 0.5); p.text(this.tip, 0, 104, 23, BODY_OUT, 0.5);
    p.pop();
  }
}
