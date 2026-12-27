import type { Ball, SimApi, V3 } from '../core/contracts';
import { decorById } from '../core/decor';
import type { DayState } from '../core/day';

/** Finished snowmen without the exercise: title screen and tests. */
export interface SpawnOpts { packing?: number; roundness?: number; wetness?: number; density?: number }
export type SimPlus = SimApi & { spawnBall?: (x: number, z: number, radius: number, o?: SpawnOpts) => Ball };
export type DemoKind = 'good' | 'sloppy' | 'huge';
const PLANS: Record<DemoKind, { r: number[]; off: number; o: SpawnOpts; collar: number }> = {
  good: { r: [0.42, 0.29, 0.2], off: 0.01, o: { packing: 0.8, roundness: 0.95, wetness: 0.035, density: 380 }, collar: 1 },
  sloppy: { r: [0.32, 0.25, 0.17], off: 0.04, o: { packing: 0.35, roundness: 0.6, wetness: 0.03, density: 240 }, collar: 0 },
  huge: { r: [0.68, 0.5, 0.35, 0.22], off: 0.01, o: { packing: 0.9, roundness: 0.96, wetness: 0.035, density: 420 }, collar: 1.6 },
};
export function spawn(sim: SimPlus, x: number, z: number, r: number, o: SpawnOpts): Ball | null {
  if (sim.spawnBall) return sim.spawnBall(x, z, r, o);
  const b = sim.startBall(x, z).ball; if (!b) return null;
  b.radius = r; b.packing = o.packing ?? 0.7; b.roundness = o.roundness ?? 0.9; b.density = o.density ?? 350; b.wetness = o.wetness ?? 0.035;
  b.mass = 4.18879 * r ** 3 * b.density; b.pos.y += r - 0.12; b.surfaceVersion++;
  return b;
}
/** Returns the stack id, or -1. Leaves the player where they were. */
export function buildDemo(sim: SimPlus, day: DayState, kind: DemoKind, x: number, z: number): number {
  const plan = PLANS[kind], back = { x: sim.player.pos.x, z: sim.player.pos.z, yaw: sim.player.yaw };
  const base = spawn(sim, x, z, plan.r[0], plan.o); if (!base) return -1;
  for (let i = 0; i < 10; i++) sim.step(1 / 60, day);
  if (kind !== 'sloppy') sim.flattenTop(base.id, 0.6);
  for (let i = 1; i < plan.r.length; i++) {
    const b = spawn(sim, x + 1.6, z + 1.2, plan.r[i], plan.o); if (!b) break;
    sim.teleportPlayer(x + plan.r[0] + 0.5, z, -Math.PI / 2);
    for (let k = 0; k < 6; k++) sim.step(1 / 60, day);
    sim.beginCarry(b.id); sim.setLift(1);
    for (let k = 0; k < 45; k++) sim.step(1 / 60, day);
    let p = sim.preview(x + plan.off * i, z + plan.off * 0.5 * i);
    if (!p.valid) p = { ...p, valid: true, reason: '' }; // taller than the kid can reach: a demo may cheat
    if (!sim.place(p)) { console.warn('[dev] demo place refused', i, p.reason); sim.drop(true); break; }
    for (let k = 0; k < 40; k++) sim.step(1 / 60, day);
    if (kind !== 'sloppy' && i < plan.r.length - 1) sim.flattenTop(b.id, 0.6);
  }
  const st = [...sim.stacks.values()].find((s) => s.balls[0] === base.id); if (!st) return -1;
  st.joints.forEach((_, i) => { for (let k = 0; k < 8 * plan.collar; k++) { const j = st.joints[i], a = k * 0.8; if (j) sim.packJoint(st.id, i, { x: j.pos.x + Math.sin(a) * j.contactRadius, y: j.pos.y, z: j.pos.z + Math.cos(a) * j.contactRadius }, 0.35); } });
  sim.teleportPlayer(back.x, back.z, back.yaw);
  for (let k = 0; k < 30; k++) sim.step(1 / 60, day);
  return st.id;
}

/** def, ball (0 base .. -1 head), yaw off the face, elevation */
type Spot = [string, number, number, number, number?];
const FULL: Spot[] = [
  ['carrot', -1, 0, 0.05], ['coal', -1, -0.38, 0.36], ['coal', -1, 0.38, 0.36],
  ['pebble', -1, -0.42, -0.22], ['pebble', -1, -0.22, -0.34], ['pebble', -1, 0, -0.38], ['pebble', -1, 0.22, -0.34], ['pebble', -1, 0.42, -0.22],
  ['button', 1, 0, 0.45], ['button', 1, 0, 0.1], ['button', 1, 0, -0.25], ['stick', 1, 1.5, 0.35], ['stick', 1, -1.5, 0.35],
  ['tophat', -1, 0, 1.57], ['scarf', -1, 0, -0.75],
];
export function decorateDemo(sim: SimApi, stackId: number, yaw: number, items = FULL.length): number {
  const st = sim.stacks.get(stackId); if (!st) return 0;
  let n = 0;
  for (const [def, bi, dy, el, roll] of FULL.slice(0, items)) {
    const b = sim.balls.get(st.balls[bi < 0 ? st.balls.length - 1 : Math.min(bi, st.balls.length - 1)]); if (!b) continue;
    const a = yaw + dy, d: V3 = { x: Math.sin(a) * Math.cos(el), y: Math.sin(el), z: Math.cos(a) * Math.cos(el) }, far = b.radius * 1.6 + 0.15;
    const h = sim.raycastSnow({ x: b.pos.x + d.x * far, y: b.pos.y + d.y * far, z: b.pos.z + d.z * far }, { x: -d.x, y: -d.y, z: -d.z }, far);
    if (!h) continue;
    sim.attachDecor(decorById(def).id, h.ball, h.point, h.normal, roll ?? 0); n++;
  }
  return n;
}
