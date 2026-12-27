import type { V3 } from '../core/contracts';
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrapPi = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
export const hyp = Math.hypot;
export const distXZ = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const set3 = (o: V3, x: number, y: number, z: number) => { o.x = x; o.y = y; o.z = z; return o; };
export const pick = <T>(a: readonly T[], seed = Math.random()): T => a[Math.min(a.length - 1, Math.floor(seed * a.length))];
/** Cheap smooth noise for sway and shake, about -1..1. */
export const wobble = (t: number, s = 0) =>
  0.5 * Math.sin(t * 1.7 + s * 5.1) + 0.3 * Math.sin(t * 3.1 + s * 2.3 + 1) + 0.2 * Math.sin(t * 5.3 + s * 7.7 + 2);
