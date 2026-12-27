import type { Device, Verb } from '../../core/contracts';
import type { Painter, TextStyle } from '../kit/painter';
import { I } from '../kit/icons';
import { Label } from '../kit/text';
import { C, type RGB } from '../kit/theme';
import { INK, BODY } from '../ctx';

type Glyph = { s?: I; k?: string; wide?: number; col?: RGB; light?: boolean; shape?: 'bump' | 'round' };
const KEYS: Record<Verb, Glyph> = {
  move: { k: 'WASD', wide: 96 }, look: { s: I.MouseMove }, primary: { s: I.MouseL }, lift: { k: 'E' }, pat: { s: I.MouseR }, scoop: { k: 'F' }, flatten: { k: 'Q' }, shave: { k: 'C' }, ramp: { k: 'R' }, bag: { k: 'Tab', wide: 74 },
  photo: { k: 'P' }, pause: { k: 'Esc', wide: 74 }, run: { k: 'Shift', wide: 88 }, back: { k: 'Esc', wide: 74 }, next: { k: 'E' }, prev: { k: 'Q' }, rotate: { k: 'R' }, remove: { k: 'X' },
};
const A: RGB = [0.24, 0.72, 0.42], X: RGB = [0.2, 0.5, 0.92], Y: RGB = [0.98, 0.72, 0.1], BB: RGB = [0.93, 0.27, 0.2];
const PAD: Record<Verb, Glyph> = {
  move: { s: I.StickL }, look: { s: I.StickR }, primary: { k: 'A', col: A, light: true, shape: 'round' }, lift: { k: 'X', col: X, light: true, shape: 'round' }, pat: { k: 'RT', wide: 66, shape: 'bump' }, scoop: { k: 'Y', col: Y, shape: 'round' }, flatten: { k: 'LB', wide: 66, shape: 'bump' }, shave: { s: I.DDown }, ramp: { k: 'RB', wide: 66, shape: 'bump' },
  bag: { s: I.DUp }, photo: { s: I.View }, pause: { s: I.Menu }, run: { k: 'LT', wide: 66, shape: 'bump' }, back: { k: 'B', col: BB, light: true, shape: 'round' }, next: { k: 'RB', wide: 66, shape: 'bump' }, prev: { k: 'LB', wide: 66, shape: 'bump' }, rotate: { k: 'RT', wide: 66, shape: 'bump' }, remove: { k: 'X', col: X, light: true, shape: 'round' },
};
const labels = new Map<string, Label>();
const lab = (s: string) => { let l = labels.get(s); if (!l) { l = new Label('bold', s); labels.set(s, l); } return l; };
const dim = (c: RGB): RGB => [c[0] * 0.42, c[1] * 0.42, c[2] * 0.55];
const SK = new Map<RGB, RGB>(); const skirt = (c: RGB) => { let s = SK.get(c); if (!s) { s = dim(c); SK.set(c, s); } return s; };
const CREAM_SKIRT: RGB = [0.62, 0.53, 0.6], LIGHT: TextStyle = { ...BODY, shadow: 0.4 };
const BACKSPACE: Glyph = { k: 'Backspace', wide: 142 }; let building = false;
/** Esc pauses while building, so `back` is Backspace there and Esc everywhere else. Mirrors src/game/input.ts. */
export const setBuilding = (on: boolean) => { building = on; };
const TOUCH: Partial<Record<Verb, Glyph>> = { move: { s: I.StickL }, look: { s: I.MouseMove }, primary: { s: I.Snowball }, lift: { s: I.Arrow }, pat: { s: I.Mitten }, scoop: { s: I.Flake }, bag: { s: I.Bag }, photo: { s: I.Camera } };
const pick = (v: Verb, d: Device): Glyph => (d === 'touch' ? TOUCH[v] ?? { s: I.Round } : d === 'gamepad' ? PAD[v] : v === 'back' && building ? BACKSPACE : KEYS[v]);
/** Any verb can be overridden with a literal key, e.g. Enter for menus. */
export const glyphWidth = (v: Verb, d: Device, size = 50) => { const g = pick(v, d); return (g?.wide ?? (g?.s !== undefined ? 56 : 50)) * (size / 50); };
/** Drawn centred at x,y. prog 0..1 winds a thread round the key. */
export function glyph(p: Painter, v: Verb, d: Device, x: number, y: number, size = 50, press = 0, prog = 0, off = false) { cap(p, pick(v, d), x, y, size, press, prog, off); }
export function keyGlyph(p: Painter, k: string, x: number, y: number, size = 50, wide = 50) { capText.k = k; capText.wide = wide; cap(p, capText, x, y, size, 0, 0); }
const capText: Glyph = { k: '' };
function cap(p: Painter, g: Glyph, x: number, y: number, size: number, press: number, prog: number, off = false) {
  if (!g) return; const z = size / 50; p.push(x, y, 0, z, z);
  if (g.s !== undefined) { if (prog > 0) p.ring(0, 0, 33, 6, prog, C.marigold, C.plumDeep, 0.2); p.sprite(g.s, 0, press * 2, prog > 0 ? 52 : 58, 0, C.white, 0.45, 1, off ? 1 : 0); }
  else {
    const w = g.wide ?? 50, col = g.col ?? C.cream, r = g.shape === 'round' ? 25 : g.shape === 'bump' ? 19 : 13; p.cap(0, 0, w, 50, r, off ? C.grey : col, off ? C.plum : g.col ? skirt(g.col) : CREAM_SKIRT, press, prog);
    const l = lab(g.k!), fs = g.k!.length > 1 ? 23 : 30; p.text(l, 0, -3 + press * 4, fs, g.light ? LIGHT : INK, 0.5);
  }
  p.pop();
}
