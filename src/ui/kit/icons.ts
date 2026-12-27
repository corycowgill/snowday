/** The embroidered icon sheet: 8x8 cells of 256 px. Rows 5-6 hold three 2x2 day illustrations. */
import { canvas2d } from '../../core/canvas';
import * as THREE from 'three';
import { blob, circ, hem, knot, line, poly, rect, sew, star, type Pt } from './embroider';
export const enum I {
  Sun, Star, Flake, Drop, Mitten, Snowball, Warn, Hat, Mouse, MouseL, MouseR, MouseMove, StickL, StickR, DUp, DDown, View, Menu, Shade, Insulate, Weight, SunSoak, Arrow, Camera,
  Snowman, Cloud, Check, Break, Crate, Thermo, Clock, StarOff, Round, Ruler, Stack, Bag, Zip, Heart,
}
type G = OffscreenCanvasRenderingContext2D;
const T = '#f2442e', M = '#ffb000', S = '#0f5c55', W = '#fff3e2', L = '#b7b4e6', B = '#6b3f2e', K = '#2b1b4a', N = '#4fc79a';
const at = (p: Pt[], x: number, y: number, s = 1): Pt[] => p.map(([a, b]) => [a * s + x, b * s + y]);
const seg = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y1]];

/** moulded enamel shape for device glyphs */
function mould(g: G, p: Pt[], col: string, edge = K, w = 5) {
  g.save(); g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = edge; g.lineWidth = w; g.stroke(); g.fillStyle = col; g.fill();
  g.clip(); const gr = g.createLinearGradient(0, 10, 0, 92); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(0.35, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(43,27,74,.32)'); g.fillStyle = gr; g.fillRect(0, 0, 100, 100); g.restore();
}
const flat = (g: G, p: Pt[], col: string) => { g.fillStyle = col; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fill(); };
const mouseBody = rect(26, 10, 48, 80, 24);
const mouse = (l: boolean, r: boolean, mv: boolean) => (g: G) => {
  mould(g, mouseBody, W); g.save(); g.beginPath(); mouseBody.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.clip();
  if (l) mould(g, rect(24, 8, 25, 36), T, K, 0.1); if (r) mould(g, rect(51, 8, 25, 36), T, K, 0.1);
  g.fillStyle = K; g.fillRect(24, 43, 52, 3.4); g.fillRect(48.4, 8, 3.2, 36); g.restore(); mould(g, rect(45.5, 20, 9, 16, 4.5), l || r ? W : L, K, 3);
  if (mv) for (const [x, d] of [[13, -1], [87, 1]]) flat(g, [[x + 6 * d, 50], [x - 4 * d, 40], [x - 4 * d, 60]], K);
};
const stick = (ch: string) => (g: G) => {
  mould(g, circ(50, 50, 38), L); mould(g, circ(50, 50, 25), W, K, 4); g.fillStyle = K; g.font = '900 30px sans-serif'; g.textAlign = 'center';
  // drawn as strokes so no system font sneaks in
  g.lineWidth = 6.5; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = K; g.beginPath(); if (ch === 'L') { g.moveTo(44, 39); g.lineTo(44, 60); g.lineTo(57, 60); } else { g.moveTo(43, 61); g.lineTo(43, 39); g.lineTo(50, 39); g.arc(50, 45.5, 6.5, -Math.PI / 2, Math.PI / 2); g.lineTo(44, 52); g.moveTo(50, 52); g.lineTo(57, 61); } g.stroke();
};
const dpad = (up: boolean) => (g: G) => {
  mould(g, poly([[36, 12], [64, 12], [64, 36], [88, 36], [88, 64], [64, 64], [64, 88], [36, 88], [36, 64], [12, 64], [12, 36], [36, 36]], 5), W);
  const y = up ? 0 : 1; mould(g, up ? rect(38, 14, 24, 23, 4) : rect(38, 63, 24, 23, 4), T, K, 0.1); flat(g, y ? [[43, 71], [57, 71], [50, 80]] : [[43, 30], [57, 30], [50, 21]], W);
};
const flake = (g: G, x: number, y: number, R: number, col: string, w: number) => { for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.26, c = Math.cos(a), s = Math.sin(a); line(g, seg(x, y, x + c * R, y + s * R), col, w); for (const k of [0.52, 0.76]) for (const d of [-1, 1]) { const b = a + d * 0.95, q = R * (k < 0.6 ? 0.34 : 0.22); line(g, seg(x + c * R * k, y + s * R * k, x + c * R * k + Math.cos(b) * q, y + s * R * k + Math.sin(b) * q), col, w * 0.8); } } };
const sun = (g: G, x: number, y: number, R: number) => { for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, q = i % 2 ? 0.92 : 1.12, w = 0.2; sew(g, [[x + Math.cos(a - w) * R * 0.66, y + Math.sin(a - w) * R * 0.66], [x + Math.cos(a) * R * q, y + Math.sin(a) * R * q], [x + Math.cos(a + w) * R * 0.66, y + Math.sin(a + w) * R * 0.66]], i % 2 ? '#ff8a1f' : M, { angle: a, pitch: 1.7, lift: 1.4 }); } sew(g, circ(x, y, R * 0.62), M, { angle: -0.5, border: R * 0.1, edge: '#ff7d1a', to: '#ffcf3d' }); };
const mitten = (x: number, y: number, s: number): Pt[] => at(blob([[-20, 22], [-22, -4], [-14, -30], [4, -36], [18, -26], [21, -4], [30, -12], [38, -6], [34, 8], [20, 20], [18, 24]], 7), x, y, s);
const man = (g: G, x: number, y: number, s: number, smile = true) => {
  sew(g, circ(x, y + 27 * s, 23 * s, 20 * s), W, { angle: 0.3, to: '#d9d3f2' }); sew(g, circ(x, y + 1 * s, 16 * s, 15 * s), W, { angle: 0.5, to: '#e2dcf5' });
  line(g, seg(x - 14 * s, y, x - 33 * s, y - 12 * s), B, 2.6 * s); line(g, seg(x + 14 * s, y, x + 33 * s, y - 14 * s), B, 2.6 * s);
  sew(g, circ(x, y - 20 * s, 12 * s), W, { angle: 0.2, to: '#e2dcf5' }); sew(g, rect(x - 13 * s, y - 11 * s, 26 * s, 6 * s, 2.5 * s), T, { angle: 0.1 }); sew(g, rect(x + 4 * s, y - 8 * s, 6 * s, 15 * s, 1.5 * s), T, { angle: 1.5 });
  for (const d of [-1, 1]) knot(g, x + d * 4.6 * s, y - 23 * s, 1.5 * s, K); sew(g, [[x - 1 * s, y - 21 * s], [x + 13 * s, y - 17.5 * s], [x - 1 * s, y - 17 * s]], '#ff8a1f', { angle: 0.1, pitch: 1.2, lift: 0.8 });
  for (const k of [-1, 7]) knot(g, x - 1 * s, y + k * s, 1.7 * s, K); if (smile) for (let i = -2; i <= 2; i++) knot(g, x + i * 2.7 * s, y - (13.4 + Math.abs(i) * 0.8) * s, 0.9 * s, K);
};
const hat = (g: G, x: number, y: number, s: number) => { sew(g, rect(x - 15 * s, y - 30 * s, 30 * s, 32 * s, 3), K, { angle: 1.5, to: '#46307a' }); sew(g, rect(x - 15 * s, y - 7 * s, 30 * s, 7 * s), T, { angle: 0.1 }); sew(g, rect(x - 26 * s, y, 52 * s, 7 * s, 3), K, { angle: 0.05, to: '#46307a' }); };
const cloud = (x: number, y: number, s: number): Pt[] => at(blob([[-32, 16], [-36, 2], [-24, -8], [-14, -22], [6, -24], [18, -12], [32, -8], [36, 8], [28, 17], [0, 18]], 7), x, y, s);
const pine = (g: G, x: number, y: number, s: number, col = S) => { sew(g, rect(x - 2.5 * s, y - 3 * s, 5 * s, 9 * s), B, { angle: 1.5, lift: 1 }); for (const [w, yy, h] of [[16, 0, 17], [13, -11, 15], [9, -21, 14]]) { sew(g, poly([[x - w * s, y + yy * s], [x, y + (yy - h) * s], [x + w * s, y + yy * s]], 2), col, { angle: 1.2, pitch: 1.6, lift: 1.4 }); sew(g, poly([[x - w * 0.55 * s, y + (yy - h * 0.45) * s], [x, y + (yy - h) * s], [x + w * 0.5 * s, y + (yy - h * 0.5) * s], [x + 1 * s, y + (yy - h * 0.38) * s]], 1), W, { angle: 0.3, pitch: 1.4, lift: 0.8 }); } };
const drop = (x: number, y: number, s: number): Pt[] => at(blob([[0, -34], [12, -10], [21, 10], [14, 29], [0, 34], [-14, 29], [-21, 10], [-12, -10]], 7), x, y, s);

const DRAW: Partial<Record<I, (g: G) => void>> = {
  [I.Sun]: (g) => sun(g, 50, 50, 38), [I.Star]: (g) => sew(g, star(50, 53, 43, 0.53, 5, 9), M, { angle: 0.5, to: '#ff9a10', border: 6.5, edge: '#ffd257' }),
  [I.StarOff]: (g) => { sew(g, star(50, 53, 41, 0.53, 5, 9), '#2a1b4d', { angle: 0.5, lift: 0 }); hem(g, star(50, 53, 41, 0.53, 5, 9), '#6d5a9c', 3.2, true, 3.2); },
  [I.Flake]: (g) => { flake(g, 50, 50, 40, '#dfe9ff', 5.5); }, [I.Drop]: (g) => { sew(g, drop(50, 50, 1.08), '#3f8fe0', { angle: 0.9, to: '#7fd0ff', border: 4.5, edge: '#bfe6ff' }); line(g, blob([[40, 58], [42, 68], [50, 74]], 5).slice(0, 10), W, 3.4); },
  [I.Mitten]: (g) => { sew(g, mitten(46, 44, 0.98), T, { angle: 1.2, to: '#d62f22', border: 3.6, edge: '#ff7a5c' }); sew(g, rect(23, 64, 44, 19, 6), W, { angle: 1.57, pitch: 3 }); },
  [I.Snowball]: (g) => { sew(g, circ(50, 50, 37), W, { angle: 0.5, to: '#c3bdec', border: 4.5, edge: '#e9e4fb' }); for (const [x, y] of [[36, 40], [58, 34], [64, 58], [44, 64]]) line(g, blob([[x - 5, y], [x, y - 3], [x + 5, y]], 4).slice(0, 8), L, 2.6); },
  [I.Warn]: (g) => { sew(g, poly([[50, 9], [93, 84], [7, 84]], 14), M, { angle: 0.4, border: 6, edge: '#ffd257' }); line(g, seg(50, 34, 50, 57), K, 9); knot(g, 50, 71, 5.4, K); },
  [I.Hat]: (g) => { g.save(); g.translate(50, 60); g.rotate(-0.12); hat(g, 0, 8, 1.35); g.restore(); },
  [I.Mouse]: mouse(false, false, false), [I.MouseL]: mouse(true, false, false), [I.MouseR]: mouse(false, true, false), [I.MouseMove]: mouse(false, false, true), [I.StickL]: stick('L'), [I.StickR]: stick('R'), [I.DUp]: dpad(true), [I.DDown]: dpad(false),
  [I.View]: (g) => { mould(g, circ(50, 50, 38), W); for (const [x, y] of [[31, 32], [42, 44]]) { mould(g, rect(x, y, 27, 21, 3), W, K, 6); } }, [I.Menu]: (g) => { mould(g, circ(50, 50, 38), W); for (const y of [34, 47, 60]) flat(g, rect(31, y, 38, 6.4, 3), K); },
  [I.Shade]: (g) => { sun(g, 66, 32, 24); sew(g, cloud(45, 62, 1.05), '#7d86c9', { angle: 0.2, to: '#5d63a8', border: 4, edge: '#a5abdf' }); },
  [I.Insulate]: (g) => { sew(g, blob([[16, 34], [50, 24], [84, 34], [84, 50], [50, 60], [16, 50]], 8), T, { angle: 1.4, border: 4, edge: '#ff8b70' }); sew(g, poly([[56, 46], [78, 42], [82, 84], [60, 86]], 4), T, { angle: 0.1, border: 4, edge: '#ff8b70' }); for (const y of [60, 72]) line(g, seg(58, y, 81, y - 2), W, 5); },
  [I.Weight]: (g) => { hem(g, circ(50, 27, 12), '#8d86b8', 7); sew(g, poly([[28, 36], [72, 36], [88, 86], [12, 86]], 9), '#5b4a94', { angle: 0.2, to: '#46307a', border: 5, edge: '#8f80c8' }); line(g, seg(38, 62, 62, 62), W, 6); },
  [I.SunSoak]: (g) => { sun(g, 38, 36, 30); sew(g, circ(66, 70, 21), K, { angle: 0.4, border: 5, edge: '#ff7d1a' }); },
  [I.Arrow]: (g) => sew(g, poly([[16, 38], [50, 38], [50, 16], [88, 50], [50, 84], [50, 62], [16, 62]], 6), M, { angle: 0, border: 5, edge: '#ffd257' }),
  [I.Camera]: (g) => { sew(g, rect(33, 20, 30, 18, 5), K, { angle: 1.5 }); sew(g, rect(10, 30, 80, 52, 10), T, { angle: 0.1, border: 5, edge: '#ff8b70' }); sew(g, circ(50, 56, 19), W, { angle: 0.5 }); sew(g, circ(50, 56, 12.5), '#3f8fe0', { angle: 0.9, to: K }); knot(g, 45, 50, 3, W); knot(g, 79, 41, 3.6, M); },
  [I.Snowman]: (g) => { g.save(); g.translate(50, 55); g.scale(0.98, 0.98); man(g, 0, 0, 0.98); hat(g, 0, -29, 0.55); g.restore(); }, [I.Cloud]: (g) => sew(g, cloud(50, 52, 1.2), W, { angle: 0.3, to: '#cfcaf0', border: 4, edge: W }),
  [I.Check]: (g) => { hem(g, [[18, 54], [40, 76], [84, 24]], N, 15, false); }, [I.Break]: (g) => { sew(g, circ(50, 52, 36), W, { angle: 0.5, to: '#c3bdec' }); hem(g, [[50, 14], [42, 34], [58, 46], [44, 62], [54, 88]], K, 5.5, false); hem(g, [[58, 46], [76, 52]], K, 4.5, false); hem(g, [[44, 62], [26, 60]], K, 4.5, false); },
  [I.Crate]: (g) => { sew(g, rect(14, 34, 72, 50, 4), '#a8683f', { angle: 0.05, border: 5, edge: '#cf9158' }); line(g, seg(16, 59, 84, 59), '#7b4527', 4); sew(g, rect(9, 24, 82, 15, 4), '#cf9158', { angle: 0.05 }); },
  [I.Thermo]: (g) => { sew(g, rect(40, 8, 20, 62, 10), W, { angle: 1.57, border: 4, edge: L }); sew(g, circ(50, 76, 17), T, { angle: 0.5, border: 4, edge: W }); line(g, seg(50, 34, 50, 70), T, 7.5); }, [I.Clock]: (g) => { sew(g, circ(50, 50, 38), W, { angle: 0.5, border: 7, edge: M }); hem(g, [[50, 27], [50, 51], [66, 60]], K, 6.5, false); },
  [I.Round]: (g) => { hem(g, circ(50, 50, 31), W, 8); hem(g, blob([[50, 19], [81, 50], [50, 81], [19, 50]], 10).slice(2, 14), M, 9, false); }, [I.Ruler]: (g) => { sew(g, rect(8, 34, 84, 32, 4), M, { angle: 0, border: 4, edge: '#ffd257' }); for (let i = 0; i < 6; i++) line(g, seg(19 + i * 12.4, 36, 19 + i * 12.4, i % 2 ? 46 : 53), K, 3.6); },
  [I.Stack]: (g) => { for (const [y, q] of [[72, 21], [44, 16], [22, 11]]) sew(g, circ(50, y, q * 1.08, q), W, { angle: 0.4, to: '#cfcaf0', border: 3, edge: L }); }, [I.Bag]: (g) => { hem(g, blob([[34, 34], [36, 12], [64, 12], [66, 34]], 8).slice(0, 25), M, 5, false); sew(g, blob([[18, 34], [82, 34], [88, 70], [76, 88], [24, 88], [12, 70]], 8), T, { angle: 0.1, border: 5, edge: '#ff8b70' }); sew(g, rect(14, 32, 72, 14, 6), W, { angle: 1.5, pitch: 3 }); },
  [I.Heart]: (g) => sew(g, blob([[50, 88], [16, 54], [14, 28], [32, 14], [50, 28], [68, 14], [86, 28], [84, 54]], 8), T, { angle: 0.5, border: 5, edge: '#ff8b70' }),
};
/** 200x200 illustrated scenes, clipped by the patch they sit in */
const SCENES: ((g: G) => void)[] = [
  (g) => { sew(g, rect(0, 0, 200, 200), '#6fb0ee', { angle: 0, lift: 0, to: '#cfe6fb' }); sun(g, 154, 46, 27); sew(g, cloud(52, 44, 0.82), W, { angle: 0.1 }); sew(g, blob([[-20, 122], [40, 104], [100, 118], [160, 100], [220, 116], [220, 220], [-20, 220]], 9), '#d8d3f3', { angle: 0.15 }); pine(g, 30, 128, 1.25); pine(g, 176, 124, 1.05, '#1f7a6c'); sew(g, blob([[-20, 150], [60, 138], [130, 150], [220, 136], [220, 220], [-20, 220]], 9), W, { angle: -0.12, to: '#e6e0f7' }); man(g, 104, 116, 1.5); hat(g, 104, 71, 0.9); sew(g, circ(42, 168, 15), W, { angle: 0.5, to: '#d9d3f2' }); },
  (g) => { sew(g, rect(0, 0, 200, 200), '#7a6fc4', { angle: 0, lift: 0, to: '#f4b9c4' }); sew(g, poly([[-10, 130], [38, 58], [66, 92], [104, 40], [146, 98], [168, 74], [214, 130]], 5), '#9a92d8', { angle: 0.9, to: '#c4b4e6' }); sew(g, poly([[86, 65], [104, 40], [124, 67], [112, 62], [104, 72], [97, 62]], 2), W, { angle: 0.3 }); sew(g, poly([[26, 76], [38, 58], [52, 75], [40, 71]], 2), W, { angle: 0.3 }); pine(g, 40, 142, 1.55); pine(g, 72, 150, 1.05, '#1f7a6c'); pine(g, 168, 146, 1.7); sew(g, blob([[-20, 148], [50, 136], [120, 152], [220, 134], [220, 220], [-20, 220]], 9), W, { angle: 0.1, to: '#d6d2f4' }); for (const [x, y, q] of [[28, 30, 12], [150, 26, 15], [96, 22, 9], [128, 104, 11], [70, 60, 8], [184, 70, 9], [104, 126, 8], [16, 92, 8]]) flake(g, x, y, q, W, q * 0.17); for (const [x, y] of [[60, 178], [100, 170], [146, 182]]) line(g, blob([[x - 14, y], [x, y - 5], [x + 14, y]], 5).slice(0, 10), L, 3); },
  (g) => { sew(g, rect(0, 0, 200, 200), '#ff9d3c', { angle: 0, lift: 0, to: '#ffe0a3' }); sun(g, 100, 74, 52); sew(g, blob([[-20, 140], [50, 124], [120, 142], [220, 122], [220, 220], [-20, 220]], 9), W, { angle: 0.12, to: '#bcd8f7' }); sew(g, blob([[18, 172], [58, 160], [104, 166], [146, 160], [182, 174], [140, 188], [60, 188]], 9), '#5aa5ea', { angle: 0, to: '#9bd6ff', border: 3, edge: W }); sew(g, blob([[70, 172], [66, 140], [84, 126], [112, 128], [128, 146], [130, 172], [100, 178]], 9), W, { angle: 0.4, to: '#cfe0fa' }); sew(g, blob([[84, 128], [82, 108], [98, 98], [114, 108], [112, 130]], 8), W, { angle: 0.3, to: '#dfe6fb' }); knot(g, 93, 110, 2.6, K); knot(g, 104, 112, 2.6, K); sew(g, [[98, 116], [118, 124], [98, 122]], '#ff7d1a', { angle: 0.2, pitch: 1.2 }); g.save(); g.translate(103, 100); g.rotate(0.3); hat(g, 0, 0, 0.72); g.restore(); for (let i = 0; i < 9; i++) { const x = 12 + i * 22, h = [30, 18, 38, 22, 14, 26, 40, 20, 32][i]; sew(g, blob([[x - 9, -8], [x + 9, -8], [x + 4, h * 0.6], [x, h], [x - 4, h * 0.6]], 6), '#d9efff', { angle: 1.5, to: '#7cc0f5' }); } sew(g, rect(-4, -10, 208, 18, 4), W, { angle: 0.05 }); for (const [x, y] of [[56, 58], [144, 62], [34, 66]]) sew(g, drop(x, y, 0.2), '#3f8fe0', { angle: 1, pitch: 1.2 }); },
];
export const SCENE_CELL = [40, 42, 44];

/** Baked a few icons per call so nothing stalls. Returns true when finished. */
export class IconSheet {
  private c2 = canvas2d(2048, 2048); readonly cv = this.c2.cv; readonly tex: THREE.CanvasTexture; private g: G; private jobs: (() => void)[] = [];
  constructor() {
    this.g = this.c2.g; this.tex = new THREE.CanvasTexture(this.cv as unknown as HTMLCanvasElement); this.tex.premultiplyAlpha = true; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.anisotropy = 4;
    const cell = (i: number, n: number, f: (g: G) => void) => this.jobs.push(() => { const g = this.g; g.save(); g.beginPath(); g.rect((i % 8) * 256, Math.floor(i / 8) * 256, 256 * n, 256 * n); g.clip(); g.translate((i % 8) * 256, Math.floor(i / 8) * 256); g.scale(2.56, 2.56); f(g); g.restore(); });
    for (const k in DRAW) { const f = DRAW[k as unknown as I]!; cell(+k, 1, (g) => { g.translate(4, 4); g.scale(0.92, 0.92); f(g); }); } SCENES.forEach((f, i) => cell(SCENE_CELL[i], 2, f));
  }
  get done() { return this.jobs.length === 0; }
  bake(ms: number) { if (this.done) return true; const t = performance.now(); while (this.jobs.length && performance.now() - t < ms) this.jobs.shift()!(); if (this.done) this.tex.needsUpdate = true; return this.done; }
}
