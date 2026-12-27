import type { HudModel, UIAction } from '../core/contracts';
import type { Focus } from './kit/focus';
import type { FlatStyle, Painter, PatchStyle, PufferStyle, TextStyle } from './kit/painter';
import { Shape } from './kit/painter';
import { C } from './kit/theme';

export interface Ctx {
  p: Painter; f: Focus; m: HudModel; t: number; dt: number;
  /** virtual canvas, at least 1920x1080 */
  W: number; H: number;
  /** safe area: x0..x1 is limited to 21:9 */
  x0: number; x1: number; y0: number; y1: number;
  /** a phone: buttons and type need to be bigger than the layout says */
  small: boolean;
  act(a: UIAction): void;
}
export const SAFE = 44;

const puff = (o: Partial<PufferStyle>): PufferStyle => ({ col: C.plumLit, pipe: C.marigold, stitch: C.cream, r: 38, pitch: 58, quilt: 0, pipeW: 7, puff: 0.9, shadow: 0.55, gloss: 0.5, ...o });
export const PLUM = puff({});
/** three deep baffles: content sits inside them, never across a seam */
export const PLUM_FLAT = puff({ pitch: 88, puff: 0.8, gloss: 0.42 });
export const PLUM_ONE = puff({ pitch: 900, puff: 0.5, gloss: 0.42 });
export const BTN = puff({ r: 36, pitch: 80, puff: 0.7 });
export const BTN_HOT = puff({ r: 36, pitch: 80, puff: 0.8, col: C.tomato, pipe: C.cream, gloss: 0.5 });
export const COAT = puff({ col: C.marigold, pipe: C.tomato, stitch: C.cream, r: 0, pitch: 190, quilt: 1, pipeW: 0, puff: 0.8, shadow: 0, gloss: 0.45 });
const patch = (o: Partial<PatchStyle>): PatchStyle => ({ col: C.plumLit, edge: C.marigold, stitch: C.cream, r: 30, shape: Shape.Round, edgeW: 10, angle: 0.5, shadow: 0.5, sheen: 0.35, ...o });
export const PATCH = patch({});
export const BADGE = patch({ r: 200, edge: C.cream });
const flat = (o: Partial<FlatStyle>): FlatStyle => ({ col: C.plum, edge: C.marigold, stitch: C.cream, r: 14, shape: Shape.Round, inset: 0, shadow: 0.4, ...o });
export const RIBBON = flat({ shape: Shape.Ribbon, col: C.tomato, edge: C.cream });
export const TAPE = flat({ r: 6, col: C.plumLit });
export const LABEL = flat({ r: 5, col: C.cream, edge: C.tomato });
export const FELT = flat({ r: 24, inset: 9, col: C.plum, stitch: C.lilac });
export const INSET = flat({ r: 22, inset: 0, col: C.plum, shadow: 0 });

const text = (o: Partial<TextStyle>): TextStyle => ({ col: C.cream, mode: 0, out: C.plumDeep, outW: 0, shadow: 0.55, ...o });
export const BODY = text({});
export const INK = text({ col: C.plum, shadow: 0 });
export const NUM = text({ mode: 1 });
export const NUM_OUT = text({ mode: 1, outW: 4.5 });
export const BODY_OUT = text({ outW: 3.4, shadow: 0.6 });
export const BIG = text({ mode: 2, outW: 6, shadow: 0.7 });
