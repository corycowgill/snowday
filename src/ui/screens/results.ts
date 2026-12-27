import { clockLabel } from '../../core/day';
import type { Ctx } from '../ctx';
import { BODY, COAT, INK, LABEL, NUM, PLUM_ONE, RIBBON } from '../ctx';
import { I } from '../kit/icons';
import { C, clamp01, easeOut, type RGB } from '../kit/theme';
import { Spring } from '../kit/spring';
import { rolling } from '../hud/score';
import { L, button, commas, stagger } from './parts';
const LINE0 = 0.7, STEP = 0.28, SPRUCE_COAT = { ...COAT, col: [0.09, 0.42, 0.39] as RGB, stitch: C.mint }, PRINT = { ...LABEL, r: 8, inset: 13, stitch: C.tomato, edge: C.cream, shadow: 0.7 };
/** The print goes in the album, the sums run, the stars get slapped on. */
export class Results {
  t = 0; private star = [new Spring(3, 330, 19), new Spring(3, 330, 19), new Spring(3, 330, 19)]; private hit = [false, false, false]; private quake = new Spring(0, 300, 14); private total = 0;
  onStar: (i: 1 | 2 | 3) => void = () => {};
  reset() { this.t = 0; this.total = 0; this.hit.fill(false); this.star.forEach((s) => s.set(3)); }
  draw(c: Ctx) {
    const r = c.m.results; if (!r) return; const { p, W, H, dt, t } = c; this.t += dt; if (c.f.ok || c.f.pressed) { if (this.t < 6 && this.t > 0.4) this.t = 6; } const T = this.t;
    const q = this.quake.step(dt, 0); p.push(q * 6, q * 3, q * 0.002); p.puffer(W / 2, H / 2, W + 300, H + 90, SPRUCE_COAT, 120); p.scene(8, W / 2, H / 2, W, H, C.plumDeep, C.plum, C.plum, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0.45);
    // print
    const e = easeOut(T / 0.5), px = W / 2 - 448, py = 452, pw = 804, ph = 620; p.push(px - (1 - e) * 900, py, -0.032 - (1 - e) * 0.4); p.felt(0, 0, pw, ph, PRINT, 121); const tex = r.photo?.image as { width?: number; height?: number } | undefined, ar = tex?.width && tex?.height ? tex.width / tex.height : 1.6; p.photo(0, -34, pw - 64, ph - 134, ar, ((T * 0.5) % 3.2) - 0.4);
    p.text(L(r.name || 'Mister Nobody', 'num'), 0, ph / 2 - 57, 48, NUM_INK, 0.5); for (const s of [-1, 1]) { p.push(s * (pw / 2 - 34), -ph / 2 + 26, s * 0.75); p.tape(0, 0, 150, 40, LABEL, 122, 1, C.tomato, C.cream); p.pop(); } p.pop();
    // facts
    const fy = py + ph / 2 + 66; const f = clamp01((T - 0.5) / 0.3); if (f > 0) { p.push(px, fy, 0, 1, 1, f); this.fact(c, -262, I.Ruler, `${Math.round(r.height * 100)} cm`, 'Tall'); this.fact(c, 0, I.Weight, `${Math.round(r.mass)} kg`, 'Snow'); this.fact(c, 262, I.Sun, clockLabel(Math.min(23.9, Math.max(0, r.survivedUntil + 1e-4))), 'Stood until'); p.pop(); }
    // sums
    const n = Math.min(6, r.lines.length), sx = W / 2 + 432, w = 760, h = 306 + n * 62, sy = c.y0 + 150 + h / 2, k = stagger(T - 0.25, 0); p.push(sx + (1 - k) * 1000, sy, (1 - k) * 0.1); p.puffer(0, 0, w, h, PLUM_ONE, 124); let run = 0;
    for (let i = 0; i < n; i++) { const a = clamp01((T - LINE0 - i * STEP) / 0.22); if (a <= 0) break; const l = r.lines[i], y = -h / 2 + 122 + i * 62; run += l.points * easeOut(a); p.push((1 - easeOut(a)) * 60, y, 0, 1, 1, a); p.text(L(l.label), -w / 2 + 44, 0, 31, BODY); p.text(L(l.value), 90, 0, 27, BODY, 1, 1, C.lilac); p.text(L(l.points > 0 ? `+${commas(l.points)}` : l.points < 0 ? `−${commas(Math.abs(l.points))}` : '·', 'num'), w / 2 - 44, 0, 32, NUM, 1, 1, l.points < 0 ? C.tomato : C.cream); p.pop(); p.stitchLine(-w / 2 + 40, y + 31, w / 2 - 40, y + 31, C.lilac, 2.4, 11, 0.4 * a); }
    const tEnd = LINE0 + n * STEP, tt = clamp01((T - tEnd) / 0.7); this.total = tt >= 1 ? r.total : tt > 0 ? run + (r.total - run) * easeOut(tt) : run; const ty = h / 2 - 116; p.text(L('Total', 'num'), -w / 2 + 44, ty + 6, 46, NUM, 0, 1, C.blush); rolling(p, Math.max(0, this.total), w / 2 - 40, ty, 92, NUM, 1, C.marigold);
    // stars land on the top edge of the panel
    for (let i = 0; i < 3; i++) { const x = (i - 1) * 172, y = -h / 2 + 6 - (i === 1 ? 26 : 0), z = i === 1 ? 192 : 162, at = tEnd + 0.75 + i * 0.42; p.sprite(I.StarOff, x, y, z, 0, C.white, 0.55); if (i < r.stars && T > at) { if (!this.hit[i]) { this.hit[i] = true; this.star[i].set(2.6); this.star[i].v = -16; this.quake.kick(9); this.onStar((i + 1) as 1 | 2 | 3); } const s = this.star[i].step(dt, 1), o = clamp01((T - at) / 0.9); if (o < 1) p.scene(10, x, y, z * 2.6, z * 2.6, C.marigold, C.cream, C.cream, t * 0.7, 0, 0, 0, 0, 0, 0, 0, 0, (1 - o) * 0.8); p.push(x, y, (s - 1) * 0.5 + (i - 1) * 0.08, s, s); p.sprite(I.Star, 0, 0, z, 0, C.white, 0.6); p.pop(); if (o < 1) for (let j = 0; j < 8; j++) { const a = j * 0.785 + i, d = z * (0.4 + easeOut(o) * 0.55); p.scene(9, x + Math.cos(a) * d, y + Math.sin(a) * d + o * o * 50, 22 * (1 - o) + 2, 22 * (1 - o) + 2, C.snow, C.snow, C.snow, j * 0.21, 0, 0, 0, 0, 0, 0, 0, 3); } } }
    if (r.newBest && T > tEnd + 0.7) { const s = stagger(T - tEnd - 0.7, 0); p.push(w / 2 - 128, h / 2 - 8, -0.08, s, s); p.tape(0, 0, 284, 56, RIBBON, 125, 1, C.tomato, C.cream); p.text(L('New best', 'num'), 0, 1, 29, NUM, 0.5); p.pop(); } p.pop();
    const by = H - 92, bh = c.small ? 118 : 80, bf = c.small ? 35 : 32, bk = stagger(T - 0.6, 0); const a = button(c, 'r.next', 'Next day', W / 2 + 206, by, 300, bh, true, bf, Math.max(0.01, bk)), b = button(c, 'r.again', 'Same again', W / 2 + 528, by, 310, bh, false, bf, Math.max(0.01, bk)), d = button(c, 'r.quit', 'Title', W / 2 + 794, by, 190, bh, false, bf, Math.max(0.01, bk)); p.pop(); if (T > 1) { if (a.clicked) c.act({ type: 'nextDay' }); else if (b.clicked) c.act({ type: 'restart' }); else if (d.clicked) c.act({ type: 'quit' }); }
  }
  private fact(c: Ctx, x: number, i: I, v: string, l: string) { const { p } = c; p.tape(x, 0, 246, 78, LABEL, 126 + i); p.sprite(i, x - 84, 0, 70); const n = L(v, 'num'); p.text(n, x - 42, -11, Math.min(28, 150 / n.width), INK); p.text(L(l), x - 42, 19, 21, INK, 0, 1, C.bark); }
}
const NUM_INK = { ...NUM, col: C.plum, shadow: 0 };
