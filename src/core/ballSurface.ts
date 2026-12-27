/**
 * Every snowball owns a radial heightmap: r(dir) = ball.radius * surface[texel].
 * Equirect, ball-local. Sim writes it (rolling lumps, flattening, dents, melt); visuals displace with it;
 * decoration placement and colliders read it.
 */
export const SURF_W = 96, SURF_H = 48, SURF_N = SURF_W * SURF_H;
/** dir must be normalised. u wraps, v 0 = +Y pole. */
export function dirToUV(x: number, y: number, z: number): [number, number] {
  return [Math.atan2(z, x) / (2 * Math.PI) + 0.5, Math.acos(Math.min(1, Math.max(-1, y))) / Math.PI];
}
export function texelDir(ix: number, iy: number, out: { x: number; y: number; z: number }) {
  const a = ((ix + 0.5) / SURF_W - 0.5) * 2 * Math.PI, t = ((iy + 0.5) / SURF_H) * Math.PI, s = Math.sin(t);
  out.x = Math.cos(a) * s; out.y = Math.cos(t); out.z = Math.sin(a) * s;
  return out;
}
export function sampleSurface(s: Float32Array, x: number, y: number, z: number): number {
  const [u, v] = dirToUV(x, y, z);
  const fx = u * SURF_W - 0.5, fy = Math.min(SURF_H - 1, Math.max(0, v * SURF_H - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(SURF_H - 1, y0 + 1);
  const a = ((x0 % SURF_W) + SURF_W) % SURF_W, b = (a + 1) % SURF_W;
  return (s[y0 * SURF_W + a] * (1 - tx) + s[y0 * SURF_W + b] * tx) * (1 - ty)
    + (s[y1 * SURF_W + a] * (1 - tx) + s[y1 * SURF_W + b] * tx) * ty;
}
