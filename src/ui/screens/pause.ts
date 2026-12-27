import type { Ctx } from '../ctx';
import { INK, LABEL, NUM, PLUM_ONE, RIBBON, BODY } from '../ctx';
import { C, clamp01 } from '../kit/theme';
import { Spring } from '../kit/spring';
import { L, button } from './parts';
import { settingsRows } from './settings';
/** Two pockets: what to do on the left, knobs on the right. */
export class Pause {
  private s = new Spring(0, 160, 18);
  draw(c: Ctx, on: boolean) {
    const k = this.s.step(c.dt, on ? 1 : 0); if (k < 0.01) return; const { p, m, W, H } = c;
    p.soft(W / 2, H / 2, W + 400, H + 400, 10, 4, C.plumDeep, 0.6 * clamp01(k)); 
    p.push(W / 2 - 372, H / 2 + 24 - (1 - k) * 60, 0, 1, 1, clamp01(k * 1.4)); p.push(-(1 - k) * 900, 0, (k - 1) * 0.2); p.puffer(0, 0, 500, 636, PLUM_ONE, 90); p.push(0, -308, -0.02); p.tape(0, 0, 470, 84, RIBBON, 91, 1, C.tomato); p.text(L('Snow break', 'num'), 0, 2, 46, NUM, 0.5); p.pop();
    const a = button(c, 'p.res', 'Keep going', 0, -184, 410, 84, true), b = button(c, 'p.fin', 'Take the photo', 0, -76, 410, 84), d = button(c, 'p.re', 'Start over', 0, 32, 410, 84), e = button(c, 'p.quit', 'Go inside', 0, 140, 410, 84); p.text(L('The sun will wait. Just this once.'), 0, 238, 25, BODY, 0.5, 1, C.lilac); p.pop(); p.pop();
    p.push(W / 2 + 290 + (1 - k) * 900, H / 2 + 24, (1 - k) * 0.2, 1, 1, clamp01(k * 1.4)); p.puffer(0, 0, 740, 636, PLUM_ONE, 92); p.push(-234, -314, 0.02); p.tape(0, 0, 190, 48, LABEL, 93); p.text(L('Settings', 'bold'), 0, 1, 29, INK, 0.5); p.pop(); settingsRows(c, m.settings, 0, -222, 680, 92); p.pop();
    if (!on) return; if (a.clicked || c.f.back) c.act({ type: 'resume' }); else if (b.clicked) c.act({ type: 'finish' }); else if (d.clicked) c.act({ type: 'restart' }); else if (e.clicked) c.act({ type: 'quit' });
  }
}
