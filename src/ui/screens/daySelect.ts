import { DAYS, type DayConfig } from '../../core/day';
import { clockLabel } from '../../core/day';
import type { Ctx } from '../ctx';
import { BODY, BODY_OUT, COAT, INK, LABEL, NUM, PATCH, PLUM_ONE, RIBBON } from '../ctx';
import { I, SCENE_CELL } from '../kit/icons';
import { C, clamp01, type RGB } from '../kit/theme';
import { Spring } from '../kit/spring';
import { L, button, commas, stagger } from './parts';
import { keyGlyph, glyph } from '../hud/glyphs';
const COL: RGB[] = [C.spruce, [0.36, 0.33, 0.68], C.tomato], sign = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}°`;
const facts = (d: DayConfig) => [{ i: I.Clock, a: `${clockLabel(d.startHour).replace(':00', '')} to ${clockLabel(d.endHour).replace(':00', '')}`, b: 'Daylight' }, { i: I.Thermo, a: `${sign(d.tempStart)} to ${sign(d.tempPeak)}`, b: 'Air' }, { i: I.Ruler, a: `${Math.round(d.snowDepth * 100)} cm`, b: 'Snow depth' }, { i: d.snowfall > 0 ? I.Flake : d.cloud > 0.2 ? I.Cloud : I.Sun, a: d.snowfall > 0 ? 'Still snowing' : d.cloud > 0.2 ? 'Some cloud' : 'Clear sky', b: 'Sky' }];
const FACTS = DAYS.map(facts);
/** Three days sewn onto a jacket sleeve. */
export class DaySelect {
  t = 0; sel = 0; private t0 = -1; /* a first tap only looks */ private flip = new Spring(1, 220, 15); private tilt = DAYS.map(() => new Spring(0, 90, 8)); reset() { this.t = 0; this.t0 = this.sel; }
  draw(c: Ctx) {
    const { p, m, f, dt, W, H } = c; this.t += dt; const T = this.t;
    p.puffer(W / 2, H / 2, W + 260, H + 60, COAT, 70); p.scene(8, W / 2, 90, W, 180, C.plum, C.plum, C.plum, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.35); p.scene(8, W / 2, H - 170, W, 340, C.plum, C.plum, C.plum, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0.5);
    p.push(W / 2, 84, -0.008); p.tape(0, 0, 640, 78, RIBBON, 71, 1, C.plum, C.marigold); p.text(L('Pick your snow day', 'num'), 0, 1, 42, NUM, 0.5); p.pop();
    const pw = 448, ph = 466, gap = 526, y = 402;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < DAYS.length; i++) {
      if ((i === this.sel) !== (pass === 1)) continue; const d = DAYS[i], x = W / 2 + (i - 1) * gap, it = f.item(p, DID[i], x, y, pw, ph + 60, dt, i === this.sel); if (it.focused && this.sel !== i) { this.sel = i; this.flip.set(0.86); this.flip.v = 5; this.tilt[i].kick(1.6); }
      const z = it.hot.x, on = i === this.sel ? 1 : 0, e = stagger(T - 0.1, i, 0.1, 0.5), s = (1 + 0.07 * z - 0.05 * it.press.x) * Math.max(0.01, e), r = [-0.025, 0.012, 0.028][i] * (1 - z) + this.tilt[i].step(dt, 0) * 0.06; if (it.clicked && (m.device !== 'touch' || this.t0 === i)) c.act({ type: 'pickDay', index: i }); if (it.clicked) this.t0 = i;
      p.push(x, y - z * 10, r, s, s); p.patch(0, 0, pw, ph, BIGP, 72 + i, C.plum, on ? C.cream : C.lilac); const q = SCENE_CELL[i]; p.spriteWide(q % 8, Math.floor(q / 8), 2, 2, 0, 0, pw - 26, ph - 26, 0, 1, 0, 36, on ? 0 : 0.18);
      const nm = L(d.name, 'num'); p.tape(0, 126, Math.max(400, nm.width * 38 + 104), 76, RIBBON, 75 + i, 1, COL[i], C.cream); p.text(nm, 0, 127, 38, NUM, 0.5);
      const best = m.bestScores?.[d.id], n = best?.stars ?? 0; for (let k = 0; k < 3; k++) p.sprite(k < n ? I.Star : I.StarOff, (k - 1) * 78, 206 - (k === 1 ? 0 : 6), k === 1 ? 94 : 80, 0, C.white, 0.6); p.pop();
    }
    const d = DAYS[this.sel], k = this.flip.step(dt, 1), e = clamp01((T - 0.45) / 0.3), w = 1340, h = 206; p.push(W / 2, H - 206 + (1 - e) * 400, 0, k, 2 - k); p.puffer(0, 0, w, h, PLUM_ONE, 78);
    const tl = L(d.tagline, 'bold'), tw = tl.width * 30 + 60; p.push(-w / 2 + 40 + tw / 2, -h / 2 + 3, -0.012); p.tape(0, 0, tw, 48, LABEL, 79); p.text(tl, 0, 1, 30, INK, 0.5); p.pop();
    const F = FACTS[this.sel]; for (let i = 0; i < 4; i++) { const x = -w / 2 + 48 + (i % 2) * 330, yy = -30 + Math.floor(i / 2) * 76; p.sprite(F[i].i, x + 28, yy, 66); p.text(L(F[i].a, 'bold'), x + 72, yy - 11, 28, BODY); p.text(L(F[i].b), x + 72, yy + 18, 21, BODY, 0, 1, C.lilac); }
    p.stitchLine(76, -h / 2 + 34, 76, h / 2 - 30, C.lilac, 3, 12, 0.7); const best = m.bestScores?.[d.id]; for (let i = 0; i < 3; i++) { const x = 176 + i * 152; for (let j = 0; j <= i; j++) p.sprite(I.Star, x + (j - i / 2) * 34, -36, 50); p.text(L(commas(d.goals[i]), 'num'), x, 8, 28, NUM, 0.5, 1, (best?.score ?? 0) >= d.goals[i] ? C.marigold : C.cream); }
    p.text(L(best ? `Your best: ${commas(best.score)}` : 'No snowman here yet'), 176 + 152, 54, 25, BODY, 0.5, 1, C.blush); p.pop();
    const pad = m.device === 'gamepad', yy = H - 52;
    if (m.device === 'touch') { if (button(c, 'day.back', 'Back', c.x0 + 130, 92, 230, 104, false, 40).clicked || f.back) { c.act({ type: 'back' }); return; } if (button(c, 'day.go', 'Go!', c.x1 - 130, 92, 230, 104, false, 44).clicked) c.act({ type: 'pickDay', index: this.sel }); return; }
    if (pad) glyph(p, 'primary', 'gamepad', W / 2 - 150, yy, 46); else keyGlyph(p, 'Enter', W / 2 - 166, yy, 46, 86); p.text(L('Zip up and go'), W / 2 - 108, yy, 26, BODY_OUT); if (pad) glyph(p, 'back', 'gamepad', W / 2 + 130, yy, 46); else keyGlyph(p, 'Esc', W / 2 + 130, yy, 46, 70); p.text(L('Back'), W / 2 + 176, yy, 26, BODY_OUT);
    if (f.back) c.act({ type: 'back' });
  }
}
const BIGP = { ...PATCH, r: 48, edgeW: 14, shadow: 0.7 }, DID = DAYS.map((d) => `day.${d.id}`);
