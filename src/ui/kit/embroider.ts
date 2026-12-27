/** Offscreen-canvas embroidery: polygons filled with individual threads, finished with a satin border. */
import { rng } from './noise';
export type Pt = [number, number];
type G = OffscreenCanvasRenderingContext2D;
const r = rng(1234);

export const circ = (x: number, y: number, a: number, b = a, n = 48, rot = 0): Pt[] => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * Math.PI * 2, c = Math.cos(t) * a, s = Math.sin(t) * b; return [x + c * Math.cos(rot) - s * Math.sin(rot), y + c * Math.sin(rot) + s * Math.cos(rot)];
});
/** closed Catmull-Rom through the points */
export const blob = (p: Pt[], k = 8): Pt[] => {
  const o: Pt[] = [], n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
    for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t; o.push([0, 1].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t2 + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t3)) as Pt); }
  }
  return o;
};
/** polygon with rounded corners */
export const poly = (p: Pt[], rad = 0): Pt[] => {
  if (!rad) return p; const o: Pt[] = [], n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const ra = Math.min(rad, la / 2), rc = Math.min(rad, lc / 2), s: Pt = [b[0] + ((a[0] - b[0]) / la) * ra, b[1] + ((a[1] - b[1]) / la) * ra], e: Pt = [b[0] + ((c[0] - b[0]) / lc) * rc, b[1] + ((c[1] - b[1]) / lc) * rc];
    for (let j = 0; j <= 6; j++) { const t = j / 6, u = 1 - t; o.push([u * u * s[0] + 2 * u * t * b[0] + t * t * e[0], u * u * s[1] + 2 * u * t * b[1] + t * t * e[1]]); }
  }
  return o;
};
export const rect = (x: number, y: number, w: number, h: number, rad = 0) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], rad);
export const star = (x: number, y: number, R: number, k = 0.5, n = 5, rad = 0, rot = 0): Pt[] => poly(Array.from({ length: n * 2 }, (_, i) => {
  const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2 + rot, q = i % 2 ? R * k : R; return [x + Math.cos(a) * q, y + Math.sin(a) * q] as Pt;
}), rad);

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const tint = (c: number[], k: number, a = 1) => { const f = (v: number) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)); return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${a})`; };
const trace = (g: G, p: Pt[], close = true) => { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); if (close) g.closePath(); };

export interface Sew { angle?: number; pitch?: number; border?: number; edge?: string; lift?: number; to?: string }
/** Fill. Context units are 0..100 per cell. `to` blends the colour down the shape. */
export function sew(g: G, p: Pt[], col: string, o: Sew = {}) {
  const { angle = 0.6, pitch = 1.9, border = 0, edge = col, lift = 2.2 } = o;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2 + 2, c0 = rgb(col), c1 = o.to ? rgb(o.to) : c0;
  g.save();
  if (lift > 0) { g.save(); const s = g.getTransform().a; g.shadowColor = 'rgba(20,8,48,.55)'; g.shadowBlur = lift * s; g.shadowOffsetY = lift * 0.7 * s; g.fillStyle = tint(c0, -0.35); trace(g, p); g.fill(); g.restore(); }
  trace(g, p); g.save(); g.clip(); g.fillStyle = tint(c0, -0.4); g.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
  g.translate(cx, cy); g.rotate(angle); g.lineCap = 'butt';
  for (let v = -R; v < R; v += pitch) {
    const j = (r() - 0.5) * 0.16, yy = cy + v * Math.cos(angle), t = Math.min(1, Math.max(0, (yy - y0) / (y1 - y0))), c = o.to ? c0.map((q, i) => q + (c1[i] - q) * t) : c0;
    g.strokeStyle = tint(c, j); g.lineWidth = pitch * 0.96; g.beginPath(); g.moveTo(-R, v); g.lineTo(R, v + (r() - 0.5) * 0.5); g.stroke();
    g.strokeStyle = tint(c, 0.5, 0.42); g.lineWidth = pitch * 0.24; g.beginPath(); g.moveTo(-R, v - pitch * 0.2); g.lineTo(R, v - pitch * 0.2); g.stroke();
    g.strokeStyle = tint(c, -0.6, 0.42); g.lineWidth = pitch * 0.2; g.beginPath(); g.moveTo(-R, v + pitch * 0.46); g.lineTo(R, v + pitch * 0.46); g.stroke();
    // long fills are broken where the needle went down
    g.fillStyle = tint(c, -0.55, 0.5); for (let u = -R + r() * 14; u < R; u += 14) g.fillRect(u, v - pitch * 0.45, 0.45, pitch * 0.9);
  }
  g.restore(); g.save(); trace(g, p); g.clip(); trace(g, p);
  for (const [w, a] of [[7, 0.09], [4.2, 0.12], [2, 0.18]]) { g.lineWidth = w; g.strokeStyle = `rgba(24,8,52,${a})`; g.stroke(); }
  g.restore();
  if (border > 0) hem(g, p, edge, border);
  g.restore();
}
/** satin border: short threads across the outline */
export function hem(g: G, p: Pt[], col: string, w: number, closed = true, pitch = 1.35) {
  const c = rgb(col), n = p.length, segs = closed ? n : n - 1; let acc = 0; g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  trace(g, p, closed); g.strokeStyle = tint(c, -0.5); g.lineWidth = w; g.stroke(); g.lineCap = 'butt';
  for (let i = 0; i < segs; i++) {
    const a = p[i], b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, nx = -ty, ny = tx;
    for (; acc < l; acc += pitch) {
      const x = a[0] + tx * acc, y = a[1] + ty * acc, h = w / 2, s = 0.35, j = (r() - 0.5) * 0.24; const lit = ny * -0.12 + 0.02;
      g.strokeStyle = tint(c, Math.max(-0.6, Math.min(0.5, j + lit))); g.lineWidth = pitch * 0.92; g.beginPath(); g.moveTo(x - nx * h - tx * s, y - ny * h - ty * s); g.lineTo(x + nx * h + tx * s, y + ny * h + ty * s); g.stroke();
      g.strokeStyle = tint(c, 0.65, 0.5); g.lineWidth = pitch * 0.28; g.beginPath(); g.moveTo(x - nx * h * 0.55, y - ny * h * 0.55); g.lineTo(x + nx * h * 0.45, y + ny * h * 0.45); g.stroke();
    }
    acc -= l;
  }
  g.restore();
}
export const line = (g: G, pts: Pt[], col: string, w: number) => hem(g, pts, col, w, false);
/** a French knot */
export const knot = (g: G, x: number, y: number, s: number, col: string) => { sew(g, circ(x, y, s, s, 20), col, { angle: 0.4 + x, pitch: s * 0.45, lift: 1 }); };
