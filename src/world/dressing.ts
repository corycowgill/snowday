/** What stands where beyond core/layout: fence line, backdrop, and the small stuff that makes a yard lived in. */
import * as THREE from 'three';
import { LAYOUT } from '@/core/layout';
import { groundHeight } from '@/core/terrain';
import type { Asset, Batcher } from './library';
import type { Materials } from './materials';

export const ASSETS = [
  'house', 'shed', 'pine_big', 'pine_big_b', 'pine_small', 'pine_far', 'oak_bare', 'tire_swing', 'mailbox', 'swing', 'swing_seat', 'log_pile', 'clothesline',
  'stone_wall', 'birdhouse', 'sled', 'bench', 'lamp_post', 'doghouse', 'decor_crate', 'plank', 'cardinal',
  'fence_a', 'fence_b', 'fence_c', 'shrub_red', 'shrub_fir', 'reeds', 'step_stone', 'twig', 'drift', 'neighbour_a', 'neighbour_b',
];
export interface Dresser {
  batch: Batcher; root: THREE.Object3D; mats: Materials;
  get(n: string): Asset;
  place(x: number, z: number, rot?: number, s?: number, y?: number): THREE.Matrix4;
  collect(n: string, m: THREE.Matrix4): void;
  instanced(n: string, ms: THREE.Matrix4[], shadow: boolean): void;
}
export function rng(seed: number) {
  let s = seed;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const FENCE = 22.1, STEP = 2;

/** Panels run along local +X from their post; the matrix shears them so rails follow the slope and pickets stay upright. */
function fence(d: Dresser) {
  const r = rng(5), names = ['fence_a', 'fence_a', 'fence_b', 'fence_a', 'fence_c'];
  const run = (x0: number, z0: number, x1: number, z1: number, region: string) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / STEP)), ux = (x1 - x0) / L, uz = (z1 - z0) / L, k = L / n / STEP;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * L, b = ((i + 1) / n) * L, ax = x0 + ux * a, az = z0 + uz * a, ha = groundHeight(ax, az), hb = groundHeight(x0 + ux * b, z0 + uz * b);
      const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(ux * k, (hb - ha) / STEP, uz * k), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-uz, 0, ux));
      d.batch.add(d.get(names[(r() * names.length) | 0]), m.setPosition(ax, ha, az), region);
    }
  };
  // outward side is local -Z: walk the yard clockwise seen from above so rails sit outside, pickets inside
  run(-FENCE, -FENCE, -14.9, -FENCE, 'fN'); run(-12.6, -FENCE, -5.6, -FENCE, 'fN'); run(7.6, -FENCE, FENCE, -FENCE, 'fN');
  run(FENCE, -FENCE, FENCE, FENCE, 'fE'); run(FENCE, FENCE, -FENCE, FENCE, 'fS'); run(-FENCE, FENCE, -FENCE, -FENCE, 'fW');
}

function backdrop(d: Dresser) {
  const homes: [string, number, number, number, number?][] = [
    ['neighbour_a', 11.5, 29.2, Math.PI + 0.12], ['neighbour_b', 29.4, -9, -Math.PI / 2 - 0.1], ['neighbour_b', -13.5, 29.4, Math.PI - 0.2, 0xb8d0e8], ['neighbour_a', -29.2, -9.5, Math.PI / 2 + 0.15, 0xffd9b0],
  ];
  for (const [n, x, z, rot, tint] of homes) {
    const m = d.place(x, z, rot, 1, groundHeight(x, z) - 0.15);
    d.batch.add(d.get(n), m, 'far', tint ? new THREE.Color(tint) : undefined); d.collect(n, m);
  }
  const r = rng(77), sides: Record<string, THREE.Matrix4[]> = { n: [], e: [], s: [], w: [] }, put: [number, number][] = [];
  for (let i = 0; i < 900 && put.length < 54; i++) {
    const a = r() * 4 | 0, along = (r() * 2 - 1) * 31, out = 24.4 + r() * 6.4, x = a === 0 ? along : a === 1 ? out : a === 2 ? along : -out, z = a === 0 ? -out : a === 1 ? along : a === 2 ? out : along;
    if (Math.sin(x * 0.21 + 1) + Math.cos(z * 0.19 - 0.7) + r() * 1.4 < 0.5) continue;
    if (homes.some((h) => Math.hypot(h[1] - x, h[2] - z) < 6.6) || put.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.9)) continue;
    put.push([x, z]);
    const m = d.place(x, z, r() * 6.28, 0.75 + r() * 0.75); sides['neswx'[a]].push(m);
  }
  for (const [k, l] of Object.entries(sides)) if (l.length) d.instanced('pine_far', l, k !== 'n');   // the sun never stands north of the yard
}

function smallThings(d: Dresser) {
  const put = (n: string, x: number, z: number, rot = 0, s = 1, dy = 0) => {
    const m = d.place(x, z, rot, s, groundHeight(x, z) + dy);
    d.batch.add(d.get(n), m, z < -4 ? 'n' : 's');
  };
  for (const [n, x, z, s] of [
    ['shrub_red', -6.9, -15.2, 1.05], ['shrub_fir', -5.6, -15.0, 1.15], ['shrub_fir', 7.6, -15.6, 1.2], ['shrub_red', 8.5, -16.6, 0.95], ['shrub_fir', 6.2, -14.9, 0.9],
    ['shrub_red', 20.6, 7.6, 1.1], ['shrub_fir', 19.8, -2.6, 1.3], ['shrub_fir', -20.8, 6.5, 1.3], ['shrub_red', -20.5, -14.6, 1.1], ['shrub_fir', 11.6, -16.2, 1.1],
    ['shrub_fir', 7.0, 19.9, 1.3], ['shrub_red', 8.6, 20.3, 1.0], ['shrub_fir', -11.6, 19.6, 1.2], ['shrub_red', -15.8, 18.4, 1.1], ['shrub_fir', 20.4, 13.2, 1.1],
  ] as [string, number, number, number][]) put(n, x, z, x * 3.1 + z, s);
  // pond edge, clear of the ice and the bench
  for (const [x, z, s] of [[18.4, 13.4, 1], [18.9, 12.2, 1.15], [17.6, 14.7, 0.9], [15.4, 15.9, 1.05], [14.3, 16.2, 0.85], [6.3, 8.6, 0.9]] as const) put('reeds', x, z, x * 5, s);
  // porch steps to the middle of the yard, then toward the shed
  for (const [x, z] of [[1.05, -13.6], [0.8, -12.75], [1.15, -11.9], [0.75, -11.0], [1.0, -10.15], [0.6, -9.3]] as const) put('step_stone', x, z, x * 17 + z, 0.95 + ((x * 13) % 1) * 0.15, 0.02);
  for (const [x, z, s] of [[-21.2, -4, 1.3], [-21, 14, 1.2], [21.2, -13, 1.2], [21.1, 2, 1.4], [-3, 21.2, 1.3], [14, 21.3, 1.4], [-9.5, -21, 1.3], [13, -21.2, 1.2]] as const) put('drift', x, z, Math.abs(x) > Math.abs(z) ? 1.57 : 0, s);
}
export function dressYard(d: Dresser) { fence(d); backdrop(d); smallThings(d); }
/** Loose bits that ride on the live snow surface (twigs, tracks) live in surface.ts. */
export const TWIGS: [number, number, number][] = LAYOUT.filter((p) => p.model.startsWith('pine') || p.model === 'oak_bare').flatMap((p, i) => {
  const r = rng(i + 3), n = p.model === 'oak_bare' ? 8 : 2, R = p.canopy!.r + (p.model === 'oak_bare' ? 1.8 : 0.4);
  return Array.from({ length: n }, () => { const a = r() * 6.28, q = 0.7 + r() * R; return [p.x + Math.cos(a) * q, p.z + Math.sin(a) * q, r() * 6.28] as [number, number, number]; });
});
