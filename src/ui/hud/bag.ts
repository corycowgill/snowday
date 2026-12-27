import type { HudModel } from '../../core/contracts';
import { decorById, type DecorDef } from '../../core/decor';
import type { Ctx } from '../ctx';
import { BADGE, BODY, INK, LABEL, NUM, PATCH, PLUM } from '../ctx';
import { decorCell } from '../kit/decorSheet';
import { I } from '../kit/icons';
import { Label } from '../kit/text';
import { C, clamp01 } from '../kit/theme';
import { Spring, approach } from '../kit/spring';
import { glyph } from './glyphs';
import { L } from '../screens/parts';
class Cell { z = new Spring(0, 240, 18); n = new Label('bold'); c = -1; bump = new Spring(1, 260, 12) }
const EFFECT = [{ i: I.Shade, l: 'Casts shade', f: (d: DecorDef) => d.shade >= 0.1 }, { i: I.Insulate, l: 'Insulates', f: (d: DecorDef) => d.insulation >= 0.25 }, { i: I.Weight, l: 'Heavy', f: (d: DecorDef) => d.mass >= 0.35 }, { i: I.SunSoak, l: 'Soaks up sun', f: (d: DecorDef) => d.heat >= 0.25 }];
export const BAG_TOP = 306;
/** Fold-out pouch, wool-lined. A strip of patches; the chosen one comes forward with its name and habits. */
export class Bag {
  private open = new Spring(0, 130, 15); private cells: Cell[] = []; private scroll = 0; private name = new Label('num'); private blurb = new Label('body'); private pts = new Label('num'); private swap = new Spring(1, 240, 14); private id = ''; 
  get amount() { return this.open.x; }
  draw(c: Ctx, m: HudModel, want: boolean) {
    const o = this.open.step(c.dt, want ? 1 : 0); if (o < 0.01) return; const { p, dt, f } = c, w = Math.min(1500, c.x1 - c.x0), h = 252, bag = m.bag ?? [];
    p.push(c.W / 2, c.H - h / 2 + 26 + (1 - o) * 460, 0, 1, 1); 
    p.puffer(0, 22, w, h + 40, PLUM, 41, 1, 60); p.knit(0, 4, w - 54, h - 60, 17, C.wool, C.tomato, C.spruce, 0, 9, 34, 0.98); p.soft(0, -h / 2 + 46, w - 80, 26, 12, 22, C.plumDeep, 0.38);
    const n = bag.length, sel = Math.max(0, Math.min(n - 1, m.bagIndex | 0)), step = 126, vis = (w - 190) / step, max = Math.max(0, n - vis); this.scroll = approach(this.scroll, Math.min(max, Math.max(0, sel - vis / 2 + 0.5)), 12, dt);
    if (!n) p.text(L('Empty. Go and find something silly.'), 0, 0, 30, INK, 0.5);
    const x0 = n <= vis ? (-(n - 1) * step) / 2 : -((vis - 1) * step) / 2 - this.scroll * step;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
      if ((i === sel) !== (pass === 1)) continue; const x = x0 + i * step, a = clamp01((w / 2 - 78 - Math.abs(x)) / 40); if (a <= 0) continue;
      const it = bag[i], e = this.cells[i] ?? (this.cells[i] = new Cell()); if (e.c !== it.count) { if (e.c >= 0) e.bump.kick(5); e.c = it.count; e.n.set(String(it.count)); }
      const b = f.item(p, BID[i] ?? `bag${i}`, x, 0, step - 6, 130, dt, false, false), z = e.z.step(dt, i === sel ? 1 : b.hot.x * 0.3), none = it.count <= 0; if (b.clicked) { ACT.index = i; c.act(ACT); }
      const s = (1 + z * 0.32) * (1 - b.press.x * 0.07), bk = e.bump.step(dt, 1); p.push(x, -z * 16, z * 0.05 * Math.sin(c.t * 3), s, s, a);
      p.patch(0, 0, 108, 108, ITEM, i, i === sel ? C.marigold : none ? C.plum : C.plumLit, i === sel ? C.cream : none ? C.grey : C.lilac); p.sprite(decorCell(it.id), 0, 0, 98, 1, C.white, 0.45, 1, none ? 1 : 0);
      if (it.count !== 1) { p.push(40, 38, 0, bk, bk); p.patch(0, 0, 42, 42, COUNT, i, none ? C.grey : C.tomato, C.cream); p.text(e.n, 0, 0, 25, BODY, 0.5); p.pop(); } p.pop();
    }
    if (n) this.info(c, bag[sel].id, -h / 2 - 54, w);
    p.pop();
  }
  private info(c: Ctx, id: string, y: number, w: number) {
    const { p, dt, m } = c, d = decorById(id); if (!d) return; if (id !== this.id) { this.id = id; this.name.set(d.name); this.blurb.set(d.blurb); this.pts.set(`+${d.points}`); this.swap.set(0.8); this.swap.v = 5; }
    const k = this.swap.step(dt, 1), nw = this.name.width * 42, bw = this.blurb.width * 27, tw = Math.max(nw + this.pts.width * 32 + 26, bw) + 72; let ew = 0; for (const e of EFFECT) if (e.f(d)) ew += L(e.l).width * 23 + 78;
    const tot = tw + (ew ? ew + 8 : 0); p.push(-tot / 2 + tw / 2, y, 0, k, 2 - k); p.patch(0, 0, tw, 112, PATCH, 43, C.plum, C.marigold); p.text(this.name, -tw / 2 + 34, -20, 42, NUM); p.text(this.pts, -tw / 2 + 34 + nw + 20, -17, 32, NUM, 0, 1, C.marigold); p.text(this.blurb, -tw / 2 + 34, 26, 27, BODY); p.pop();
    let x = -tot / 2 + tw + 14; for (const e of EFFECT) if (e.f(d)) { const q = L(e.l).width * 23 + 66; p.push(x + q / 2, y + 10, 0, k, k); p.tape(0, 0, q, 46, LABEL, 3); p.sprite(e.i, -q / 2 + 27, 0, 50); p.text(L(e.l), -q / 2 + 54, 1, 23, INK); p.pop(); x += q + 12; }
    if (m.device !== 'touch') { glyph(p, 'prev', m.device, -w / 2 + 22, 2, 58); glyph(p, 'next', m.device, w / 2 - 22, 2, 58); }
  }
}
const ITEM = { ...PATCH, r: 26, edgeW: 7, shadow: 0.5 }, COUNT = { ...BADGE, edgeW: 4.5, shadow: 0.3 }, BID = Array.from({ length: 24 }, (_, i) => `bag${i}`), ACT = { type: 'bagSelect' as const, index: 0 };
