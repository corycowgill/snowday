import type { Ctx } from '../ctx';
import { BODY, BTN, BTN_HOT, NUM, INK, TAPE } from '../ctx';
import type { Item } from '../kit/focus';
import { Label } from '../kit/text';
import { C, lerp, type RGB } from '../kit/theme';
import { Spring } from '../kit/spring';

const labels = new Map<string, Label>();
/** Shared label cache for fixed copy. */
export const L = (s: string, font: 'num' | 'body' | 'bold' = 'body', wrap = 0): Label => { const k = font + wrap + s; let l = labels.get(k); if (!l) { l = new Label(font, s, wrap); labels.set(k, l); } return l; };
const sums = new Map<number, string>();
/** 1234 -> "1,234", remembered so menus can ask every frame. */
export const commas = (v: number): string => { let s = sums.get(v); if (s === undefined) { if (sums.size > 400) sums.clear(); s = v.toLocaleString('en-US'); sums.set(v, s); } return s; };
const swings = new Map<string, Spring>();
const swing = (id: string) => { let s = swings.get(id); if (!s) { s = new Spring(0, 60, 2.6); swings.set(id, s); } return s; };

/** Puffer button. When focused it inflates, turns tomato and a zip pull swings from its left end. */
export function button(c: Ctx, id: string, label: string, x: number, y: number, w: number, h = 78, def = false, size = 34, enter = 1): Item {
  const { p, f, dt } = c, it = f.item(p, id, x, y, w, h, dt, def), z = it.hot.x, s = swing(id); if (it.focused && z < 0.25 && it.hot.v > 0) s.kick(dt * 60 * 1.6); s.step(dt, Math.sin(c.t * 1.7) * 0.05);
  const k = 1 + z * 0.045 - it.press.x * 0.06; p.push(x, y, 0, k * enter, (k + z * 0.02) * enter);
  p.puffer(0, 0, w, h, BTN, 50, 1); if (z > 0.02) p.puffer(0, 0, w, h, BTN_HOT, 50, Math.min(1, z * 1.4));
  p.text(L(label, 'num'), 0, 0, size, NUM, 0.5); if (z > 0.05) p.pull(-w / 2 + 20, h * 0.10, 66 * Math.min(1.1, z), C.marigold, s.x + 0.12); p.pop(); return it;
}
export function slider(c: Ctx, id: string, label: string, v: number, x: number, y: number, w: number, set: (v: number) => void, def = false) {
  const { p, f, dt } = c, it = f.item(p, id, x, y, w, 58, dt, def), z = it.hot.x, bw = w * 0.52, bx = x + w / 2 - bw / 2 - 14;
  row(c, it, x, y, w); p.text(L(label), x - w / 2 + 24, y, 27, BODY, 0, 1, z > 0.5 ? C.marigold : C.cream);
  if (it.focused) { f.eatX = it; if (f.navX) { set(Math.min(1, Math.max(0, Math.round((v + f.navX * 0.1) * 10) / 10))); f.onMove(); } }
  if (it.held) { p.toScreen(bx - bw / 2, y, a); p.toScreen(bx + bw / 2, y, b); const n = Math.min(1, Math.max(0, (f.x - a.x) / (b.x - a.x))); if (Math.abs(n - v) > 0.004) set(n); }
  p.bar(bx, y, bw, 22, v, C.marigold, C.plumDeep); p.cap(lerp(bx - bw / 2 + 12, bx + bw / 2 - 12, v), y, 28 + z * 4, 44 + z * 4, 12, C.cream, C.bark, it.press.x, 0);
}
export function choice(c: Ctx, id: string, label: string, opts: readonly string[], i: number, x: number, y: number, w: number, set: (i: number) => void) {
  const { p, f, dt } = c, it = f.item(p, id, x, y, w, 58, dt), z = it.hot.x, bw = w * 0.52, bx = x + w / 2 - bw / 2 - 14, n = opts.length; row(c, it, x, y, w); p.text(L(label), x - w / 2 + 24, y, 27, BODY, 0, 1, z > 0.5 ? C.marigold : C.cream);
  if (it.focused) { f.eatX = it; if (f.navX) { const q = Math.min(n - 1, Math.max(0, i + f.navX)); if (q !== i) { set(q); f.onMove(); } } if (it.clicked) { p.toScreen(bx - bw / 2, y, a); p.toScreen(bx + bw / 2, y, b); const q = f.released && f.x > a.x ? Math.min(n - 1, Math.floor(((f.x - a.x) / (b.x - a.x)) * n)) : (i + 1) % n; set(q); } }
  for (let k = 0; k < n; k++) { const cw = bw / n, on = k === i, cx = bx - bw / 2 + cw * (k + 0.5); p.tape(cx, y, cw - 8, 42, TAPE, k, 1, on ? C.marigold : C.plumDeep, on ? C.cream : (C.plumLit as RGB)); p.text(L(opts[k]), cx, y, 23, on ? INK : BODY, 0.5, 1, on ? C.plum : C.lilac); }
}
const a = { x: 0, y: 0 }, b = { x: 0, y: 0 };
function row(c: Ctx, it: Item, x: number, y: number, w: number) { if (it.hot.x > 0.02) { c.p.soft(x, y, w, 60, 18, 3, C.plumDeep, 0.55 * Math.min(1, it.hot.x)); c.p.stitchLine(x - w / 2 + 14, y + 27, x + w / 2 - 14, y + 27, C.marigold, 3, 11, Math.min(1, it.hot.x)); } }
/** 0..1 staggered entrance for item i */
export const stagger = (t: number, i: number, gap = 0.07, len = 0.45) => { const k = Math.min(1, Math.max(0, (t - i * gap) / len)); const u = k - 1; return 1 + 2.2 * u * u * u + 1.2 * u * u; };
