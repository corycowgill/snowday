import type { HudModel } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { BODY, NUM, PATCH } from '../ctx';
import { I } from '../kit/icons';
import { Label } from '../kit/text';
import { C, clamp01, easeOut } from '../kit/theme';
import { Spring } from '../kit/spring';
const TONE = { good: { col: C.spruce, edge: C.marigold, icon: I.Star }, warn: { col: C.marigoldDeep, edge: C.cream, icon: I.Warn }, bad: { col: C.tomatoDeep, edge: C.cream, icon: I.Break } } as const;
/** Patches slapped onto the screen. They land hard, then peel off. */
export class Toast {
  private id = -1; private t = 99; private title = new Label('num'); private detail = new Label('body', '', 24); private tone: keyof typeof TONE = 'good'; private sc = new Spring(1, 340, 17); private out = 0; private w = 400; private rot = 0;
  draw(c: Ctx, m: HudModel['toast'], y: number) {
    const { p, dt } = c;
    if (m && m.id !== this.id) { this.id = m.id; this.t = 0; this.out = 0; this.title.set(m.title); this.detail.set(m.detail ?? ''); this.tone = TONE[m.tone] ? m.tone : 'good'; this.sc.set(2.1); this.sc.v = -14; this.rot = m.id % 2 ? -0.028 : 0.022; this.w = Math.max(this.title.width * 36, this.detail.width * 25) + 158; }
    if (this.t > 50) return; this.t += dt; if ((!m && this.t > 2.2) || this.t > 5) this.out += dt / 0.4; if (this.out >= 1) { this.t = 99; return; }
    const s = this.sc.step(dt, 1), h = 84 + this.detail.lines * 30 * (this.detail.n ? 1 : 0), k = TONE[this.tone], o = this.out * this.out, a = clamp01(this.t / 0.07);
    p.push(c.W / 2 + o * 90, y + h / 2 + o * 420, this.rot + o * 0.7, s, s, a);
    // snow knocked loose by the slap
    const d = clamp01(this.t / 0.55); if (d > 0 && d < 1) for (let i = 0; i < 12; i++) { const an = i * 2.4, r = 0.5 + easeOut(d) * (0.32 + (i % 4) * 0.06); p.scene(9, Math.cos(an) * this.w * r * 1.05, Math.sin(an) * h * r * 1.5 + d * d * 60, 24 * (1 - d) + 3, 24 * (1 - d) + 3, C.snow, C.snow, C.snow, i * 0.17, 0, 0, 0, 0, 0, 0, 0, 3); }
    p.patch(0, 0, this.w, h, PATCH, 21, k.col, k.edge); const ix = -this.w / 2 + 62; p.push(ix, 0, Math.sin(this.t * 14) * 0.25 * Math.exp(-this.t * 3)); p.sprite(k.icon, 0, 0, 92); p.pop();
    const ty = this.detail.n ? -h / 2 + 40 : 0; p.text(this.title, ix + 54, ty, 36, NUM); p.text(this.detail, ix + 54, ty + 36, 25, BODY, 0, 1, C.cream); p.pop();
  }
}
