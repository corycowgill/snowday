import type { HudModel } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { BODY, INK, LABEL, NUM, PLUM_ONE } from '../ctx';
import { Label } from '../kit/text';
import { C } from '../kit/theme';
import { Spring } from '../kit/spring';
import { glyph, glyphWidth } from './glyphs';
/** One instruction at a time, pinned on the right under the score. */
export class Tutorial {
  private show = new Spring(0, 150, 16); private last: NonNullable<HudModel['tutorial']> | null = null; private step = new Label('bold'); private title = new Label('num', '', 13); private text = new Label('body', '', 14); private n = -1; private flip = new Spring(1, 220, 14);
  draw(c: Ctx, m: HudModel['tutorial'], want: boolean) {
    if (m) this.last = m; const q = this.last, s = this.show.step(c.dt, m && want ? 1 : 0); if (!q || s < 0.01) return; const { p, t } = c, w = 452;
    const vw = q.verb ? glyphWidth(q.verb, c.m.device, 66) + 20 : 0; if (this.n !== q.step) { this.n = q.step; this.flip.set(0.8); this.flip.v = 6; } this.step.set(`Step ${q.step} of ${q.total}`); this.title.set(q.title, (w - 64) / 31); this.text.set(q.text, (w - 64 - vw) / 26);
    const th = this.title.lines * 36, h = 66 + th + Math.max(this.text.lines * 31, vw ? 66 : 0), k = this.flip.step(c.dt, 1);
    p.push(c.x1 - w / 2 + 6 + (1 - s) * (w + 100), c.y0 + 176 + h / 2, (1 - s) * 0.12, k, 2 - k); p.puffer(0, 0, w, h, PLUM_ONE, 31); const sw = this.step.width * 23 + 36; p.push(-w / 2 + 30 + sw / 2, -h / 2 + 2, -0.02); p.tape(0, 0, sw, 36, LABEL, 32); p.text(this.step, 0, 1, 23, INK, 0.5); p.pop();
    const x = -w / 2 + 34, y = -h / 2 + 52; p.text(this.title, x, y, 31, NUM, 0, 1, C.marigold); p.text(this.text, x + vw, y + th + 6, 26, BODY); if (q.verb) glyph(p, q.verb, c.m.device, x + vw / 2 - 10, y + th + 16, 66, 0.5 + 0.5 * Math.sin(t * 5)); p.pop();
  }
}
