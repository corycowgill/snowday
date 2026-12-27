/** Flat-footed circle collisions against the yard, for things the kid steers directly (steadier than contacts). */
import type { V3 } from '../core/contracts';
import { LAYOUT } from '../core/layout';
import { groundHeight, PLAY_HALF } from '../core/terrain';
import { clamp } from './math';

const S = LAYOUT.filter((p) => p.collider).map((p) => ({ p, c: Math.cos(p.rot), s: Math.sin(p.rot), top: groundHeight(p.x, p.z) + (p.collider!.kind === 'box' ? p.collider!.hy * 2 : (p.collider as { h: number }).h) }));
/** Pushes p out of walls; returns true when something was hit. `bottom` lets high things pass over low ones. */
export function resolveStatics(p: V3, r: number, bottom = -1e9): boolean {
  let hit = false;
  for (const { p: o, c, s, top } of S) {
    if (bottom > top) continue;
    const k = o.collider!, rx = p.x - o.x, rz = p.z - o.z;
    if (k.kind === 'cyl') {
      const d = Math.hypot(rx, rz), m = r + k.r;
      if (d < m) { const n = d > 1e-5 ? 1 / d : 0; p.x = o.x + (n ? rx * n : 1) * m; p.z = o.z + rz * n * m; hit = true; }
      continue;
    }
    const lx = c * rx - s * rz, lz = s * rx + c * rz;
    if (Math.abs(lx) > k.hx + r || Math.abs(lz) > k.hz + r) continue;
    let nx = clamp(lx, -k.hx, k.hx), nz = clamp(lz, -k.hz, k.hz), dx = lx - nx, dz = lz - nz, d = Math.hypot(dx, dz);
    if (d > r) continue;
    if (d < 1e-5) { // inside: leave by the nearest face
      if (k.hx - Math.abs(lx) < k.hz - Math.abs(lz)) { dx = Math.sign(lx) || 1; dz = 0; nx = dx * k.hx; } else { dz = Math.sign(lz) || 1; dx = 0; nz = dz * k.hz; }
      d = 1;
    }
    const ox = nx + (dx / d) * r, oz = nz + (dz / d) * r;
    p.x = o.x + c * ox + s * oz; p.z = o.z - s * ox + c * oz; hit = true;
  }
  const L = PLAY_HALF;
  if (Math.abs(p.x) > L || Math.abs(p.z) > L) { p.x = clamp(p.x, -L, L); p.z = clamp(p.z, -L, L); hit = true; }
  return hit;
}
