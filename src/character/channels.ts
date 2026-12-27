/**
 * A pose is a flat array of channels, so clips blend and follow through with plain arithmetic.
 * Angles in radians, metres in character space (+Z forward, +X the kid's left).
 * pitch + = forward, yaw + = toward the left, roll + = lean to the right. Arms: swing + = forward/up, out + = away from the body,
 * twist + = elbow flexes toward the midline, elbow + = bent. bend/roll belong to the wrist.
 */
const NAMES = [
  'hipX', 'hipY', 'hipZ', 'hipPitch', 'hipYaw', 'hipRoll', 'spPitch', 'spYaw', 'spRoll', 'hdPitch', 'hdYaw', 'hdRoll',
  'shrugL', 'shrugR', 'protL', 'protR',
  'swingL', 'outL', 'twistL', 'elbowL', 'bendL', 'rollL', 'curlL',
  'swingR', 'outR', 'twistR', 'elbowR', 'bendR', 'rollR', 'curlR',
  'footXL', 'footYL', 'footZL', 'footPL', 'footXR', 'footYR', 'footZR', 'footPR',
  'jump', 'squash', 'wide', 'back', 'knee',
  'smile', 'open', 'grimace', 'sad', 'puff', 'ooh', 'browUp', 'browDown', 'browSad', 'close', 'squint', 'eyeWide', 'gazeX', 'gazeY',
  // hands on the ball: weight, then where and how firmly
  'ikL', 'ikR', 'azL', 'azR', 'elL', 'elR', 'offL', 'offR', 'fingerUp', 'shake',
] as const;
export type Ch = (typeof NAMES)[number];
export const N = NAMES.length;
export const C = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Ch, number>;
export type Pose = Float32Array;
export const makePose = (): Pose => new Float32Array(N);

export type PoseMap = Partial<Record<Ch, number>>;
export const set = (p: Pose, m: [number, number][]) => { for (let i = 0; i < m.length; i++) p[m[i][0]] = m[i][1]; };
/** Compile a readable pose once; `set` then costs nothing. */
export const pose = (m: PoseMap): [number, number][] => Object.entries(m).map(([k, v]) => [C[k as Ch], v as number]);
/** Same value on both arms. */
export const both = (m: { swing?: number; out?: number; twist?: number; elbow?: number; bend?: number; roll?: number; curl?: number }): PoseMap => {
  const o: Record<string, number> = {}; for (const [k, v] of Object.entries(m)) { o[k + 'L'] = v!; o[k + 'R'] = v!; } return o as PoseMap;
};

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Keyframes [t, v, t, v, ...] with eased segments. */
export function key(t: number, k: readonly number[]): number {
  const n = k.length; if (t <= k[0]) return k[1]; if (t >= k[n - 2]) return k[n - 1];
  let i = 0; while (t > k[i + 2]) i += 2;
  return mix(k[i + 1], k[i + 3], sstep(k[i], k[i + 2], t));
}
/** Smooth pseudo-random wobble in -1..1 */
export const wob = (t: number, s = 0) => Math.sin(t * 1.13 + s * 2.1) * 0.5 + Math.sin(t * 1.97 + s * 4.7) * 0.32 + Math.sin(t * 3.31 + s) * 0.18;

/** Critically-ish damped follower per channel: gives every action ease, drag and a little overshoot. */
export class Follow {
  readonly x = makePose(); private v = makePose(); private k = makePose(); private d = makePose(); private hot = true;
  constructor() {
    const f = (names: string, hz: number, zeta: number) => { for (const n of NAMES) if (new RegExp(names).test(n)) { const w = 2 * Math.PI * hz; this.k[C[n]] = w * w; this.d[C[n]] = 2 * zeta * w; } };
    f('.*', 6, 1); f('^hip', 4.6, 0.72); f('^sp', 4.2, 0.62); f('^hd', 3.6, 0.6); f('^(shrug|prot)', 4.5, 0.6);
    f('^(swing|out|twist)', 4.6, 0.66); f('^elbow', 4.2, 0.6); f('^(bend|roll|curl)', 3.8, 0.5); f('^(jump|foot)', 11, 1); f('^squash', 5, 0.4);
  }
  update(t: Pose, dt: number): Pose {
    const { x, v, k, d } = this;
    if (this.hot) { x.set(t); this.hot = false; return x; }
    const n = Math.min(6, Math.max(1, Math.ceil(dt * 90))), h = Math.min(dt, 0.066) / n;
    for (let s = 0; s < n; s++) for (let i = 0; i < N; i++) { v[i] = (v[i] + k[i] * (t[i] - x[i]) * h) / (1 + d[i] * h); x[i] += v[i] * h; }
    for (let i = C.ikL; i <= C.fingerUp; i++) x[i] = t[i];                 // contact with the ball is never late
    return x;
  }
}
