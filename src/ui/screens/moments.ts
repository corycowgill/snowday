/** Short scenes between playing: day intro, viewfinder, survival timelapse. */
import { clockLabel } from '../../core/day';
import type { Ctx } from '../ctx';
import { BADGE, BIG, BODY_OUT, INK, LABEL, NUM, NUM_OUT, RIBBON } from '../ctx';
import { I } from '../kit/icons';
import { Label } from '../kit/text';
import { C, backOut, clamp01, mixInto, type RGB } from '../kit/theme';
import { Spring, approach } from '../kit/spring';
import { L } from './parts';
const COL: RGB[] = [C.spruce, [0.36, 0.33, 0.68], C.tomato];
export class Intro {
  t = 0; reset() { this.t = 0; }
  draw(c: Ctx, a: number) {
    if (a < 0.01) return; const { p, m, W, H } = c; this.t += c.dt; const d = m.day?.config; if (!d) return; const T = this.t, k = backOut(clamp01(T / 0.45), 1.6), n = L(d.name, 'num'), w = Math.max(760, n.width * 92 + 230), y = H * 0.36;
    p.push(W / 2, y, -0.02, 1, 1, a); p.push(0, 0, 0, Math.max(0.01, k), 1); p.tape(0, 0, w, 150, RIBBON, 100, 1, COL[m.dayIndex % 3], C.cream); p.pop(); const s = backOut(clamp01((T - 0.18) / 0.4), 2.4); if (s > 0.01) { p.push(0, 0, 0, s, s); p.text(n, 0, 2, 92, BIG, 0.5); p.pop(); }
    const q = backOut(clamp01((T - 0.42) / 0.35), 2); if (q > 0.01) { const l = L(d.tagline, 'bold'); p.push(0, 112, 0.025, q, q); p.tape(0, 0, l.width * 34 + 60, 58, LABEL, 101); p.text(l, 0, 1, 34, INK, 0.5); p.pop(); } p.pop();
  }
}
export class Finder {
  private s = new Spring(0, 140, 17);
  draw(c: Ctx, on: boolean) {
    const k = this.s.step(c.dt, on ? 1 : 0); if (k < 0.01) return; const { p, W, H, t } = c, z = 1 + (1 - k) * 0.35 + Math.sin(t * 1.3) * 0.002; p.push(W / 2, H / 2, 0, z, z, clamp01(k)); p.scene(5, 0, 0, W * 1.02, H * 1.02, C.cream, C.cream, C.cream, 100, 92, 120, 0, 0, 0, 0, 0, 0);
    p.push(-W / 2 + 214, -H / 2 + 138); p.soft(0, 0, 22, 22, 11, 2, C.tomato, Math.sin(t * 4) > -0.2 ? 1 : 0.15); p.text(L('Say freeze', 'num'), 28, 0, 36, NUM_OUT); p.pop(); const d = c.m.day; if (d) p.text(L(clockLabel(Math.floor(d.hour * 12) / 12), 'num'), W / 2 - 200, -H / 2 + 138, 36, NUM_OUT, 1);
    p.text(L('The photo locks your size and style. After that, it is just you and the sun.', 'body'), 0, H / 2 - 178, 27, BODY_OUT, 0.5); p.pop();
  }
}
export class Survival {
  private s = new Spring(0, 130, 16); private hp = 1; private lab = new Label('num'); private min = -1; private kick = new Spring(1, 240, 12); private col = [0, 0, 0]; private word = new Label('bold');
  draw(c: Ctx, on: boolean) {
    const k = this.s.step(c.dt, on ? 1 : 0); if (k < 0.01) return; const { p, W, m, dt, t } = c, sv = m.survival; const hour = sv?.hour ?? m.day?.hour ?? 16, hp = clamp01(sv?.health ?? 1); if (hp < this.hp - 0.03) this.kick.kick(2.5); this.hp = approach(this.hp, hp, 7, dt);
    const mi = Math.floor(hour * 6) * 10; if (mi !== this.min) { this.min = mi; this.lab.set(clockLabel(mi / 60)); } const q = this.kick.step(dt, 1), low = clamp01((0.35 - this.hp) / 0.35);
    p.push(W / 2, c.y0 + 128 - (1 - k) * 420, 0, 1, 1); p.patch(0, 0, 252, 252, BADGE, 110, C.cream, C.marigold); p.scene(7, 0, 0, 222, 222, C.cream, C.plum, C.tomato, ((hour % 12) / 12) * Math.PI * 2, (hour % 1) * Math.PI * 2, 0, 0, 0, 0, 0, 0, 4);
    p.tape(0, 142, 366, 82, RIBBON, 111, 1, C.plum, C.marigold); p.text(this.lab, 0, 143, 50, NUM, 0.5); p.pop();
    const col = this.hp > 0.5 ? mixInto(this.col, C.marigold, C.good, clamp01((this.hp - 0.5) * 6)) : mixInto(this.col, C.tomato, C.marigold, this.hp * 2); p.push(W / 2 + low * 2.5 * Math.sin(t * 40), c.y1 - 60 + (1 - k) * 260, 0, q, 2 - q); p.bar(0, 0, 780, 46, this.hp, col as RGB, C.plum); p.sprite(this.hp > 0.35 ? I.Snowman : I.Drop, -390, -6, 128);
    this.word.set(this.hp > 0.7 ? 'Standing proud' : this.hp > 0.35 ? 'Getting drippy' : this.hp > 0.02 ? 'Hang in there' : 'Puddle'); p.text(this.word, 0, -52, 34, BODY_OUT, 0.5); p.pop();
  }
}
