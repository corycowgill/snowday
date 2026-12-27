/** What the kid does, written as an animator would: keys, holds, anticipation and offsets. t = seconds since the action began. */
import type { KidAnim } from '@/core/contracts';
import { both, C, clamp, key, mix, pose, set, sstep, wob, type Pose } from './channels';

export interface Ctx {
  time: number; effort: number; stamina: number; speed: number; moving: number; run: number;
  phase: number; duty: number; breath: number;
  ballH: number; ballR: number; seed: number;       // ball centre above the feet
}
type Clip = (p: Pose, t: number, c: Ctx) => void;
const { sin, cos, PI, abs, max } = Math;

const STAND = pose({ hipY: -0.013, spPitch: 0.02, ...both({ swing: 0.06, out: 0.4, twist: 0.35, elbow: 0.42, curl: 0.25 }), smile: 0.18, fingerUp: 1 });

const idle: Clip = (p, t, c) => {
  set(p, STAND);
  const s = sin(t * 0.62 + c.seed), w = Math.sign(s) * Math.pow(abs(s), 0.6);         // settles on one leg, then the other
  p[C.hipX] = 0.033 * w; p[C.hipRoll] = 0.085 * w; p[C.spRoll] = -0.125 * w; p[C.hdRoll] = 0.08 * w; p[C.hipYaw] = 0.07 * w; p[w > 0 ? C.footPR : C.footPL] = 0.16 * abs(w); p[C.hipY] -= 0.004 * (1 - w * w);
  p[C.swingL] += 0.05 * wob(t, 1); p[C.swingR] += 0.05 * wob(t, 2); p[C.outL] -= 0.03 * w; p[C.outR] += 0.03 * w;
  p[C.hdYaw] = 0.2 * wob(t * 0.55, 3); p[C.hdPitch] = 0.05 * wob(t * 0.6, 4); p[C.gazeX] = 0.35 * wob(t * 0.9, 5); p[C.gazeY] = 0.12 * wob(t * 0.8, 6);
  // little bits of business
  const T = 7.5, n = Math.floor(t / T + 0.15), u = t + 0.15 * T - n * T; if (n < 1 || u > 2.4) return;
  const e = key(u, [0, 0, 0.35, 1, 1.9, 1, 2.4, 0]);
  if (n % 3 === 1) { // rub the mittens together and blow
    const r = sin(u * 17) * 0.16 * e;
    p[C.swingL] = mix(p[C.swingL], 0.75 + r, e); p[C.swingR] = mix(p[C.swingR], 0.75 - r, e); p[C.outL] = mix(p[C.outL], 0.12, e); p[C.outR] = mix(p[C.outR], 0.12, e);
    p[C.twistL] = mix(p[C.twistL], 0.75, e); p[C.twistR] = mix(p[C.twistR], 0.75, e); p[C.elbowL] = mix(p[C.elbowL], 1.35, e); p[C.elbowR] = mix(p[C.elbowR], 1.35, e);
    p[C.hdPitch] += 0.24 * e; p[C.ooh] = 0.8 * e; p[C.smile] *= 1 - e; p[C.spPitch] += 0.08 * e; p[C.shrugL] = p[C.shrugR] = 0.014 * e; p[C.gazeX] *= 1 - e; p[C.gazeY] = mix(p[C.gazeY], -0.4, e);
  } else if (n % 3 === 2) { // bounce on the toes
    const b = max(0, sin(u * 6.2)) * e; p[C.footPL] = p[C.footPR] = 0.42 * b; p[C.hipY] += 0.030 * b - 0.014 * e; p[C.outL] += 0.25 * b; p[C.outR] += 0.25 * b; p[C.smile] = 0.55; p[C.browUp] = 0.5 * e;
  } else { // peer about, up on one shoulder
    const a = key(u, [0, 0, 0.5, 1, 1.0, 1, 1.4, -0.9, 2.0, -0.9, 2.4, 0]); p[C.hdYaw] = 0.65 * a; p[C.spYaw] = 0.22 * a; p[C.gazeX] = 0.6 * a; p[C.gazeY] = 0.1; p[C.browUp] = 0.6 * e; p[C.hdPitch] = -0.05 * e;
  }
};

/** Counter-swing, waddle and lean for anything that walks. Runs after the follower, so it stays locked to the feet. */
export function locomotion(p: Pose, c: Ctx, load: number, push: number) {
  const m = c.moving; if (m < 0.01) return;
  const a = c.phase * 2 * PI, mid = c.duty * PI, run = c.run, walk = 1 - run, amp = clamp(0.35 + c.speed * 0.28, 0, 1) * m, hands = (1 - load) * (1 - push);
  const air = sstep(0.52, 0.42, c.duty), bob = -cos(2 * (a - mid));                     // low over the stance foot when running, high when walking
  p[C.hipY] += amp * (mix(-0.007 * bob, 0.024 * bob, air) - mix(0.006, 0.020, run) - 0.012 * load);
  p[C.hipX] += amp * cos(a - mid) * mix(0.020, 0.009, run) * (1 + 0.9 * load);
  p[C.hipRoll] += amp * cos(a - mid) * mix(0.075, 0.05, run) * (1 - load * 2.2); p[C.spRoll] -= amp * cos(a - mid - 0.35) * mix(0.12, 0.08, run) * (1 - 0.6 * load);
  p[C.hipYaw] -= amp * cos(a) * mix(0.16, 0.24, run) * (1 - 0.6 * load); p[C.spYaw] += amp * cos(a - 0.15) * mix(0.26, 0.40, run) * (1 - 0.8 * load) * (1 - push * 0.6);
  p[C.hdYaw] -= amp * cos(a - 0.15) * 0.07 * walk; p[C.hdRoll] -= amp * cos(a - mid + 0.8) * 0.045; p[C.hdPitch] += amp * sin(2 * (a - mid) + 0.6) * 0.035;
  const S = mix(0.42, 1.0, run) * amp * hands, l = cos(a - 0.25), r = -l;
  p[C.swingL] -= S * l; p[C.swingR] -= S * r; p[C.elbowL] += hands * amp * (-0.18 * l + run * 0.15); p[C.elbowR] += hands * amp * (-0.18 * r + run * 0.15);
  p[C.outL] += hands * amp * (0.10 * abs(l) + 0.30 * run * max(0, l)); p[C.outR] += hands * amp * (0.10 * abs(r) + 0.30 * run * max(0, r));   // the hand behind clears the coat
  p[C.spPitch] += amp * push * 0.05 * sin(2 * (a - mid)); p[C.hipZ] += amp * push * 0.010 * cos(2 * (a - mid));
}

const move: Clip = (p, t, c) => {
  set(p, STAND); const v = c.speed, r = c.run;
  p[C.hipPitch] = 0.03 + 0.045 * v; p[C.spPitch] = 0.02 + 0.055 * v; p[C.hdPitch] = -0.02; p[C.hipZ] = 0.008 * v;
  p[C.outL] = p[C.outR] = mix(0.44, 0.52, r); p[C.elbowL] = p[C.elbowR] = mix(0.55, 1.45, r); p[C.twistL] = p[C.twistR] = mix(0.3, 0.42, r); p[C.swingL] = p[C.swingR] = mix(0.08, -0.05, r); p[C.curlL] = p[C.curlR] = mix(0.3, 0.8, r);
  p[C.smile] = 0.25 + 0.55 * r; p[C.open] = 0.38 * r; p[C.browUp] = 0.45 * r; p[C.squint] = 0.4 * r;
};

const push: Clip = (p, t, c) => {
  const e = c.effort, d = clamp(e * 1.15); set(p, STAND);
  p[C.hipPitch] = 0.18 + 0.26 * d; p[C.spPitch] = 0.10 + 0.16 * d; p[C.hipY] = -0.030 - 0.045 * d; p[C.hipZ] = -0.035 - 0.02 * d; p[C.back] = 0.09 + 0.12 * d; p[C.wide] = 0.012 + 0.012 * d;
  p[C.hdPitch] = -0.10 - 0.12 * d; p[C.hdRoll] = 0.06 * sin(t * 2.1) * d; p[C.shrugL] = p[C.shrugR] = 0.012 * d; p[C.protL] = p[C.protR] = 0.02;
  p[C.ikL] = p[C.ikR] = 1; p[C.azL] = p[C.azR] = 0.105; p[C.elL] = p[C.elR] = 0; p[C.fingerUp] = 1; p[C.shake] = sstep(0.75, 1, e) * 0.5;
  p[C.grimace] = sstep(0.45, 0.95, e) * 0.85; p[C.puff] = sstep(0.4, 0.75, e) * sstep(-0.2, 0.6, sin(t * 2.4)) * 0.6; p[C.browDown] = 0.25 + 0.7 * d; p[C.squint] = 0.65 * d; p[C.smile] = 0.35 * (1 - d); p[C.gazeY] = 0.05;
};

/** The ball's real height drives the lift, so the body can never disagree with it. */
const lift: Clip = (p, t, c) => {
  const e = c.effort, low = c.ballR * 0.95, u = clamp((c.ballH - low) / max(0.1, 0.78 - low)), stuck = u < 0.03 ? sstep(0.25, 0.5, t) * e : 0; set(p, STAND);
  const heave = stuck * (0.5 + 0.5 * sin(t * 9)), k = sstep(0, 0.75, u);
  p[C.hipY] = mix(-0.135, -0.03, k) + 0.02 * heave; p[C.hipZ] = mix(-0.045, 0.045, k) - 0.03 * heave; p[C.hipPitch] = mix(0.45, -0.18, k) - 0.16 * heave; p[C.spPitch] = mix(0.38, -0.12, k) - 0.10 * heave - 0.08 * e * sin(PI * u);
  p[C.hdPitch] = mix(-0.1, -0.05, k) - 0.18 * heave; p[C.wide] = 0.045; p[C.back] = -0.05 * k; p[C.knee] = 0.5 * (1 - k); p[C.hdRoll] = 0.12 * e * sin(t * 3.1) * (0.4 + heave);
  p[C.ikL] = p[C.ikR] = sstep(0, 0.12, t); p[C.azL] = p[C.azR] = mix(0.21, 0.19, k); p[C.elL] = p[C.elR] = mix(-0.25, -0.55, k); p[C.fingerUp] = mix(0.1, 0.25, k); p[C.shrugL] = p[C.shrugR] = 0.02 * e;
  p[C.shake] = e * (0.35 + 0.65 * max(stuck, sin(PI * u))); p[C.grimace] = sstep(0.35, 0.9, e); p[C.puff] = 0.55 * sstep(0.3, 0.6, e) * (0.5 + 0.5 * sin(t * 5)); p[C.browDown] = 0.4 + 0.6 * e; p[C.close] = 0.55 * max(stuck, e * sin(PI * u)); p[C.squint] = 0.8 * e; p[C.smile] = 0.2 * (1 - e);
};

const carry: Clip = (p, t, c) => {
  const e = c.effort; set(p, STAND);
  p[C.hipY] = -0.026 - 0.030 * e; p[C.hipZ] = 0.030 + 0.030 * e; p[C.hipPitch] = -0.13 - 0.13 * e; p[C.spPitch] = -0.10 - 0.10 * e; p[C.wide] = 0.018 + 0.022 * e; p[C.back] = -0.045 - 0.03 * e;
  p[C.ikL] = p[C.ikR] = 1; p[C.azL] = p[C.azR] = 0.19; p[C.elL] = p[C.elR] = -0.55; p[C.fingerUp] = 0.25; p[C.shrugL] = p[C.shrugR] = 0.012 + 0.012 * e; p[C.shake] = sstep(0.45, 1, e) * (0.5 + 0.5 * (1 - c.stamina));
  const big = sstep(0.17, 0.27, c.ballR), side = Math.sign(sin(t * 0.9 + 0.8)) * sstep(0.05, 0.35, abs(sin(t * 0.9 + 0.8)));  // peek round a big ball, first one side, then the other
  p[C.hdYaw] = -0.30 * big * side; p[C.hdRoll] = -0.26 * big * side; p[C.spRoll] = -0.05 * big * side; p[C.hdPitch] = -0.06;
  p[C.puff] = 0.8 * sstep(0.35, 0.7, e) * sstep(-0.3, 0.5, sin(t * 3)); p[C.browDown] = 0.65 * e; p[C.browUp] = 0.5 * (1 - e); p[C.smile] = 0.55 * (1 - e); p[C.squint] = 0.45 * e; p[C.grimace] = 0.5 * sstep(0.6, 1, e) * (1 - c.stamina * 0.6);
};

const place: Clip = (p, t) => {
  set(p, STAND); const out = key(t, [0, 0.4, 0.10, 1, 0.24, 0.9, 0.55, 0]), done = sstep(0.3, 0.6, t);
  p[C.hipZ] = 0.035 * out - 0.012 * done; p[C.hipPitch] = 0.14 * out; p[C.spPitch] = 0.16 * out - 0.05 * done; p[C.hipY] = -0.03 * out - 0.012; p[C.footPL] = p[C.footPR] = 0.30 * out;
  p[C.ikL] = p[C.ikR] = key(t, [0, 1, 0.16, 1, 0.34, 0]); p[C.azL] = p[C.azR] = 0.18; p[C.elL] = p[C.elR] = key(t, [0, -0.5, 0.2, 0.1]); p[C.offL] = p[C.offR] = key(t, [0.14, 0, 0.32, 0.07]); p[C.fingerUp] = 0.6;
  const up = key(t, [0.1, 0, 0.3, 1, 0.5, 0.75, 0.85, 0]); p[C.swingL] = p[C.swingR] = 0.06 + 1.15 * up; p[C.elbowL] = p[C.elbowR] = 0.42 + 0.9 * up; p[C.outL] = p[C.outR] = 0.4 + 0.25 * up; p[C.bendL] = p[C.bendR] = -0.6 * up;  // hands off, palms out: "stay!"
  p[C.hdPitch] = key(t, [0, -0.05, 0.3, 0.05, 0.5, -0.10, 0.8, 0]); p[C.browUp] = 0.8 * done; p[C.smile] = 0.3 + 0.6 * done; p[C.ooh] = 0.5 * out; p[C.eyeWide] = 0.5 * out;
};

/** One slap every 0.3 s, matching the sim's pat strokes: impact on the beat, quick recoil, slow lift, whip down. */
export const PAT = 0.3;
const slap = (u: number) => (u < 0.16 ? 0 : u < 0.55 ? sstep(0.16, 0.55, u) : 1 - Math.pow((u - 0.55) / 0.45, 2.2));
const pat: Clip = (p, t, c) => {
  const b = t / PAT, k = Math.floor(b), u = b - k, left = k % 2 === 0, uL = (left ? u : u + 1) / 2, uR = (left ? u + 1 : u) / 2; set(p, STAND);
  const hL = slap(uL), hR = slap(uR), sw = cos((b + 0.06) * PI);                         // sw: which side is hitting
  p[C.ikL] = p[C.ikR] = sstep(0, 0.12, t); p[C.offL] = 0.115 * hL; p[C.offR] = 0.115 * hR; p[C.azL] = p[C.azR] = 0.085; p[C.elL] = -0.08 + 0.25 * hL; p[C.elR] = -0.08 + 0.25 * hR; p[C.fingerUp] = 1; p[C.curlL] = 0.1 - 0.3 * hL; p[C.curlR] = 0.1 - 0.3 * hR;
  p[C.hipPitch] = 0.10; p[C.spPitch] = 0.13 + 0.05 * cos(b * 2 * PI); p[C.hipY] = -0.030 - 0.010 * cos(b * 2 * PI); p[C.wide] = 0.02;
  p[C.spYaw] = -0.17 * sw; p[C.spRoll] = -0.07 * sw; p[C.hipYaw] = 0.05 * sw; p[C.hipX] = 0.010 * sw; p[C.hdRoll] = 0.06 * sw; p[C.shrugL] = 0.022 * hL; p[C.shrugR] = 0.022 * hR;
  p[C.smile] = 0.55; p[C.squint] = 0.35; p[C.browDown] = 0.25; p[C.open] = 0.08; void c;
};

const scoop: Clip = (p, t) => {
  set(p, STAND); const d = key(t, [0, 0, 0.06, -0.10, 0.28, 1, 0.40, 0.95, 0.66, 0]), swp = key(t, [0.16, 0, 0.36, 1]), up = key(t, [0.36, 0, 0.62, 1]);
  p[C.hipY] = -0.013 - 0.150 * max(0, d) + 0.02 * max(0, -d) * 5; p[C.hipZ] = -0.05 * d; p[C.hipPitch] = 0.52 * d; p[C.spPitch] = 0.02 + 0.70 * d; p[C.hdPitch] = -0.12 * d; p[C.wide] = 0.05 * max(0, d); p[C.knee] = 0.5 * max(0, d);
  p[C.swingL] = p[C.swingR] = mix(0.06, mix(1.15, 1.42, swp), max(0, d)) + 0.55 * up; p[C.outL] = p[C.outR] = mix(0.4, mix(0.62, 0.08, swp), max(d, up * 0.8)); p[C.elbowL] = p[C.elbowR] = mix(0.42, 0.22, max(0, d)) + 1.1 * up; p[C.twistL] = p[C.twistR] = 0.35 + 0.35 * up;
  p[C.rollL] = p[C.rollR] = 1.0 * max(swp * d, up); p[C.bendL] = p[C.bendR] = 0.45 * max(0, d) * swp; p[C.curlL] = p[C.curlR] = 0.25 + 0.6 * swp;
  p[C.smile] = 0.35 + 0.3 * up; p[C.open] = 0.2 * up; p[C.browUp] = 0.6 * up; p[C.gazeY] = -0.35 * max(0, d); p[C.squash] = -0.25 * max(0, -d) * 4;
};

const decorate: Clip = (p, t) => {
  set(p, STAND); const e = key(t, [0, 0, 0.10, -0.25, 0.42, 1]), k = max(0, e), poke = sstep(0.55, 1, sin(t * 3.4)) * sstep(0.5, 0.9, t), w = wob(t * 2.4, 3) * k;
  p[C.hipY] = -0.013 + 0.052 * k + 0.05 * Math.min(0, e); p[C.footPL] = p[C.footPR] = 0.62 * k; p[C.hipZ] = 0.022 * k + 0.012 * poke; p[C.hipX] = -0.012 * k + 0.010 * w; p[C.hipRoll] = 0.10 * k; p[C.spRoll] = -0.12 * k + 0.04 * w; p[C.hipPitch] = 0.03; p[C.spPitch] = 0.05 * k + 0.05 * poke; p[C.spYaw] = 0.24 * k;
  p[C.swingR] = mix(0.06, 2.05, k) + 0.10 * poke; p[C.outR] = mix(0.4, 0.22, k); p[C.elbowR] = mix(0.42, 0.36, k) - 0.26 * poke; p[C.shrugR] = 0.036 * k; p[C.protR] = 0.02 * k; p[C.bendR] = -0.25 * k; p[C.curlR] = 0.8;
  p[C.outL] = mix(0.4, 1.02, k) + 0.12 * w; p[C.swingL] = -0.22 * k; p[C.elbowL] = 0.35; p[C.bendL] = -0.5 * k; p[C.curlL] = -0.1;
  p[C.hdPitch] = -0.26 * k; p[C.hdRoll] = 0.14 * k + 0.05 * w; p[C.gazeY] = 0.35 * k; p[C.browUp] = 0.5 * k; p[C.browDown] = 0.35 * k; p[C.squint] = 0.45 * k; p[C.smile] = 0.3; p[C.open] = 0.14 * k;
};

const J1 = 0.20, A1 = 0.42, J2 = 0.80, A2 = 0.34, arc = (t: number, a: number, d: number) => { const u = (t - a) / d; return u > 0 && u < 1 ? 4 * u * (1 - u) : 0; };
const cheer: Clip = (p, t0) => {
  const t = t0 % 1.5; set(p, STAND); const j = 0.20 * arc(t, J1, A1) + 0.13 * arc(t, J2, A2), crouch = key(t, [0, 0, 0.13, 1, 0.22, 0, 0.60, 0, 0.68, 0.9, 0.80, 0, 1.12, 0, 1.19, 0.7, 1.4, 0]);
  const up = key(t, [0, 0, 0.12, -0.35, 0.30, 1, 0.60, 0.9, 0.70, 0.45, 0.88, 1, 1.15, 0.9, 1.5, 0.75]), air = clamp(j * 9);
  p[C.jump] = j; p[C.hipY] = -0.013 - 0.085 * crouch; p[C.hipPitch] = 0.22 * crouch - 0.06 * air; p[C.spPitch] = 0.26 * crouch - 0.12 * max(0, up); p[C.hdPitch] = 0.10 * crouch - 0.20 * max(0, up); p[C.hipZ] = -0.02 * crouch; p[C.squash] = -0.55 * crouch + 0.5 * air;
  p[C.swingL] = 0.06 + 2.60 * max(0, up) + 1.6 * Math.min(0, up); p[C.swingR] = 0.06 + 2.50 * max(0, up) + 1.6 * Math.min(0, up); p[C.outL] = p[C.outR] = mix(0.4, 0.74, max(0, up)); p[C.elbowL] = mix(0.42, 0.14, max(0, up)) + 0.35 * crouch; p[C.elbowR] = mix(0.42, 0.14, max(0, up)) + 0.75 * (1 - air) * max(0, up); p[C.curlL] = p[C.curlR] = 1.1;
  p[C.footYL] = 0.075 * air; p[C.footYR] = 0.035 * air; p[C.footZL] = -0.07 * air; p[C.footZR] = -0.02 * air; p[C.wide] = 0.02; p[C.spRoll] = 0.07 * sin(t * 6); p[C.hdRoll] = -0.10 * sin(t * 6);
  p[C.smile] = 1; p[C.open] = 0.55 + 0.35 * max(0, up); p[C.browUp] = 1; p[C.squint] = 0.75 * max(0, up);
};

const sad: Clip = (p, t) => {
  set(p, STAND); const e = sstep(0, 0.55, t), sigh = key(t, [0.25, 0, 0.6, 1, 1.15, -0.4, 1.7, 0]), kick = key(t, [1.0, 0, 1.18, -0.5, 1.32, 1, 1.6, 0]);
  p[C.hipY] = -0.013 - 0.022 * e; p[C.hipPitch] = 0.02 - 0.06 * e; p[C.spPitch] = 0.50 * e - 0.16 * sigh; p[C.hdPitch] = 0.62 * e - 0.20 * sigh; p[C.hdYaw] = 0.18 * e * sin(t * 1.4); p[C.hdRoll] = 0.10 * e; p[C.hipZ] = 0.022 * e;
  p[C.protL] = p[C.protR] = 0.028 * e; p[C.shrugL] = p[C.shrugR] = -0.012 * e + 0.030 * sigh; p[C.swingL] = p[C.swingR] = 0.30 * e; p[C.outL] = p[C.outR] = mix(0.4, 0.33, e); p[C.elbowL] = p[C.elbowR] = 0.16; p[C.curlL] = p[C.curlR] = 0.1; p[C.bendL] = p[C.bendR] = 0.15;
  p[C.footZR] = 0.075 * kick; p[C.footYR] = 0.022 * abs(kick); p[C.hipX] = 0.02 * e; p[C.sad] = e; p[C.smile] = 0; p[C.browSad] = e; p[C.gazeY] = -0.5 * e; p[C.ooh] = 0.4 * max(0, -sigh); p[C.close] = 0.28 * e;
};

const wave: Clip = (p, t) => {
  set(p, STAND); const e = key(t, [0, 0, 0.10, -0.15, 0.38, 1]), w = sin(t * 13.5), k = max(0, e);
  p[C.swingR] = mix(0.06, 1.95, k); p[C.outR] = mix(0.4, 1.28, k) + 0.05 * w * k; p[C.elbowR] = mix(0.42, 0.80, k) + 0.42 * w * k; p[C.twistR] = mix(0.35, 0, k); p[C.bendR] = 0.22 * sin(t * 13.5 - 0.9) * k; p[C.curlR] = -0.05; p[C.shrugR] = 0.02 * k;
  p[C.hipX] = 0.02 * k; p[C.hipRoll] = 0.05 * k; p[C.spRoll] = -0.10 * k + 0.025 * w; p[C.hdRoll] = 0.16 * k + 0.03 * w; p[C.hdPitch] = -0.08 * k; p[C.footPL] = 0.12 * k * (0.5 + 0.5 * sin(t * 6.7)); p[C.footPR] = p[C.footPL]; p[C.hipY] += 0.012 * k * (0.5 + 0.5 * sin(t * 6.7));
  p[C.smile] = 0.95; p[C.open] = 0.45 * k; p[C.browUp] = 0.8; p[C.squint] = 0.5;
};

const slip: Clip = (p, t) => {
  set(p, STAND); const e = key(t, [0, 0, 0.09, 1, 0.75, 0.85, 1.15, 0]), a = t * 15, tip = key(t, [0, 0, 0.14, 1, 0.38, -0.75, 0.62, 0.65, 0.88, -0.35, 1.15, 0]), scr = sin(t * 27) * e * sstep(1.0, 0.6, t);
  p[C.hipPitch] = -0.46 * tip; p[C.spPitch] = -0.40 * tip + 0.08 * e; p[C.hipZ] = 0.075 * tip; p[C.hipY] = -0.013 - 0.055 * e - 0.02 * abs(tip); p[C.hdPitch] = 0.30 * tip; p[C.hipRoll] = 0.12 * sin(a * 0.5) * e; p[C.spRoll] = -0.20 * sin(a * 0.5 + 0.5) * e; p[C.spYaw] = 0.25 * sin(a * 0.5) * e;
  p[C.swingL] = mix(0.06, 1.35 + 1.25 * sin(a), e); p[C.outL] = mix(0.4, 0.95 + 0.62 * cos(a), e); p[C.swingR] = mix(0.06, 1.35 - 1.25 * sin(a), e); p[C.outR] = mix(0.4, 0.95 - 0.62 * cos(a), e); p[C.elbowL] = p[C.elbowR] = 0.28; p[C.curlL] = p[C.curlR] = -0.15;
  p[C.footZL] = 0.12 * scr + 0.05 * tip; p[C.footZR] = -0.12 * scr + 0.05 * tip; p[C.footYL] = 0.035 * max(0, cos(t * 27)) * e; p[C.footYR] = 0.035 * max(0, -cos(t * 27)) * e; p[C.wide] = 0.035 * e; p[C.knee] = 0.5 * e;
  p[C.eyeWide] = e; p[C.open] = 0.75 * e; p[C.ooh] = 0.25 * e; p[C.browUp] = e; p[C.smile] = mix(0.7, 0, e);
};

const shiver: Clip = (p, t) => {
  set(p, STAND); const e = sstep(0, 0.4, t), b = 0.55 + 0.45 * sin(t * 2.3), q = sin(t * 71) * b * e, q2 = sin(t * 83 + 1) * b * e, st = t * 2.6, up = (o: number) => max(0, sin((st + o) * 2 * PI)) * e;
  p[C.swingL] = mix(0.06, 0.62, e) + 0.02 * q; p[C.swingR] = mix(0.06, 0.78, e) + 0.02 * q2; p[C.outL] = p[C.outR] = mix(0.4, 0.34, e); p[C.twistL] = p[C.twistR] = mix(0.35, 1.25, e); p[C.elbowL] = mix(0.42, 1.95, e); p[C.elbowR] = mix(0.42, 1.80, e); p[C.curlL] = p[C.curlR] = 0.8;
  p[C.shrugL] = p[C.shrugR] = 0.030 * e; p[C.protL] = p[C.protR] = 0.026 * e; p[C.spPitch] = 0.22 * e; p[C.hipY] = -0.013 - 0.030 * e; p[C.hdPitch] = 0.06 * e + 0.012 * q; p[C.hdYaw] = 0.018 * q2; p[C.spYaw] = 0.016 * q; p[C.hipX] = 0.0022 * q2 + 0.012 * sin(st * 2 * PI) * e; p[C.wide] = -0.010 * e;
  p[C.footYL] = 0.030 * up(0); p[C.footYR] = 0.030 * up(0.5); p[C.footPL] = 0.2 * up(0); p[C.footPR] = 0.2 * up(0.5);
  p[C.grimace] = (0.75 + 0.2 * q) * e; p[C.browSad] = 0.85 * e; p[C.squint] = 0.7 * e; p[C.smile] = 0;
};

const photo: Clip = (p, t) => {
  set(p, STAND); const e = key(t, [0, 0, 0.12, -0.15, 0.45, 1]), k = max(0, e), br = sin(t * 2.2) * 0.012;
  p[C.hipX] = 0.026 * k; p[C.hipRoll] = 0.10 * k; p[C.spRoll] = -0.15 * k; p[C.hipYaw] = -0.12 * k; p[C.spYaw] = -0.10 * k; p[C.hipPitch] = -0.05 * k; p[C.spPitch] = -0.15 * k + br; p[C.hdRoll] = 0.15 * k; p[C.hdPitch] = -0.02 * k; p[C.hdYaw] = 0.10 * k;
  p[C.outL] = mix(0.4, 0.98, k); p[C.swingL] = -0.38 * k; p[C.elbowL] = mix(0.42, 1.85, k); p[C.twistL] = mix(0.35, 1.05, k); p[C.bendL] = -0.2 * k; p[C.curlL] = 0.9;     // fist on the hip
  p[C.outR] = mix(0.4, 1.62, k) + br; p[C.swingR] = mix(0.06, 0.95, k); p[C.elbowR] = mix(0.42, 0.42, k); p[C.bendR] = -0.35 * k; p[C.rollR] = 0.7 * k; p[C.curlR] = -0.15;    // ta-da
  p[C.footZR] = 0.045 * k; p[C.footXR] = -0.035 * k; p[C.footPR] = -0.30 * k; p[C.smile] = 1; p[C.open] = 0.34 * k; p[C.browUp] = 0.75; p[C.squint] = 0.55;
};

export const CLIPS: Record<KidAnim, Clip> = { idle, move, push, lift, carry, place, pat, scoop, decorate, cheer, sad, wave, slip, shiver, photo };
/** 1/s fade-in rates; snappy things snap. */
export const FADE: Record<KidAnim, number> = { idle: 8, move: 11, push: 10, lift: 11, carry: 10, place: 20, pat: 14, scoop: 20, decorate: 12, cheer: 22, sad: 9, wave: 12, slip: 26, shiver: 8, photo: 10 };
