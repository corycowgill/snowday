import type { HudModel } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { LABEL, INK, NUM, NUM_OUT, PLUM_ONE } from '../ctx';
import type { Painter, TextStyle } from '../kit/painter';
import { Label } from '../kit/text';
import { C, clamp01, type RGB } from '../kit/theme';
import { Spring, approach } from '../kit/spring';

const D: Label[] = [], COMMA = new Label('num');
/** Odometer digits. x is the right edge. Returns the width drawn. */
export function rolling(p: Painter, v: number, x: number, y: number, size: number, st: TextStyle, minDigits = 1, col?: RGB): number {
  if (!D.length) COMMA.set(','); if (!D.length) for (let i = 0; i < 10; i++) D.push(new Label('num', String(i))); const cw = size * 0.76, h = size * 1.15; let pow = 1, k = 0, w = 0;
  p.setClip(-2000, y - size * 0.62, 2000, y + size * 0.62);
  while (k < 9 && (k < minDigits || v >= pow)) {
    if (k && k % 3 === 0) { p.text(COMMA, x - w - size * 0.15, y, size, st, 0.5, 1, col ?? st.col); w += size * 0.3; }
    const q = v / pow, d = Math.floor(q) % 10, low = pow === 1 ? q - Math.floor(q) : Math.max(0, (v % pow) - (pow - 1)), cx = x - w - cw / 2;
    p.text(D[d], cx, y - low * h, size, st, 0.5, 1, col ?? st.col); if (low > 0.001) p.text(D[(d + 1) % 10], cx, y + (1 - low) * h, size, st, 0.5, 1, col ?? st.col); w += cw; pow *= 10; k++;
  }
  p.noClip(); return w;
}
const WHY = ['size', 'style', 'build'] as const;
class Pop { l = new Label('num'); t = 9; col: RGB = C.marigold }
export class Score {
  private shown = 0; private prev = -1; private pop = new Spring(1, 260, 13); private pops = Array.from({ length: 4 }, () => new Pop()); private pi = 0; private was = [0, 0, 0]; private title = new Label('bold', 'Score'); private acc = 0; private accT = 0; private why = 0;
  draw(c: Ctx, s: HudModel['score'], show: number) {
    if (show < 0.01 || !s) return; const { p, dt } = c, tot = Math.max(0, s.total);
    if (this.prev < 0) { this.prev = tot; this.shown = tot; }
    if (tot !== this.prev) { const parts = [s.size, s.style, s.build]; let best = 0, bd = -1; for (let i = 0; i < 3; i++) { const d = parts[i] - this.was[i]; if (d > bd) { bd = d; best = i; } this.was[i] = parts[i]; } this.acc += tot - this.prev; if (this.accT <= 0) this.accT = 0.35; this.why = best; if (Math.abs(tot - this.prev) > 40) this.pop.kick(Math.min(5, 1.5 + (tot - this.prev) / 120)); this.prev = tot; }
    if (this.accT > 0 && (this.accT -= dt) <= 0) { const a = Math.round(this.acc); this.acc = 0; if (a >= 25 || a <= -25) { const q = this.pops[this.pi++ % 4]; q.t = 0; q.l.set(`${a > 0 ? '+' : '−'}${Math.abs(a)} ${WHY[this.why]}`); q.col = a > 0 ? C.marigold : C.tomato; } }
    this.shown = Math.abs(tot - this.shown) < 0.6 ? tot : approach(this.shown, tot, 6, dt); const b = this.pop.step(dt, 1), w = 300, h = 108;
    p.push(c.x1 - w / 2 + 6, c.y0 + h / 2 - 8 - (1 - show) * 240, 0, b, 2 - b); p.puffer(0, 0, w, h, PLUM_ONE, 11);
    p.push(w / 2 - 76, h / 2 - 1, 0.03); p.tape(0, 0, 100, 36, LABEL, 12); p.text(this.title, 0, 1, 23, INK, 0.5); p.pop();
    rolling(p, this.shown, w / 2 - 30, -5, 56, NUM, 1); p.pop();
    for (const q of this.pops) { if (q.t > 1.7) continue; q.t += dt; const k = clamp01(q.t / 0.18), o = q.t > 1.3 ? 1 - (q.t - 1.3) / 0.4 : 1; p.push(c.x1 - 20, c.y0 + h + 44 + 26 * (1 - k) - q.t * 8, 0, 0.6 + 0.4 * k + 0.25 * Math.sin(k * Math.PI), undefined, clamp01(o)); p.text(q.l, 0, 0, 36, NUM_OUT, 1, 1, q.col); p.pop(); }
  }
}
