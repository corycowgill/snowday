import type { Ctx } from '../ctx';
import { BODY, NUM } from '../ctx';
import { Label, NumLabel } from '../kit/text';
import { C, clamp01 } from '../kit/theme';
import { approach } from '../kit/spring';
const QUIPS = ['Counting snowflakes', 'Polishing the coal', 'Picking the best carrot', 'Fluffing the drifts', 'Testing the mittens', 'Waking up the pine trees', 'Teaching sticks to be arms', 'Asking the sun to wait'];
const FLAKES = 46;
/** A scarf gets knitted while you wait, and a snowball rolls along it. Something always moves, and the scarf never stops growing. */
export class Loading {
  prog = 0; label = new Label('body', 'Finding your mittens');
  private shown = 0; private from = 0; private since = 0; private quip = 0; private spin = 0; private pct = new NumLabel('num', (v) => `${v}%`);
  set(v: number, l: string) { this.prog = clamp01(v); if (l) this.label.set(l); }
  draw(c: Ctx, a: number) {
    const { p, t, W, H, dt } = c;
    if (this.prog !== this.from) { this.from = this.prog; this.since = 0; }
    this.since += dt; this.quip += dt;
    // a long step still creeps forward, always slower, never past the next one
    const goal = this.prog >= 1 ? 1 : Math.min(0.99, this.prog + 0.12 * (1 - Math.exp(-this.since / 4)));
    this.shown = Math.max(this.shown, approach(this.shown, goal, 5, dt));
    if (this.quip > 1.9 && this.prog < 1) { this.quip = 0; this.label.set(QUIPS[Math.floor(Math.random() * QUIPS.length)]); }
    p.push(0, 0, 0, 1, 1, a);
    p.knit(W / 2, H / 2, W + 8, H + 8, 30, C.plum, [0.27, 0.19, 0.45], [0.36, 0.2, 0.42], 1, 9, 0, 0.62); p.soft(W / 2, H / 2, 1000, 300, 150, 190, C.plumDeep, 0.75);
    for (let i = 0; i < FLAKES; i++) {
      const u = (i * 0.61803) % 1, near = 0.35 + ((i * 0.377) % 1) * 0.65, d = 5 + near * 13;
      p.soft(u * (W + 80) - 40 + Math.sin(t * (0.5 + near * 0.5) + i) * 34, ((t * (40 + near * 95) + i * 137) % (H + 60)) - 30, d, d, d / 2, 3, C.snow, 0.22 + near * 0.5);
    }
    const w = 1080, h = 176, x = W / 2, y = H / 2 + 10, e = Math.min(1, this.shown), ex = x - w / 2 + Math.max(0.02, e) * w; p.knit(x, y, w, h, 18, C.tomato, C.cream, C.marigold, 2, Math.min(0.999, 0.02 + e * 0.98), 10, 1.02);
    for (let i = 0; i < 9; i++) p.stitchLine(x - w / 2 + 3, y - h / 2 + 12 + i * 19, x - w / 2 - 44 - (i % 3) * 7, y - h / 2 + 14 + i * 19 + Math.sin(t * 1.6 + i) * 5, i % 2 ? C.marigold : C.cream, 6, 90);
    this.ball(c, ex - 30, y - h / 2 + 4, 34 + e * 44);
    // needles click at the working edge
    const k = Math.sin(t * 7), q = Math.max(0, k); this.needle(c, ex + 8 + q * 7, y - 28, 1.02 + q * 0.1, C.marigold); this.needle(c, ex + 14 - q * 7, y + 24, -1.0 - q * 0.08 + Math.PI, C.mint);
    p.text(this.pct.num(this.shown * 100), x, y + 168, 60, NUM, 0.5); p.text(this.label, x, y + 224, 30, BODY, 0.5, 1, C.lilac); p.pop();
  }
  /** resting on (x, floor), picking up snow as it goes */
  private ball(c: Ctx, x: number, floor: number, r: number) {
    const { p, t } = c, y = floor - r - Math.abs(Math.sin(t * 5)) * 4; this.spin += c.dt * 3.4;
    p.soft(x, floor, r * 1.7, 14, 7, 12, C.plumDeep, 0.5);
    p.soft(x, y, r * 2, r * 2, r, 3, C.snowShade, 1); p.soft(x - r * 0.12, y - r * 0.14, r * 1.7, r * 1.7, r * 0.85, r * 0.34, C.snow, 1);
    // the seam where the snow rolled over itself, and a twig that came along
    const at = (k: number) => { const g = this.spin - k * 4.6, d = r * (0.84 - k * 0.72); return [x + Math.cos(g) * d, y + Math.sin(g) * d] as const; };
    for (let i = 0; i < 40; i++) { const [sx, sy] = at(i / 40), d = r * (0.13 - i * 0.0016); p.soft(sx, sy, d, d, d / 2, 2, C.snowShade, 0.8); }
    for (let i = 0; i < 9; i++) { const g = this.spin + 2.4 + i * 0.045, d = r * (0.72 + i * 0.05); p.soft(x + Math.cos(g) * d, y + Math.sin(g) * d, r * 0.1, r * 0.1, r * 0.05, 1, C.bark, 1); }
    for (let i = 0; i < 6; i++) { const u = (t * 1.7 + i / 6) % 1, s = 9 * (1 - u) + 2; p.soft(x - r * 0.5 - u * (50 + i * 12), floor - 6 - Math.sin(u * 3.14) * (16 + (i % 3) * 14), s, s, s / 2, 2, C.snow, 1 - u); }
  }
  private needle(c: Ctx, x: number, y: number, r: number, col: readonly [number, number, number]) { const { p } = c; p.push(x, y, r); p.cap(0, -70, 20, 330, 9, C.steel, C.plumDeep, 0, 0); p.ring(0, -240, 24, 24, 1, col, col, 0.3); p.pop(); }
}
