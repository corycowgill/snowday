import type { Prompt, Verb } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { BODY, TAPE } from '../ctx';
import { Label } from '../kit/text';
import { C, clamp01 } from '../kit/theme';
import { Spring, approach } from '../kit/spring';
import { glyph, glyphWidth } from './glyphs';

const OFF = [0.24, 0.2, 0.33] as const;
class Slot { on = new Spring(0, 260, 22); w = 0; x = 0; label = new Label('body'); verb: Verb = 'primary'; prog = 0; press = 0; bump = new Spring(1, 260, 13); dis = false; fresh = true; seen = 0; hold = false }
/** Key caps riding on woven tape, centred along the bottom, nudged and shrunk to stay between x0 and x1.
 *  As a column they stack upward from y at the left margin, first one on top. */
export class Prompts {
  private slots: Slot[] = []; private frame = 0; private cx = 0; private k = 1; private col = false;
  draw(c: Ctx, list: Prompt[] | null, y: number, show: number, x0: number, x1: number, column = false) {
    const { p, dt } = c; this.frame++; if (column !== this.col) { this.col = column; for (const s of this.slots) { s.on.set(0); s.fresh = true; } }
    if (list) for (let i = 0; i < list.length && i < 5; i++) {
      const q = list[i]; let s: Slot | null = null; for (const e of this.slots) if (e.verb === q.verb) { s = e; break; }
      if (!s) { s = new Slot(); s.verb = q.verb; this.slots.push(s); }
      s.label.set(q.label); s.dis = !!q.disabled; s.hold = !!q.hold; const pr = clamp01(q.progress ?? 0); if (pr >= 1 && s.prog < 0.99) s.bump.kick(5); s.prog = pr > s.prog ? approach(s.prog, pr, 24, dt) : approach(s.prog, pr, 12, dt); s.seen = this.frame + i * 1e-3;
    }
    const gap = 16, sz = 50; let tot = -gap, rows = 0;
    for (const s of this.slots) { const live = s.seen >= this.frame; s.on.step(dt, live && show > 0.5 ? 1 : 0); s.w = glyphWidth(s.verb, c.m.device, sz) + 14 + s.label.width * 27 + 36; tot += (s.w + gap) * clamp01(s.on.x); if (live) rows++; }
    if (column) { this.stack(c, y, x0, rows); return; }
    const k1 = Math.min(1, (x1 - x0) / Math.max(1, tot)), half = (tot * k1) / 2, to = Math.min(Math.max(c.W / 2, x0 + half), x1 - half);
    if (!this.cx || show < 0.5) { this.cx = to; this.k = k1; } this.cx = approach(this.cx, to, 14, dt); this.k = approach(this.k, k1, 14, dt);
    let x = -tot / 2; p.push(this.cx, y, 0, this.k, this.k);
    for (let k = 0; k < 5; k++) for (const s of this.slots) {
      const ord = Math.round((s.seen - Math.floor(s.seen)) * 1e3); if (ord !== k) continue; const o = clamp01(s.on.x); if (o < 0.01) continue;
      const tx = x + (s.w * o) / 2; x += (s.w + gap) * o; if (s.fresh) { s.x = tx; s.fresh = false; } s.x = approach(s.x, tx, 18, dt); s.press = approach(s.press, s.prog > 0.01 ? 1 : 0, 20, dt);
      const g = glyphWidth(s.verb, c.m.device, sz), b = s.bump.step(dt, 1); p.push(s.x, (1 - s.on.x) * 90, 0, b, b);
      this.key(c, s, k, sz, g);
      p.pop();
    }
    p.pop();
  }
  private key(c: Ctx, s: Slot, k: number, sz: number, g: number) {
    const { p } = c;
    p.tape(14, 0, s.w - 24, 46, TAPE, k, 1, s.dis ? OFF : TAPE.col, s.dis ? C.grey : TAPE.edge); glyph(p, s.verb, c.m.device, -s.w / 2 + g / 2 + 4, 0, sz, s.press, s.prog, s.dis); p.text(s.label, -s.w / 2 + g + 20, 1, 27, BODY, 0, 1, s.dis ? C.grey : C.cream);
  }
  private stack(c: Ctx, y: number, x0: number, rows: number) {
    const { p, dt } = c, sz = 50, z = 0.9, pitch = 50;
    for (const s of this.slots) {
      const o = clamp01(s.on.x); if (o < 0.01) continue; const ord = Math.round((s.seen - Math.floor(s.seen)) * 1e3);
      const ty = s.seen >= this.frame ? y - (rows - 1 - ord) * pitch : s.x; if (s.fresh) { s.x = ty; s.fresh = false; } s.x = approach(s.x, ty, 18, dt); s.press = approach(s.press, s.prog > 0.01 ? 1 : 0, 20, dt);
      const b = s.bump.step(dt, 1) * z; p.push(x0 + (s.w / 2) * z - (1 - s.on.x) * 360, s.x, 0, b, b); this.key(c, s, ord, sz, glyphWidth(s.verb, c.m.device, sz)); p.pop();
    }
  }
}
