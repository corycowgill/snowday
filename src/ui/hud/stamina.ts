import type { Ctx } from '../ctx';
import { BADGE, NUM_OUT } from '../ctx';
import { I } from '../kit/icons';
import { NumLabel } from '../kit/text';
import { C, clamp01, mixInto, type RGB } from '../kit/theme';
import { Spring, approach } from '../kit/spring';
/** Mitten warmth: a wool ring that unravels as you strain. Also shows the handful of snow you are carrying. */
export class Stamina {
  private on = new Spring(0, 200, 18); private v = 1; private hold = 0; private col = [0, 0, 0]; private kg = new NumLabel('num', (v) => `${v.toFixed(1)} kg`, 0.1);
  draw(c: Ctx, stamina: number, handful: number, y: number, show: number) {
    const { p, dt, t } = c, s = clamp01(stamina ?? 1); if (s < 0.985) this.hold = 1.1; else this.hold -= dt; const snow = handful >= 0.05;
    const k = this.on.step(dt, show > 0.5 && (this.hold > 0 || snow) ? 1 : 0); this.v = approach(this.v, s, 14, dt); if (k < 0.01) return;
    const low = clamp01((0.32 - this.v) / 0.32), sh = low * 3 * Math.sin(t * 46), col = mixInto(this.col, C.ice, C.marigold, clamp01((this.v - 0.18) * 3)) as RGB;
    p.push(c.W / 2 + sh, y + (1 - k) * 60, 0, k, k); p.patch(0, 0, 92, 92, BADGE, 20, C.plum, C.plumDeep); p.ring(0, 0, 58, 13, this.v, col, C.plumDeep); p.push(0, 0, sh * 0.03); p.sprite(snow ? I.Snowball : I.Mitten, 0, 0, 66, 0, C.white, 0.4, 1, snow ? 0 : low * 0.8); p.pop();
    if (snow) p.text(this.kg.num(handful), 0, 47, 27, NUM_OUT, 0.5); p.pop();
  }
}
