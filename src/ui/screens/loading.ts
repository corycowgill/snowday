import type { Ctx } from '../ctx';
import { BODY, NUM } from '../ctx';
import { Label, NumLabel } from '../kit/text';
import { C } from '../kit/theme';
import { approach } from '../kit/spring';
/** A scarf gets knitted while you wait. */
export class Loading {
  prog = 0; label = new Label('body', 'Finding your mittens'); private shown = 0; private pct = new NumLabel('num', (v) => `${v}%`);
  draw(c: Ctx, a: number) {
    const { p, t, W, H } = c; this.shown = approach(this.shown, this.prog, 5, c.dt); p.push(0, 0, 0, 1, 1, a);
    p.knit(W / 2, H / 2, W + 8, H + 8, 30, C.plum, [0.27, 0.19, 0.45], [0.36, 0.2, 0.42], 1, 9, 0, 0.62); p.soft(W / 2, H / 2, 1000, 300, 150, 190, C.plumDeep, 0.75);
    const w = 1080, h = 176, x = W / 2, y = H / 2 - 36, e = Math.min(1, this.shown), ex = x - w / 2 + Math.max(0.02, e) * w; p.knit(x, y, w, h, 18, C.tomato, C.cream, C.marigold, 2, Math.min(0.999, 0.02 + e * 0.98), 10, 1.02);
    for (let i = 0; i < 9; i++) p.stitchLine(x - w / 2 + 3, y - h / 2 + 12 + i * 19, x - w / 2 - 44 - (i % 3) * 7, y - h / 2 + 14 + i * 19 + Math.sin(t * 1.6 + i) * 5, i % 2 ? C.marigold : C.cream, 6, 90);
    // needles click at the working edge
    const k = Math.sin(t * 7), q = Math.max(0, k); this.needle(c, ex + 8 + q * 7, y - 28, 1.02 + q * 0.1, C.marigold); this.needle(c, ex + 14 - q * 7, y + 24, -1.0 - q * 0.08 + Math.PI, C.mint);
    p.text(this.pct.num(this.shown * 100), x, y + 168, 60, NUM, 0.5); p.text(this.label, x, y + 224, 30, BODY, 0.5, 1, C.lilac); p.pop();
  }
  private needle(c: Ctx, x: number, y: number, r: number, col: readonly [number, number, number]) { const { p } = c; p.push(x, y, r); p.cap(0, -70, 20, 330, 9, C.steel, C.plumDeep, 0, 0); p.ring(0, -240, 24, 24, 1, col, col, 0.3); p.pop(); }
}
