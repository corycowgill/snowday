import { clockLabel, dayStateAt, type DayConfig, type DayState } from '../../core/day';
import type { Ctx } from '../ctx';
import { BODY, NUM_OUT, PATCH, RIBBON } from '../ctx';
import { I } from '../kit/icons';
import { Label, NumLabel } from '../kit/text';
import { C, clamp01, mixInto, type RGB } from '../kit/theme';
import { Spring, approach } from '../kit/spring';

const thawWord = (t: number) => (t < 0.12 ? 'Freezing' : t < 0.4 ? 'Holding' : t < 0.72 ? 'Dripping' : 'Melting fast');
/** Sun patch on a stitched arc, clock, temperature, thaw band. */
export class Tracker {
  private clock = new Label('num'); private minute = -1; private temp = new NumLabel('body', (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}°`, 0.1); private word = new Label('body');
  private pop = new Spring(1, 200, 14); private level = 0; private thaw = 0; private danger = 0.8; private cfg: DayConfig | null = null; private edge = [0, 0, 0];
  draw(c: Ctx, d: DayState, show: number) {
    const { p, t, dt } = c; if (show < 0.01 || !d?.config) return;
    if (d.config !== this.cfg) { this.cfg = d.config; this.danger = 0.86; for (let i = 0; i <= 60; i++) { const q = i / 60; if (dayStateAt(d.config, d.config.startHour + q * (d.config.endHour - d.config.startHour)).thaw > 0.78) { this.danger = q; break; } } this.danger = Math.min(0.86, Math.max(0.6, this.danger)); }
    const m = Math.floor(d.hour * 60 / 5) * 5; if (m !== this.minute) { this.minute = m; this.clock.set(clockLabel(m / 60)); }
    this.temp.num(d.airTemp); this.word.set(thawWord(d.thaw)); this.thaw = approach(this.thaw, d.thaw, 2, dt);
    const lv = d.thaw < 0.4 ? 0 : d.thaw < 0.72 ? 1 : 2; if (lv > this.level) this.pop.kick(3.2); this.level = lv;
    const s = this.pop.step(dt, 1), hot = clamp01((this.thaw - 0.6) / 0.4), beat = hot * (0.5 + 0.5 * Math.sin(t * 5)), pr = clamp01(d.progress);
    p.push(c.W / 2, c.y0 + 52 - (1 - show) * 260, 0, s, 2 - s);
    const edge = mixInto(this.edge, C.marigold, C.tomato, hot * (0.7 + 0.3 * beat)) as RGB;
    // woven tag hangs behind the patch
    p.tape(0, 84, 318, 46, RIBBON, 1, 1, this.level === 2 ? C.tomato : this.level === 1 ? C.marigoldDeep : C.spruce, C.cream);
    p.patch(0, 0, 584, 132, PATCH, 1, C.plum, edge); p.scene(0, 0, 0, 556, 104, C.plum, C.cream, C.cream, pr, this.danger, this.thaw, 24, 42, 232, 70, 0, 2);
    p.scene(11, 0, -64, 520, 24, C.snow, C.snow, C.snow, 1 - clamp01(this.thaw * 1.15), 0.3, 0, 0, 0, 0, 0, 0, 34);
    const a = pr * Math.PI, sx = -Math.cos(a) * 232, sy = 42 - Math.sin(a) * 70, z = 60 + beat * 10 + hot * 8;
    p.push(sx, sy, t * (0.12 + hot * 0.5)); p.sprite(I.Sun, 0, 0, z); p.pop();
    p.text(this.clock, 0, 22, 38, NUM_OUT, 0.5);
    const w = this.temp.width * 27 + 14 + this.word.width * 24, x = -w / 2; p.text(this.temp, x, 86, 27, BODY); p.text(this.word, x + this.temp.width * 27 + 14, 86, 24, BODY);
    p.pop();
  }
}
