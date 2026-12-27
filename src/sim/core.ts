/** Shared simulation state plus the Rapier plumbing. Behaviour lives in the sibling files. */
import RAPIER from '@dimforge/rapier3d-compat';
import { SURF_N } from '../core/ballSurface';
import type { Bus, DebrisChunk, GameEvents, SimPlayer, V3 } from '../core/contracts';
import type { DayConfig, DayState } from '../core/day';
import { LAYOUT } from '../core/layout';
import { groundHeight, PLAY_HALF } from '../core/terrain';
import { Field } from './field';
import { clamp, copy, mulberry, qcopy, v3 } from './math';
import { GRAIN, settle, volume } from './surface';
import { newSolved, solve } from './solver';
import { T } from './tuning';
import type { SimBall, SimDecor, SimStack } from './types';

export interface PushState { ball: SimBall; hx: number; hz: number; dx: number; dz: number; effort: number; vx: number; vz: number }
export interface CarryState { ball: SimBall; lift: number; from: V3; yaw0: number; q0: SimBall['quat'] }
export interface RampState { ball: SimBall; stack: SimStack; from: V3; to: V3; dx: number; dz: number; s: number; v: number; drive: number; rough: number; t: number; q0: SimBall['quat'] }

export class Core {
  field = new Field();
  balls = new Map<number, SimBall>(); stacks = new Map<number, SimStack>(); decor = new Map<number, SimDecor>();
  debris: DebrisChunk[] = []; debrisVel: V3[] = [];
  player: SimPlayer = { pos: v3(0, 0, 4), vel: v3(), yaw: Math.PI, grounded: true, snowDepth: 0 };
  want = { x: 0, z: 0 }; stride = 0; foot = 1;
  world!: RAPIER.World; anchor!: RAPIER.RigidBody; kid!: RAPIER.RigidBody; kidCol!: RAPIER.Collider; kcc!: RAPIER.KinematicCharacterController;
  push: PushState | null = null; carry: CarryState | null = null; ramp: RampState | null = null;
  fused: { j: RAPIER.ImpulseJoint; a: SimBall; b: SimBall; t: number }[] = [];
  day: DayState | null = null; hour = NaN; time = 0;
  rng = mulberry(1); nextId = 1; drips = 0; meltTurn = 0;
  /** Overnight cold still stored in the snow, 1 -> 0. Spent by degree-hours above zero; until then melting is mild. */
  chill = 1;
  ghost = newSolved();
  constructor(public bus: Bus) {}

  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]) { this.bus.emit(k, e); }

  reset(day: DayConfig) {
    if (this.world) { this.kcc.free(); this.world.free(); }
    this.balls.clear(); this.stacks.clear(); this.decor.clear(); this.debris.length = 0; this.debrisVel.length = 0; this.fused.length = 0;
    this.push = this.carry = this.ramp = null; this.chill = 1; this.day = null; this.hour = NaN; this.time = 0; this.drips = 0; this.nextId = 1; this.meltTurn = 0;
    let seed = 17; for (const ch of day.id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
    this.rng = mulberry(seed); this.field.reset(day, seed % 10007);
    const w = (this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })); w.numSolverIterations = 6;
    this.anchor = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (const p of LAYOUT) if (p.collider) {
      const c = p.collider, y = groundHeight(p.x, p.z), hy = c.kind === 'box' ? c.hy : c.h / 2;
      const d = c.kind === 'box' ? RAPIER.ColliderDesc.cuboid(c.hx, hy, c.hz) : RAPIER.ColliderDesc.cylinder(hy, c.r);
      d.setTranslation(p.x, y + hy, p.z).setRotation({ x: 0, y: Math.sin(p.rot / 2), z: 0, w: Math.cos(p.rot / 2) }).setFriction(0.6);
      w.createCollider(d);
    }
    this.kid = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.kidCol = w.createCollider(RAPIER.ColliderDesc.capsule(T.KID_HALF, T.KID_R), this.kid);
    this.kcc = w.createCharacterController(0.02); this.kcc.setSlideEnabled(true);
    this.teleport(0, 4, Math.PI);
  }
  teleport(x: number, z: number, yaw: number) {
    const p = this.player; p.pos.x = clamp(x, -PLAY_HALF, PLAY_HALF); p.pos.z = clamp(z, -PLAY_HALF, PLAY_HALF);
    p.yaw = yaw; p.vel.x = p.vel.y = p.vel.z = 0; this.want.x = this.want.z = 0;
    this.footing(1); this.syncKid();
  }
  /** Feet height: kids sink into fluffy snow. snowDepth = how far. */
  footing(blend: number) {
    const p = this.player, d = this.field.depthAt(p.pos.x, p.pos.z), sink = d * 0.62 * (1 - this.field.compAt(p.pos.x, p.pos.z) * 0.8);
    const y = groundHeight(p.pos.x, p.pos.z) + d - sink;
    p.snowDepth += (sink - p.snowDepth) * blend; p.pos.y += (y - p.pos.y) * blend; p.grounded = true;
  }
  syncKid() { const p = this.player.pos; this.kid.setTranslation({ x: p.x, y: p.y + T.KID_HALF + T.KID_R + 0.02, z: p.z }, false); }

  addBall(x: number, y: number, z: number, r: number, density: number, wet: number): SimBall {
    const id = this.nextId++;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z).setLinearDamping(0.05).setAngularDamping(0.4));
    const colR = r * 0.94, col = this.world.createCollider(RAPIER.ColliderDesc.ball(colR).setFriction(0.8).setRestitution(0.02), body);
    const b: SimBall = {
      id, state: 'free', radius: r, mass: volume(r) * density, density, wetness: wet, packing: 0.2, roundness: 1, integrity: 1, crack: 0, dirt: 0,
      pos: v3(x, y, z), quat: { x: 0, y: 0, z: 0, w: 1 }, surface: new Float32Array(SURF_N), surfaceVersion: 1, stack: -1, index: 0, meltRate: 0, puddle: 0,
      body, col, colR, mode: 'rest', vel: v3(), still: 0, dropped: false, bumpT: 0, com: v3(), sMax: 1, loadMass: 0, loadCom: v3(), q0: { x: 0, y: 0, z: 0, w: 1 },
      insul: null, hot: null, meltAcc: 0, dripAcc: 0, slumpAcc: 0, growAcc: 0, supY: y, surfAcc: 0, ease: null,
    };
    for (const k of ['body', 'col'] as const) Object.defineProperty(b, k, { enumerable: false }); // keep Rapier handles out of JSON and debug dumps
    for (let i = 0; i < SURF_N; i++) b.surface[i] = 1 + (GRAIN[i] - 0.5) * 0.09;
    settle(b); this.balls.set(id, b); this.setMass(b);
    return b;
  }
  /** Refresh collider size, body mass and the load the structure sees. */
  setMass(b: SimBall) {
    const want = b.radius * 0.94;
    if (b.mode !== 'dyn' && Math.abs(b.colR - want) > 0.004 * want) { b.colR = want; b.col.setRadius(want); }
    b.col.setMass(Math.max(0.2, b.mass)); this.weigh(b);
  }
  weigh(b: SimBall) {
    let m = b.mass, x = b.com.x * m, y = b.com.y * m, z = b.com.z * m;
    for (const d of this.decor.values()) if (d.ball === b.id) {
      // localPos plus the lever arm along the model's own +Y
      const q = d.localQuat, r = d.d.reach, ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
      m += d.d.mass; x += d.d.mass * (d.localPos.x + ux * r); y += d.d.mass * (d.localPos.y + uy * r); z += d.d.mass * (d.localPos.z + uz * r);
    }
    b.loadMass = m; b.loadCom.x = x / m; b.loadCom.y = y / m; b.loadCom.z = z / m;
  }
  setMode(b: SimBall, mode: SimBall['mode']) {
    if (b.mode === mode) return; b.mode = mode;
    const K = RAPIER.RigidBodyType;
    b.body.setBodyType(mode === 'rest' ? K.Fixed : mode === 'kin' ? K.KinematicPositionBased : K.Dynamic, true);
    if (mode === 'dyn' || mode === 'joint') { b.body.setLinvel(mode === 'dyn' ? b.vel : v3(), true); b.body.setAngvel(v3(), true); }
    b.body.setLinearDamping(mode === 'joint' ? 3 : 0.05); b.body.setAngularDamping(mode === 'joint' ? 3 : 0.4);
    b.still = 0;
  }
  /** Latest analysis of a stack; pass true to recompute. */
  solvedFor(s: SimStack, fresh = false) {
    if (fresh || s.solved.n !== s.info.balls.length) solve(s.solved, s.info.balls.map((i) => this.balls.get(i)!), s.joints, s.ax, s.ay, s.az);
    return s.solved;
  }
  /** Set by dynamics.ts; here so stacks can call it without an import cycle. */
  shatter: (b: SimBall, reason: GameEvents['ballBroke']['reason']) => void = () => {};
  /** Hard-set the pose (kinematic, resting, or a teleport). */
  pose(b: SimBall) { b.body.setTranslation(b.pos, true); b.body.setRotation(b.quat, true); }
  readPose(b: SimBall) {
    const p = b.body.translation(), q = b.body.rotation();
    if (Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w)) { copy(b.pos, p); qcopy(b.quat, q); }
    else { this.pose(b); b.body.setLinvel(v3(), true); b.body.setAngvel(v3(), true); }
  }
}
