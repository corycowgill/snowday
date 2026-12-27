import type { SimApi } from '../core/contracts';
import { LAYOUT } from '../core/layout';
import { groundHeight } from '../core/terrain';
import { clamp } from './util';

interface Solid { x: number; z: number; y: number; kind: 0 | 1 | 2; c: number; s: number; hx: number; hy: number; hz: number; reach: number }
/** Things the camera must not enter. Pines are cones of needles, roofs add height. */
const SOLIDS: Solid[] = LAYOUT.flatMap((p): Solid[] => {
  const base = { x: p.x, z: p.z, y: groundHeight(p.x, p.z), c: Math.cos(p.rot), s: Math.sin(p.rot) };
  if (p.model === 'pine_big' || p.model === 'pine_small') {
    const r = p.canopy!.r;
    return [{ ...base, kind: 2, hx: r, hy: p.canopy!.y * 2.1, hz: 0, reach: r }];
  }
  if (!p.collider) return [];
  if (p.collider.kind === 'cyl') return [{ ...base, kind: 1, hx: p.collider.r, hy: p.collider.h, hz: 0, reach: p.collider.r }];
  const roof = p.model === 'house' ? 3 : p.model === 'shed' ? 1 : 0.1, eave = p.model === 'house' || p.model === 'shed' ? 0.35 : 0.05;
  const { hx, hy, hz } = p.collider;
  return [{ ...base, kind: 0, hx: hx + eave, hy: hy * 2 + roof, hz: hz + eave, reach: Math.hypot(hx, hz) + eave }];
});

/** Approximate distance from a point to the nearest thing a camera should not enter. */
export function clearance(sim: SimApi, x: number, y: number, z: number, skip: (ball: number) => boolean): number {
  let d = y - groundHeight(x, z) - (Math.abs(x) < 23.5 && Math.abs(z) < 23.5 ? sim.field.sample(x, z).depth : 0.25);
  for (const p of SOLIDS) {
    const rx = x - p.x, rz = z - p.z, flat = Math.hypot(rx, rz);
    if (flat - p.reach > d) continue;
    const above = y - p.y - p.hy;
    let q: number;
    if (p.kind === 0) {
      const lx = Math.abs(p.c * rx - p.s * rz) - p.hx, lz = Math.abs(p.s * rx + p.c * rz) - p.hz;
      q = Math.max(lx, lz) <= 0 && above <= 0 ? Math.max(lx, lz, above) : Math.hypot(Math.max(lx, 0), Math.max(lz, 0), Math.max(above, 0));
    } else if (p.kind === 1) q = above > 0 ? Math.hypot(Math.max(0, flat - p.hx), above) : flat - p.hx;
    else {
      const h = clamp((y - p.y) / p.hy); // needles start ~0.5 m up and taper to the tip
      q = y - p.y < 0.4 ? flat - 0.45 : above > 0 ? Math.hypot(flat, above) : (flat - p.hx * (1 - h * 0.92)) * 0.9;
    }
    if (q < d) d = q;
  }
  for (const b of sim.balls.values()) {
    if (skip(b.id)) continue;
    const q = Math.hypot(x - b.pos.x, y - b.pos.y, z - b.pos.z) - b.radius * 1.06;
    if (q < d) d = q;
  }
  return d;
}

/** Longest free arm from a target along a direction, up to `want`. */
export function freeArm(sim: SimApi, tx: number, ty: number, tz: number, dx: number, dy: number, dz: number,
  want: number, margin: number, skip: (ball: number) => boolean): number {
  const inside = (id: number) => {
    if (skip(id)) return true;
    const b = sim.balls.get(id)!;
    return Math.hypot(tx - b.pos.x, ty - b.pos.y, tz - b.pos.z) < b.radius * 1.06 + margin; // the target itself sits in or on it
  };
  let t = 0.25;
  for (let i = 0; i < 48 && t < want; i++) {
    const d = clearance(sim, tx + dx * t, ty + dy * t, tz + dz * t, inside) - margin;
    if (d < 0.01) return Math.max(0.3, t - 0.02);
    t += Math.max(d * 0.95, 0.04);
  }
  return Math.min(t, want);
}
