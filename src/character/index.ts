/** The kid: blends clips, lets them follow through, then plants feet, places hands and shakes the pom-pom. */
import * as THREE from 'three';
import type { CreateKid, KidAnim, KidFrame } from '@/core/contracts';
import { Body, type Grip } from './body';
import { C, clamp, damp, Follow, makePose, mix, N, sstep } from './channels';
import { CLIPS, FADE, locomotion, type Ctx } from './clips';
import { Breath, Face } from './face';
import { Gait, type GaitIn } from './gait';
import { loadRig } from './rig';
import { Secondary } from './secondary';

const ANIMS = Object.keys(CLIPS) as KidAnim[], wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), UP = new THREE.Vector3(0, 1, 0);

export const createKid: CreateKid = async (r, bus) => {
  const rig = await loadRig(r), gait = new Gait(bus), body = new Body(rig), extra = new Secondary(rig), face = new Face(rig), breath = new Breath(r.uniforms.uSunColor, r.uniforms.uSkyColor), follow = new Follow();
  const root = new THREE.Group(); root.name = 'kid_view'; root.add(rig.root, breath.mesh);
  const w = new Float32Array(ANIMS.length), clock = new Float32Array(ANIMS.length); w[0] = 1;
  const tmp = makePose(), target = makePose(), out = makePose(), pos = new THREE.Vector3(), prev = new THREE.Vector3(), look = new THREE.Vector3(), mouth = new THREE.Vector3(), dir = new THREE.Vector3(), yq = new THREE.Quaternion(), hq = new THREE.Quaternion();
  const grip: Grip = { on: false, pos: new THREE.Vector3(0, 0.3, 0.6), r: 0.3, look: null, ride: 0 }, gripLook = new THREE.Vector3(), ballW = new THREE.Vector3(), gaze = { yaw: 0, pitch: 0 };
  const g: GaitIn = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, depth: 0, sink: 0, wide: 0, back: 0, lift: 0, airborne: false };
  const ctx: Ctx = { time: 0, effort: 0, stamina: 1, speed: 0, moving: 0, run: 0, phase: 0, duty: 0.6, breath: 0, ballH: 0.3, ballR: 0.3, seed: 0.7 };
  let first = true, y = 0, vx = 0, vz = 0, yaw = 0, turn = 0, accel = 0, lastV = 0, time = 0, breathe = 0, squash = 0, sqV = 0, effort = 0, ballSeen = 9, ride = 0, air = false;

  function update(dt: number, f: KidFrame) {
    if (!(dt > 0) || !Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.yaw + f.effort + f.stamina + f.snowDepth + (f.ball ? f.ball.pos.x + f.ball.pos.y + f.ball.pos.z + f.ball.radius : 0) + (f.lookAt ? f.lookAt.x + f.lookAt.y + f.lookAt.z : 0))) return;   // one NaN would live in the springs for ever
    dt = Math.min(dt, 0.1); time += dt;
    // ── where are we, how fast
    const jumpD = Math.hypot(f.pos.x - prev.x, f.pos.z - prev.z), warp = first || jumpD > Math.max(0.6, 9 * dt); if (warp) { prev.set(f.pos.x, f.pos.y, f.pos.z); y = f.pos.y; vx = vz = 0; yaw = f.yaw; turn = 0; }
    const kv = damp(18, dt), rvx = (f.pos.x - prev.x) / dt, rvz = (f.pos.z - prev.z) / dt; vx += (rvx - vx) * kv; vz += (rvz - vz) * kv; prev.set(f.pos.x, f.pos.y, f.pos.z); y += (f.pos.y - y) * damp(16, dt);
    const dy = wrap(f.yaw - yaw); yaw = f.yaw; turn += (clamp(dy / dt, -8, 8) - turn) * damp(9, dt); const v = Math.hypot(vx, vz), fwd = vx * Math.sin(yaw) + vz * Math.cos(yaw); accel += (clamp((fwd - lastV) / dt, -14, 14) - accel) * damp(8, dt); lastV = fwd; effort += (clamp(f.effort) - effort) * damp(10, dt);
    // ── clips
    ctx.time = time; ctx.effort = effort; ctx.stamina = f.stamina; ctx.speed = v; ctx.moving = gait.moving; ctx.run = gait.run; ctx.phase = gait.phase; ctx.duty = gait.duty; ctx.breath = Math.sin(breathe);
    if (f.ball) { ballW.set(f.ball.pos.x, f.ball.pos.y, f.ball.pos.z); grip.r = f.ball.radius; ballSeen = 0; ctx.ballH = f.ball.pos.y - f.pos.y; ctx.ballR = f.ball.radius; } else ballSeen += dt;
    let sum = 0; target.fill(0); const cur = ANIMS.indexOf(f.anim);
    for (let i = 0; i < ANIMS.length; i++) {
      const on = i === cur; if (on && w[i] < 0.02) clock[i] = 0; w[i] = first ? (on ? 1 : 0) : w[i] + ((on ? 1 : 0) - w[i]) * damp(FADE[f.anim], dt); if (w[i] < 0.004 && !on) { w[i] = 0; continue; }
      clock[i] += dt; tmp.fill(0); CLIPS[ANIMS[i]](tmp, clock[i], ctx); sum += w[i]; for (let c = 0; c < N; c++) target[c] += tmp[c] * w[i];
    }
    for (let c = 0; c < N; c++) target[c] /= sum;
    // momentum: lean into starts, stops and turns
    const free = 1 - Math.max(w[I.push], w[I.lift]); target[C.hipPitch] += clamp(accel * 0.018, -0.16, 0.14) * free; target[C.spRoll] -= clamp(turn * v * 0.030, -0.22, 0.22) * free; target[C.hdYaw] += clamp(turn * 0.10, -0.4, 0.4); target[C.spYaw] += clamp(turn * 0.03, -0.14, 0.14);
    out.set(follow.update(target, dt));
    ctx.phase = gait.phase; const load = Math.max(w[I.carry], w[I.lift] * 0.6); locomotion(out, ctx, load, w[I.push]);
    // breathing
    const tired = sstep(0.45, 0.05, f.stamina), rate = 1.5 + 2.2 * gait.run + 2.4 * effort + 2.6 * tired; breathe = (breathe + dt * rate) % (2 * Math.PI); const br = Math.sin(breathe), deep = 0.5 + 0.8 * tired + 0.4 * effort;
    out[C.spPitch] -= 0.026 * br * deep; out[C.shrugL] += 0.0045 * br * deep; out[C.shrugR] += 0.0045 * br * deep; out[C.hdPitch] += 0.014 * br * deep; out[C.outL] += 0.02 * br * deep; out[C.outR] += 0.02 * br * deep; const slump = tired * (1 - w[I.cheer]) * (1 - 0.6 * load); out[C.spPitch] += 0.26 * slump; out[C.hdPitch] += (0.20 + 0.06 * Math.sin(breathe)) * slump; out[C.hipY] -= 0.012 * slump; out[C.protL] += 0.018 * slump; out[C.protR] += 0.018 * slump; out[C.smile] *= 1 - 0.8 * slump; out[C.browSad] = Math.max(out[C.browSad], 0.55 * slump); out[C.open] = Math.max(out[C.open], 0.22 * slump);
    // strain tremble
    const sh = out[C.shake]; if (sh > 0.01) { out[C.hipX] += 0.0026 * sh * Math.sin(time * 67); out[C.spRoll] += 0.012 * sh * Math.sin(time * 79 + 1); out[C.hdYaw] += 0.018 * sh * Math.sin(time * 88); out[C.hipY] += 0.002 * sh * Math.sin(time * 73 + 2); }
    // ── feet
    const s = damp(14, dt); g.x = f.pos.x; g.y = y; g.z = f.pos.z; g.yaw = yaw; g.vx = v > 0.04 ? vx : 0; g.vz = v > 0.04 ? vz : 0; g.depth = f.snowDepth; /* f.pos is already sunk by the sim: snowDepth says how far */
    g.wide += (out[C.wide] - g.wide) * s; g.back += (out[C.back] - g.back) * s; const wasAir = air; air = out[C.jump] > 0.02; g.airborne = air; g.lift = 0; if (warp) { gait.reset(g); extra.reset(); } gait.update(dt, g);
    // ── squash: landings, footfalls and the clips' own
    if (wasAir && !air) { sqV -= 1.5; bus.emit('footstep', { pos: { x: f.pos.x, y: f.pos.y, z: f.pos.z }, foot: 'L', depth: f.snowDepth, speed: 3, surface: f.snowDepth < 0.025 ? 'bare' : 'snow' }); }
    sqV += (-520 * squash - 22 * sqV) * Math.min(dt, 0.03); squash += sqV * Math.min(dt, 0.03); const sq = clamp(squash + out[C.squash] * 0.10 - gait.thud * 0.012 * gait.run, -0.13, 0.10);
    pos.set(f.pos.x, y - g.sink, f.pos.z); rig.root.position.copy(pos); rig.root.rotation.y = yaw; rig.root.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    // ── ball in character space
    yq.setFromAxisAngle(UP, -yaw); grip.on = ballSeen < 0.45; if (grip.on) { grip.pos.copy(ballW).sub(pos).applyQuaternion(yq); ride = (ride + (v * dt) / 0.62) % 1; grip.ride = w[I.push] > 0.5 && v > 0.12 ? ride + 1e-4 : 0; grip.look = f.anim === 'pat' && f.lookAt ? gripLook.set(f.lookAt.x, f.lookAt.y, f.lookAt.z).sub(pos).applyQuaternion(yq) : null; }
    // ── look at things: eyes first, head after
    let aim: typeof gaze | null = null, ly = 0, lp = 0;
    if (f.lookAt || (grip.on && f.ball)) {
      if (f.lookAt) look.set(f.lookAt.x, f.lookAt.y, f.lookAt.z).sub(pos).applyQuaternion(yq); else look.copy(grip.pos).setY(grip.pos.y + grip.r * 0.4);
      look.sub(body.headP); look.y -= 0.15; const yy = Math.atan2(look.x, look.z), pp = Math.atan2(look.y, Math.hypot(look.x, look.z)), k = f.lookAt ? 1 : w[I.carry] > 0.5 ? 0 : 0.45; if (Math.abs(yy) < 2.2 && k > 0) { ly = clamp(yy, -1.05, 1.05) * 0.7 * k; lp = -clamp(pp, -0.7, 0.6) * 0.6 * k; gaze.yaw = yy - ly; gaze.pitch = pp * 0.45; aim = gaze; }
    }
    body.lookYaw += (ly - body.lookYaw) * damp(6.5, dt); body.lookPitch += (lp - body.lookPitch) * damp(6.5, dt);
    body.update(dt, out, gait, pos, yaw, grip, 0.68); face.update(dt, out, aim, Math.max(0, -Math.cos(breathe)), tired, clamp(turn * 0.05, -0.25, 0.25)); extra.update(dt, body, pos, yaw, time, 0.35);
    // ── frosty breath on the way out
    yq.setFromAxisAngle(UP, yaw); hq.copy(yq).multiply(body.headQ); mouth.set(0, 0.052, 0.250).applyQuaternion(hq).add(look.copy(body.headP).applyQuaternion(yq)).add(pos); dir.set(0, -0.12, 1).applyQuaternion(hq);
    const ex = Math.cos(breathe) < -0.15 && f.anim !== 'photo' ? 1 : 0, pw = clamp(0.25 + effort * 0.5 + gait.run * 0.4 + tired * 0.6); breath.emit(dt, ex * mix(5, 13, pw), mouth, dir, pw, vx, vz); breath.update(dt); first = false;
  }
  return { root, update };
};
const I = Object.fromEntries(ANIMS.map((a, i) => [a, i])) as Record<KidAnim, number>;
