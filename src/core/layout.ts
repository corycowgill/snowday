/** Where the big things are. World art, colliders (sim) and shade all read this one list. */
export interface Placed {
  id: string;
  /** GLB node/asset key; world art provides it */
  model: 'house' | 'shed' | 'pine_big' | 'pine_small' | 'oak_bare' | 'mailbox' | 'swing' | 'log_pile'
    | 'clothesline' | 'stone_wall' | 'birdhouse' | 'sled' | 'bench' | 'lamp_post' | 'doghouse' | 'decor_crate';
  x: number; z: number; rot: number; scale: number;
  /** collision + sunlight blocking volume, local axes before rot (rot = three.js rotation.y). null = walk-through */
  collider: { kind: 'box'; hx: number; hy: number; hz: number } | { kind: 'cyl'; r: number; h: number } | null;
  /** optional shade canopy for sunlight tests: sphere at height y above ground */
  canopy?: { r: number; y: number };
}
const pine = (id: string, x: number, z: number, s = 1, big = true): Placed => ({
  id, model: big ? 'pine_big' : 'pine_small', x, z, rot: Math.abs(x * 7 + z * 3) % 6.28, scale: s,
  collider: { kind: 'cyl', r: 0.45 * s, h: 5 }, canopy: { r: (big ? 2.4 : 1.4) * s, y: (big ? 3.6 : 1.8) * s },
});
const box = (hx: number, hy: number, hz: number) => ({ kind: 'box' as const, hx, hy, hz });

/** North = -z (house). Sun rises east (+x), arcs through the south (+z), sets west (-x). */
export const LAYOUT: Placed[] = [
  { id: 'house', model: 'house', x: 1, z: -19, rot: 0, scale: 1, collider: box(6.5, 3.5, 3.6) },
  { id: 'shed', model: 'shed', x: 14, z: -14, rot: -0.35, scale: 1, collider: box(1.9, 1.5, 1.6) },
  { id: 'oak', model: 'oak_bare', x: 7.5, z: 4.5, rot: 0.4, scale: 1, collider: { kind: 'cyl', r: 0.42, h: 5 }, canopy: { r: 1.6, y: 4 } },
  { id: 'swing', model: 'swing', x: -7, z: -9.5, rot: 0.5, scale: 1, collider: box(1.7, 1, 0.5) },
  { id: 'logs', model: 'log_pile', x: 9.6, z: -13.2, rot: 0.1, scale: 1, collider: box(1.1, 0.6, 0.45) },
  { id: 'line', model: 'clothesline', x: -11, z: -14.5, rot: 0.15, scale: 1, collider: null },
  { id: 'wall', model: 'stone_wall', x: 17.5, z: 2, rot: 1.57, scale: 1, collider: box(3, 0.45, 0.35) },
  { id: 'birdhouse', model: 'birdhouse', x: -3.6, z: 10.5, rot: 0.2, scale: 1, collider: { kind: 'cyl', r: 0.1, h: 2 } },
  { id: 'sled', model: 'sled', x: -10.5, z: 4, rot: 0.9, scale: 1, collider: null },
  { id: 'bench', model: 'bench', x: 5.4, z: 13.2, rot: 2.7, scale: 1, collider: box(0.8, 0.45, 0.3) },
  { id: 'lamp', model: 'lamp_post', x: -5.5, z: -13.8, rot: 0, scale: 1, collider: { kind: 'cyl', r: 0.12, h: 3 } },
  { id: 'doghouse', model: 'doghouse', x: 7.6, z: -9.2, rot: -0.5, scale: 1, collider: box(0.65, 0.6, 0.75) },
  { id: 'mailbox', model: 'mailbox', x: -13.5, z: -19, rot: 0.3, scale: 1, collider: { kind: 'cyl', r: 0.12, h: 1.2 } },
  { id: 'crate', model: 'decor_crate', x: 3.4, z: -6.2, rot: 0.3, scale: 1, collider: box(0.55, 0.35, 0.4) },
  pine('p1', -4.5, 15.5, 1.25), pine('p2', -8.2, 17.5, 1.05), pine('p3', -1, 18.6, 1.4), pine('p4', 2.8, 17, 0.95, false),
  pine('p5', -17.5, -8, 1.3), pine('p6', -19.5, 1.5, 1.1), pine('p7', -18.5, 12, 1.35), pine('p8', 19.5, -7, 1.3),
  pine('p9', 20, 17.5, 1.2), pine('p10', -13, 15, 0.9, false), pine('p11', 17.5, 6.8, 0.85, false),
];

/** 0 = full sun, 1 = fully shaded, at a world point for a normalised direction TOWARD the sun. */
export function shadeAt(x: number, y: number, z: number, sx: number, sy: number, sz: number): number {
  if (sy <= 0.01) return 1;
  let lit = 1;
  for (const p of LAYOUT) {
    if (p.canopy) {
      const ox = p.x - x, oy = p.canopy.y - y, oz = p.z - z;
      const t = ox * sx + oy * sy + oz * sz;
      if (t > 0) {
        const d = Math.hypot(ox - sx * t, oy - sy * t, oz - sz * t), r = p.canopy.r;
        const dens = p.model === 'oak_bare' ? 0.35 : 0.85;
        if (d < r) lit *= 1 - dens * Math.min(1, (1 - d / r) * 2.5);
      }
    } else if (p.collider?.kind === 'box' && p.collider.hy > 1) {
      const c = Math.cos(p.rot), s = Math.sin(p.rot), b = p.collider;
      const rx = x - p.x, rz = z - p.z;
      const lx = c * rx - s * rz, lz = s * rx + c * rz, dx = c * sx - s * sz, dz = s * sx + c * sz;
      let t0 = 0, t1 = 1e9;
      const slab = (o: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t1 = -1; return; }
        const a = (lo - o) / d, e = (hi - o) / d;
        t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
      };
      slab(lx, dx, -b.hx, b.hx); slab(y, sy, 0, b.hy * 2); slab(lz, dz, -b.hz, b.hz);
      if (t1 > t0) lit *= 0.1;
    }
  }
  return 1 - lit;
}
