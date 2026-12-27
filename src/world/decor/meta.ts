/** How each decoration sits on a snowball. Pure data + maths, safe to import from sim and game. See docs/notes-decor.md. */
import * as THREE from 'three';

/**
 * surface: origin on the snow, +Y = snow normal, +Z = up along the surface.
 * crown:   origin on top of the ball, +Y = world up, +Z = snowman's front.
 * centre:  origin at the BALL CENTRE, +Y = world up, +Z = front. Wraps the whole ball.
 * upright: origin on the snow, +Y = world up whatever the slope, +Z = horizontal part of the normal.
 */
export type DecorFrame = 'surface' | 'crown' | 'centre' | 'upright';
export interface DecorMeta {
  wrap: boolean;
  /** ball radius (m) the model is built for. scale = ballRadius / refRadius when scales is true */
  refRadius: number;
  scales: boolean;
  frame: DecorFrame;
  /** size at scale 1, m (x, y, z) */
  size: [number, number, number];
  /** pose for lying loose on the ground: euler XYZ, then lift by y */
  rest: { euler: [number, number, number]; y: number };
  /** named points in model space */
  anchors?: Record<string, [number, number, number]>;
}
const H = Math.PI / 2;
const m = (frame: DecorFrame, refRadius: number, scales: boolean, size: [number, number, number], euler: [number, number, number], y: number,
  extra: Partial<DecorMeta> = {}): DecorMeta => ({ wrap: false, refRadius, scales, frame, size, rest: { euler, y }, ...extra });

export const DECOR_META: Record<string, DecorMeta> = {
  carrot: m('surface', 0.22, false, [0.08, 0.34, 0.07], [H, 0, 0.3], 0.03),
  coal: m('surface', 0.22, false, [0.06, 0.05, 0.06], [0, 0, 0], 0.012),
  button: m('surface', 0.32, false, [0.06, 0.014, 0.06], [0, 0, 0], 0.004),
  pebble: m('surface', 0.22, false, [0.045, 0.035, 0.04], [0, 0, 0], 0.01),
  stick: m('surface', 0.32, false, [0.21, 0.7, 0.05], [H, 0, 0], 0.03, { anchors: { hand: [0.012, 0.36, 0.008], tip: [0.03, 0.53, 0.02] } }),
  mitten: m('surface', 0.32, false, [0.13, 0.2, 0.06], [H, 0, 0], 0.03),
  scarf: m('centre', 0.22, true, [0.51, 0.38, 0.54], [0, 0, 0], 0.4, { wrap: true }),
  tophat: m('crown', 0.22, true, [0.41, 0.26, 0.41], [0, 0, 0.06], 0.045),
  beanie: m('crown', 0.22, true, [0.44, 0.3, 0.44], [0, 0, 0], 0.13),
  earmuffs: m('crown', 0.22, true, [0.56, 0.34, 0.16], [-1.35, 0, 0], 0.08, { wrap: true }),
  bucket: m('crown', 0.22, true, [0.32, 0.21, 0.3], [0, 0, 0], 0.05),
  sunglasses: m('surface', 0.22, true, [0.48, 0.29, 0.11], [0, 0, 0], 0.22, { wrap: true }),
  pipe: m('surface', 0.22, false, [0.06, 0.18, 0.13], [0, 0, H], 0.03, { anchors: { bowl: [0, 0.105, 0.07] } }),
  pinecone: m('surface', 0.22, false, [0.07, 0.1, 0.07], [H, 0, 0], 0.032),
  broom: m('surface', 0.32, false, [0.32, 1.06, 0.2], [H, 0, 0], 0.05),
  umbrella: m('upright', 0.22, false, [1.1, 1.0, 1.1], [1.95, 0, 0], 0.3),
  bowtie: m('surface', 0.22, true, [0.24, 0.06, 0.09], [0, 0, 0], 0.02),
  lights: m('centre', 0.32, true, [0.71, 0.26, 0.71], [0, 0, 0], 0.2, { wrap: true }),
  boots: m('surface', 0.45, false, [0.24, 0.19, 0.21], [-H, 0, 0], 0.03),
  birdie: m('upright', 0.22, false, [0.08, 0.18, 0.21], [0, 0, 0], 0),
};

/** Uniform scale for a decoration on a ball of this radius. Non-wrapping hats stay within a believable range. */
export function decorScale(def: string, ballRadius: number): number {
  const d = DECOR_META[def];
  if (!d?.scales) return 1;
  const s = ballRadius / d.refRadius;
  return d.wrap ? s : Math.min(2.2, Math.max(0.7, s));
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), B = new THREE.Matrix4();
/**
 * World transform for a decoration placed by pointing at `point` (surface normal `normal`) on a ball.
 * `front` = the way the snowman faces, only used when the normal gives no horizontal direction. roll in radians about +Y.
 */
export function decorTransform(def: string, ball: { pos: THREE.Vector3Like; radius: number }, point: THREE.Vector3Like, normal: THREE.Vector3Like,
  roll: number, front: THREE.Vector3Like, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
  const f = DECOR_META[def]?.frame ?? 'surface';
  outPos.copy(f === 'centre' ? ball.pos : point);
  if (f === 'crown') outPos.set(ball.pos.x, Math.max(point.y, ball.pos.y + ball.radius * 0.9), ball.pos.z);
  Y.copy(f === 'surface' ? normal : UP);
  if (def === 'boots') {                               // stand level on the ground in front of the base, whatever the slope there
    Y.y = 0; if (Y.lengthSq() < 0.01) Y.set(front.x, 0, front.z);
    Y.normalize(); outPos.set(ball.pos.x, ball.pos.y - ball.radius * 0.95 + 0.062, ball.pos.z).addScaledVector(Y, ball.radius * 0.72);
  }
  Y.normalize();
  if (f === 'surface') Z.copy(UP);
  else { Z.set(normal.x, 0, normal.z); if (f === 'crown' || Z.lengthSq() < 0.05) Z.set(front.x, 0, front.z); }
  Z.addScaledVector(Y, -Z.dot(Y));
  if (Z.lengthSq() < 1e-4) { Z.copy(front); Z.addScaledVector(Y, -Z.dot(Y)); }
  if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1);
  Z.normalize(); X.crossVectors(Y, Z);
  outQuat.setFromRotationMatrix(B.makeBasis(X, Y, Z));
  if (roll) outQuat.multiply(Q.setFromAxisAngle(UP, roll));
}
const Q = new THREE.Quaternion();
