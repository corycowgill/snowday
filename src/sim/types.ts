import type { Collider, ImpulseJoint, RigidBody } from '@dimforge/rapier3d-compat';
import type { Solved } from './solver';
import type { Ball, DecorInstance, Q4, StackInfo, V3 } from '../core/contracts';
import type { DecorDef } from '../core/decor';

export interface SimBall extends Ball {
  body: RigidBody; col: Collider; colR: number;
  /** rest = fixed, dyn = rolling or tumbling free, kin = held by the kid or easing into place, joint = part of a stack */
  mode: 'rest' | 'dyn' | 'kin' | 'joint';
  vel: V3; still: number; dropped: boolean; bumpT: number;
  com: V3; sMax: number;           // local centre of mass (m), tallest texel
  loadMass: number; loadCom: V3;   // ball plus its decorations, local
  q0: Q4;                          // upright orientation inside a stack, before lean
  insul: Float32Array | null; hot: Float32Array | null;
  meltAcc: number; dripAcc: number; slumpAcc: number; growAcc: number; supY: number; surfAcc: number;
  ease: { t: number; from: V3; to: V3; stackDrop: number } | null;
}
export interface SimJoint {
  dir: V3;                         // lower centre -> upper centre, unit, stack frame before lean
  bond: number; collar: number; collarKg: number; erode: number;
  crack: number; over: number; said: number;
  creep: V3; low0: V3 | null;      // creep lean; undercut baseline at stacking time
  rapier: ImpulseJoint | null; a: V3; q: Q4;
}
export interface SimStack { info: StackInfo; joints: SimJoint[]; anchor: ImpulseJoint | null; ax: number; az: number; ay: number; aq: Q4; shock: number; crush: number; solved: Solved; aPos?: V3 }
export interface SimDecor extends DecorInstance {
  d: DecorDef; dir: V3; r0: number; eroded: number; holder: number;
  /** follows the surface along dir; false for things hung on a stick or centred on the ball. holder: stick id, -2 = neck, -1 = none */
  hug: boolean; body: RigidBody | null; still: number;
}
