import type { Ctx } from '../ctx';
import { BODY_OUT, LABEL, INK, PLUM_ONE } from '../ctx';
import { LOGO } from '../kit/logo';
import { C, backOut, clamp01 } from '../kit/theme';
import { Label } from '../kit/text';
import { Spring } from '../kit/spring';
import { L, button, commas, stagger } from './parts';
import { settingsRows } from './settings';
import { keyGlyph, glyph } from '../hud/glyphs';

/** Logotype over the live yard; menu hangs beneath it. */
export class Title {
  t = 0; settings = false; private best = new Label('bold'); private bestN = 0; private slide = new Spring(0, 150, 17);
  reset() { this.t = 0; this.settings = false; }
  private item(c: Ctx, i: number, id: string, txt: string, bx: number, y: number, def: boolean) { const z = c.small ? 1.36 : 1; return button(c, id, txt, bx + 26 * i + (z - 1) * 210, y + i * 100 * z - (z - 1) * 60, 420 * z, 80 * z, def, 35 * z, Math.max(0.01, stagger(this.t - 0.35, i))).clicked; }
  draw(c: Ctx, ready: boolean) {
    const { p, m, dt, t } = c; this.t += dt; const T = this.t;
    p.scene(8, c.W * 0.27, c.H / 2, c.W * 0.54, c.H, C.plum, C.plum, C.plum, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0.2 * clamp01(T * 2)); p.scene(8, c.W / 2, c.H - 120, c.W, 240, C.plum, C.plum, C.plum, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0.45);
    const lw = 1060, lh = (lw * LOGO.h) / LOGO.w, cx = c.x0 + 500, s0 = c.small ? clamp01(this.slide.x) : 0, k = backOut(clamp01(T / 0.7), 2.2) * (1 - s0);
    if (ready && k > 0) { p.push(cx, c.y0 + 262 + Math.sin(t * 0.9) * 3, -0.035 + Math.sin(t * 0.7) * 0.006, k, k); p.scene(6, 0, 0, lw, lh, C.tomato, C.marigold, C.cream, LOGO.split, 78, 56, (t * 0.16) % 1.6, 0, 0, 0, 0, 0); p.pop(); }
    const s = this.slide.step(dt, this.settings ? 1 : 0), y = c.y0 + 640, bx = c.x0 + 300 - s * 960;
    if (s < 0.98) { const k0 = m.canContinue ? 1 : 0;
      if (k0 && this.item(c, 0, 't.cont', 'Keep building', bx, y, true)) c.act({ type: 'resume' });
      if (this.item(c, k0, 't.start', k0 ? 'New snow day' : 'Go outside', bx, y, !k0)) c.act({ type: 'start' });
      if (this.item(c, k0 + 1, 't.set', 'Settings', bx, y, false)) this.settings = true; }
    if (s > 0.02) { const b0 = c.small, w = b0 ? 940 : 660, h = b0 ? 900 : 506, x = c.x0 + w / 2 - (1 - s) * 800, yy = c.H - h / 2 - 26; p.push(x, yy); p.puffer(0, 0, w, h, PLUM_ONE, 60); p.push(-w / 2 + 130, -h / 2 + 4, -0.03); p.tape(0, 0, 176, 46, LABEL, 61); p.text(L('Settings', 'bold'), 0, 1, 28, INK, 0.5); p.pop(); settingsRows(c, m.settings, 0, -h / 2 + (b0 ? 100 : 66), w - 50, b0 ? 114 : 62, true); const b = button(c, 't.back', 'Done', 0, h / 2 - (b0 ? 80 : 50), b0 ? 320 : 220, b0 ? 110 : 60, false, b0 ? 44 : 28); p.pop(); if (this.settings && (b.clicked || c.f.back)) this.settings = false; }
    let best = 0; for (const q in m.bestScores) best = Math.max(best, m.bestScores[q].score); if (best > 0) { if (best !== this.bestN) { this.bestN = best; this.best.set(`Best ${commas(best)}`); } p.push(c.x1 - 128, c.y0 + 40, 0.03); p.tape(0, 0, 250, 50, LABEL, 62); p.text(this.best, 0, 1, 28, INK, 0.5); p.pop(); }
    const hx = c.x1 - 200, hy = c.H - 56; if (m.device === 'touch') return; if (m.device === 'gamepad') glyph(p, 'primary', 'gamepad', hx, hy, 46); else keyGlyph(p, 'Enter', hx - 14, hy, 46, 86); p.text(L('Choose'), hx + 40, hy, 26, BODY_OUT);
  }
}
