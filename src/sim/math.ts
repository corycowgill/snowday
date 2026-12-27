import type { Q4, V3 } from '../core/contracts';
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const set = (o: V3, x: number, y: number, z: number) => { o.x = x; o.y = y; o.z = z; return o; };
export const copy = (o: V3, a: V3) => set(o, a.x, a.y, a.z);
export const qcopy = (o: Q4, a: Q4) => { o.x = a.x; o.y = a.y; o.z = a.z; o.w = a.w; return o; };
export const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const norm = (a: V3) => { const l = len(a); if (l < 1e-9 || !Number.isFinite(l)) return set(a, 0, 1, 0); return set(a, a.x / l, a.y / l, a.z / l); };
export const cross = (a: V3, b: V3): V3 => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const finite = (...n: number[]) => n.every(Number.isFinite);
/** out = q * v. Safe when out === v. */
export function rot(q: Q4, v: V3, out: V3 = v3()): V3 {
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return set(out, v.x + q.w * tx + q.y * tz - q.z * ty, v.y + q.w * ty + q.z * tx - q.x * tz, v.z + q.w * tz + q.x * ty - q.y * tx);
}
/** out = q^-1 * v */
export function unrot(q: Q4, v: V3, out: V3 = v3()): V3 {
  const x = -q.x, y = -q.y, z = -q.z;
  const tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x);
  return set(out, v.x + q.w * tx + y * tz - z * ty, v.y + q.w * ty + z * tx - x * tz, v.z + q.w * tz + x * ty - y * tx);
}
export const qmul = (a: Q4, b: Q4, o: Q4 = { x: 0, y: 0, z: 0, w: 1 }): Q4 => {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  const l = 1 / (Math.hypot(x, y, z, w) || 1);
  o.x = x * l; o.y = y * l; o.z = z * l; o.w = w * l; return o;
};
export const qconj = (a: Q4): Q4 => ({ x: -a.x, y: -a.y, z: -a.z, w: a.w });
export const qaxis = (x: number, y: number, z: number, ang: number): Q4 => {
  const l = Math.hypot(x, y, z); if (l < 1e-9) return { x: 0, y: 0, z: 0, w: 1 };
  const s = Math.sin(ang / 2) / l; return { x: x * s, y: y * s, z: z * s, w: Math.cos(ang / 2) };
};
/** Rotation that tips +Y toward the horizontal lean vector (direction * radians). */
export const qlean = (lx: number, lz: number): Q4 => qaxis(lz, 0, -lx, Math.hypot(lx, lz));
/** Quaternion from an orthonormal basis (columns). */
export function qbasis(X: V3, Y: V3, Z: V3): Q4 {
  const t = X.x + Y.y + Z.z; let q: Q4;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = { w: s / 4, x: (Y.z - Z.y) / s, y: (Z.x - X.z) / s, z: (X.y - Y.x) / s }; }
  else if (X.x > Y.y && X.x > Z.z) { const s = Math.sqrt(1 + X.x - Y.y - Z.z) * 2; q = { w: (Y.z - Z.y) / s, x: s / 4, y: (Y.x + X.y) / s, z: (Z.x + X.z) / s }; }
  else if (Y.y > Z.z) { const s = Math.sqrt(1 + Y.y - X.x - Z.z) * 2; q = { w: (Z.x - X.z) / s, x: (Y.x + X.y) / s, y: s / 4, z: (Z.y + Y.z) / s }; }
  else { const s = Math.sqrt(1 + Z.z - X.x - Y.y) * 2; q = { w: (X.y - Y.x) / s, x: (Z.x + X.z) / s, y: (Z.y + Y.z) / s, z: s / 4 }; }
  return q;
}
/** Basis with +Y = up, +Z as close to `fwd` as possible, then rolled about Y. */
export function qalign(up: V3, fwd: V3, roll = 0): Q4 {
  const Y = norm({ ...up }), d = dot(Y, fwd); let Z = v3(fwd.x - Y.x * d, fwd.y - Y.y * d, fwd.z - Y.z * d);
  if (len(Z) < 1e-4) Z = Math.abs(Y.y) < 0.9 ? v3(-Y.x * Y.y, 1 - Y.y * Y.y, -Y.z * Y.y) : v3(-Y.z * Y.x, -Y.z * Y.y, 1 - Y.z * Y.z);
  norm(Z);
  const q = qbasis(cross(Y, Z), Y, Z);
  return roll ? qmul(q, qaxis(0, 1, 0, roll)) : q;
}
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** 2D value noise in 0..1 */
export function noise2(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const h = (a: number, b: number) => { let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1442695041); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v;
}
