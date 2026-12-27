/**
 * Snow harness: a scripted fake SimApi. ?scenario=roll|stack|crack|collapse|melt|decor|ghost|step|ramp &t=0..1 (fast-forwards there, then holds;
 * &play=1 keeps going) &hour= &day= &cam=mid|close|macro|wide|low|face|base|side &yaw= &world=1 (real props) &wet= &r=
 * window.H.go(t) advances to t deterministically.
 */
import * as THREE from 'three';
import { SURF_H, SURF_N, SURF_W, texelDir } from '@/core/ballSurface';
import { createBus, type Ball, type DebrisChunk, type DecorInstance, type JointInfo, type PlacementPreview, type SimApi, type SnowField, type StackInfo, type WorldView } from '@/core/contracts';
import { DAYS, dayStateAt, snowKind } from '@/core/day';
import { FIELD_CELL, FIELD_RES, groundHeight } from '@/core/terrain';
import { createRenderer, type RenderExtras } from '@/render';
import { createSnowView } from '@/snow';

const Q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(Q.get(k) ?? d);
const scenario = Q.get('scenario') ?? 'stack';
const DUR: Record<string, number> = { roll: 9, stack: 6, crack: 8, collapse: 7, melt: 25, decor: 9, ghost: 6, step: 5, ramp: 6 };
const dur = num('dur', DUR[scenario]);
const config = DAYS.find((d) => d.id === (Q.get('day') ?? 'packing'))!;
const h0 = num('hour', scenario === 'melt' ? 11 : 10.5), h1 = num('hour2', scenario === 'melt' ? 17.2 : h0);
const day = dayStateAt(config, h0), bus = createBus();
const wet0 = num('wet', scenario === 'melt' ? 0.035 : 0.03);

// ── field
const N = FIELD_RES * FIELD_RES;
const field: SnowField = {
  depth: new Float32Array(N).fill(num('depth', config.snowDepth)), wetness: new Float32Array(N).fill(wet0), compaction: new Float32Array(N), dirty: { x0: 0, z0: 0, x1: FIELD_RES, z1: FIELD_RES },
  clearDirty() { this.dirty = null; },
  sample(x, z) {
    const fx = Math.min(FIELD_RES - 2, Math.max(0, (x + 24) / FIELD_CELL - 0.5)), fz = Math.min(FIELD_RES - 2, Math.max(0, (z + 24) / FIELD_CELL - 0.5));
    const i = Math.floor(fz) * FIELD_RES + Math.floor(fx), a = fx % 1, b = fz % 1, d = this.depth;
    const depth = (d[i] * (1 - a) + d[i + 1] * a) * (1 - b) + (d[i + FIELD_RES] * (1 - a) + d[i + FIELD_RES + 1] * a) * b;
    return { depth, wetness: this.wetness[i], compaction: this.compaction[i], kind: snowKind(this.wetness[i]) };
  },
};
function each(x: number, z: number, r: number, f: (k: number, d: number) => void) {
  const c = (v: number) => Math.floor((v + 24) / FIELD_CELL), n = Math.ceil(r / FIELD_CELL) + 1, cx = c(x), cz = c(z);
  for (let j = cz - n; j <= cz + n; j++) for (let i = cx - n; i <= cx + n; i++) f(j * FIELD_RES + i, Math.hypot((i + 0.5) * FIELD_CELL - 24 - x, (j + 0.5) * FIELD_CELL - 24 - z));
  const e = field.dirty, b = { x0: cx - n, z0: cz - n, x1: cx + n + 1, z1: cz + n + 1 };
  field.dirty = e ? { x0: Math.min(e.x0, b.x0), z0: Math.min(e.z0, b.z0), x1: Math.max(e.x1, b.x1), z1: Math.max(e.z1, b.z1) } : b;
}

// ── balls
const dirs = Array.from({ length: SURF_N }, (_, i) => texelDir(i % SURF_W, Math.floor(i / SURF_W), { x: 0, y: 0, z: 0 }));
const wob = (d: { x: number; y: number; z: number }, s: number) => Math.sin(d.x * 5.1 + s) * Math.cos(d.y * 4.3 + s * 2) * 0.5 + Math.sin(d.z * 7.7 + d.x * 3 + s * 3) * 0.3 + Math.sin(d.y * 11 + d.z * 9 + s) * 0.2;
let nid = 1;
const balls = new Map<number, Ball>(), stacks = new Map<number, StackInfo>(), decor = new Map<number, DecorInstance>(), debris: DebrisChunk[] = [];
function ball(r: number, x: number, y: number, z: number, o: Partial<Ball> = {}): Ball {
  const id = nid++, s = new Float32Array(SURF_N);
  for (let i = 0; i < SURF_N; i++) s[i] = 1 + 0.028 * wob(dirs[i], id * 1.7);
  const b: Ball = { id, state: 'stacked', radius: r, mass: 4.19 * r ** 3 * 380, density: 380, wetness: wet0, packing: num('pack', 0.55), roundness: 0.9, integrity: 1, crack: 0, dirt: num('dirt', 0.15), pos: { x, y, z }, quat: { x: 0, y: 0, z: 0, w: 1 }, surface: s, surfaceVersion: 1, stack: -1, index: 0, meltRate: 0, puddle: 0, ...o };
  balls.set(id, b); return b;
}
const flat = (b: Ball, y: number, k: number) => { for (let i = 0; i < SURF_N; i++) { const c = dirs[i].y * y; if (c > 0.3) b.surface[i] = Math.min(b.surface[i], k / c); } b.surfaceVersion++; };
const joint = (a: Ball, b: Ball, collar: number): JointInfo => ({ ball: b.id, pos: { x: b.pos.x, y: b.pos.y - b.radius * 0.88, z: b.pos.z }, contactRadius: b.radius * 0.5, strength: 0.7, load: 0.3, offset: 0, collar });
const ground = (x: number, z: number) => groundHeight(x, z) + field.sample(x, z).depth;
const R0 = num('r', 0.42), stack: StackInfo = { id: 1, balls: [], joints: [], height: 1.7, mass: 200, decorMass: 0, stability: 0.8, lean: { x: 0, y: 0, z: 0 }, weakest: -1, crush: 0.2, shade: 0 };
const people: Ball[] = [];
function snowman(n: number, collar = num('collar', 0.6)) {
  const rs = [R0, R0 * 0.7, R0 * 0.5]; let y = ground(0, 0) - 0.05;
  stacks.set(1, stack);
  for (let i = 0; i < n; i++) {
    y += rs[i] * (i ? 0.86 : 0.93); const b = ball(rs[i], i * 0.012, y, 0, { stack: 1, index: i }); if (i < 2) flat(b, 1, 0.92); flat(b, -1, 0.93); y += rs[i] * 0.9;
    if (i) stack.joints.push(joint(people[i - 1], b, collar)); stack.balls.push(b.id); people.push(b);
  }
  each(0, 0, R0 * 1.3, (k, d) => { if (d < R0 * 0.8) field.depth[k] *= 0.7; });
}
let did = 1;
function stick(def: string, b: Ball, dx: number, dy: number, dz: number, crown = false): DecorInstance {
  const l = Math.hypot(dx, dy, dz), n = new THREE.Vector3(dx / l, dy / l, dz / l), r = b.radius * (crown ? 0.97 : 1);
  const y = crown ? new THREE.Vector3(0, 1, 0) : n.clone(), z = new THREE.Vector3(0, crown ? 0 : 1, crown ? 1 : 0); z.addScaledVector(y, -z.dot(y)).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
  const wrap = def === 'scarf', lp = wrap ? new THREE.Vector3() : n.clone().multiplyScalar(r);
  const d: DecorInstance = { id: did++, def, ball: b.id, localPos: lp, localQuat: wrap ? new THREE.Quaternion() : q, pos: lp.clone().add(b.pos as THREE.Vector3), quat: wrap ? new THREE.Quaternion() : q.clone(), grip: 1 };
  decor.set(d.id, d); bus.emit('decorPlaced', { id: def, pos: d.pos, normal: n, points: 1 }); return d;
}
const DRESS: [string, number, number, number, number, boolean?][] = [
  ['carrot', 2, 0, 0.02, 1], ['coal', 2, -0.36, 0.32, 0.88], ['coal', 2, 0.36, 0.32, 0.88], ['pebble', 2, -0.42, -0.36, 0.82], ['pebble', 2, -0.2, -0.47, 0.85], ['pebble', 2, 0.02, -0.5, 0.86], ['pebble', 2, 0.24, -0.46, 0.85],
  ['stick', 1, 1, 0.25, 0.1], ['stick', 1, -1, 0.3, 0.05], ['button', 1, 0, 0.35, 0.93], ['button', 1, 0, -0.1, 1], ['button', 0, 0, 0.45, 0.89], ['scarf', 2, 0, 1, 0], ['tophat', 2, 0, 1, 0, true],
];
const dress = (n: number) => { while (did <= Math.min(n, DRESS.length)) { const [d, i, x, y, z, c] = DRESS[did - 1]; stick(d, people[i], x, y, z, c); } };

// ── world (props optional)
const R = (await createRenderer(document.getElementById('game') as HTMLCanvasElement)) as Awaited<ReturnType<typeof createRenderer>> & RenderExtras;
R.enableGpuTimer();
function fakeModel(def: string): THREE.Object3D {
  const g = new THREE.Group(), add = (geo: THREE.BufferGeometry, c: number, y: number, rough = 0.6) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: rough })); m.position.y = y; g.add(m); };
  if (def === 'carrot') add(new THREE.ConeGeometry(0.029, 0.24, 20), 0xf2742e, 0.06);
  else if (def === 'stick') add(new THREE.CylinderGeometry(0.008, 0.016, 0.7, 8), 0x4a2d20, 0.2);
  else if (def === 'tophat') { add(new THREE.CylinderGeometry(0.13, 0.12, 0.2, 40), 0x1c1a22, 0.1); add(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 40), 0x1c1a22, 0.005); }
  else if (def === 'scarf') { const m = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 16, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2442e, roughness: 0.95 })); m.position.y = -0.16; g.add(m); }
  else add(new THREE.SphereGeometry(def === 'pebble' ? 0.02 : 0.028, 20, 14).scale(1, 0.6, 1), def === 'button' ? 0x0f5c55 : def === 'pebble' ? 0x77727c : 0x17151b, 0.006, 0.45);
  return g;
}
const plankMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 2.2).translate(0, 0, 1.1), new THREE.MeshStandardMaterial({ color: 0x9a6a45, roughness: 0.7 })); plankMesh.castShadow = plankMesh.receiveShadow = true;
let world: WorldView = { update() {}, decorModel: fakeModel, plank: plankMesh };
if (Q.has('world')) {
  const mods = import.meta.glob('../src/world/index.ts'), load = mods['../src/world/index.ts'];
  if (load) world = await ((await load()) as { createWorld: (r: typeof R) => Promise<WorldView> }).createWorld(R);
}
const before = new Set(R.scene.children);
const snow = await createSnowView(R, world, bus);
Object.assign(window, { SNOW0: before });
// ?scenario=real&at=seconds : the real sim driven by its test bot, builds then a timelapse; stops at `at` or at &until=hour
if (scenario === 'real') {
  const fit = () => R.resize(innerWidth, innerHeight, 1); fit(); addEventListener('resize', fit);
  const { Bot } = await import('../src/sim/bot'), { createSim } = await import('../src/sim'), rs = await createSim(bus), bot = new Bot(rs, config, bus), step = bot.step.bind(bot), at = num('at', 1e9);
  const from = num('from', Q.has('at') ? at - 14 : 75); let fl = 0;
  bot.hour = num('hour', config.startHour);
  const see = () => { Object.assign(day, bot.day); snow.update(1 / 60, rs, day); world.update(1 / 60, day, rs.player.pos); if (fl++ % 30 === 0) R.update(0, day, rs.field, rs.player.pos); };
  bot.step = (dt, rate) => { step(dt, rate); if (bot.t > from) see(); if (bot.t > at || (Q.get('stop') === 'ramp' && [...rs.balls.values()].some((q) => q.state === 'ramp') && rs.driveRamp(0, 0).progress > 0.5) || (Q.get('stop') === 'place' && bot.count('stacked') > 0)) throw new Error('stop'); };
  try {
    const b = bot.build({ r: [R0, R0 * 0.72, R0 * 0.52], pats: num('pats', 14), flat: true, collar: 6, dress: true }); console.log('[dev] built at t', bot.t.toFixed(1), 'hour', bot.hour.toFixed(2), 'ramp/place', JSON.stringify(b.places.map((p) => typeof p)));
    if (Q.has('until')) { bot.timelapse(num('until', 16), 3.3, () => false); }
  } catch (e) { if ((e as Error).message !== 'stop') console.log('[dev] bot', String(e)); }
  if (!Q.has('at') && !Q.has('stop')) for (let i = 0; i < 90; i++) bot.step(1 / 60, 1);
  const big = [...rs.balls.values()].sort((a, b) => b.radius - a.radius)[0], foc = Q.has('last') ? [...rs.balls.values()].at(-1)! : big;
  const draw2 = () => { const [d, h, ty, y0] = realCam, y = num('yaw', y0), p = foc.pos, gy = groundHeight(p.x, p.z); R.camera.position.set(p.x + Math.sin(y) * d, gy + h, p.z + Math.cos(y) * d); R.camera.lookAt(p.x, gy + ty, p.z); R.update(0.016, day, rs.field, p); R.render(0.016); };
  const realCam: number[] = [num('dist', 3.2), num('h', 1.3), num('ty', 0.75), 0.4];
  const loop = () => { requestAnimationFrame(loop); if (!Q.has('freeze')) { step(1 / 60, 1); see(); } draw2(); }; loop();
  Object.assign(window, { H: { R, rs, bot, snow, tick: (n: number, hours = 0) => { for (let i = 0; i < n; i++) { if (hours) bot.hour += hours; step(1 / 60, 1); see(); } draw2(); }, set: (a: number[]) => { a.forEach((v, i) => { realCam[i] = v; }); }, stats: () => ({ gpu: +R.gpuMs.toFixed(2), calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles }) } });
  await new Promise(() => undefined);
}

// ── scenario script; called with t in seconds
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fired = new Set<string>(), once = (k: string, f: () => void) => { if (!fired.has(k)) { fired.add(k); f(); } };
const player = { pos: { x: 0, y: 0, z: 2 }, vel: { x: 0, y: 0, z: 0 }, yaw: Math.PI, grounded: true, snowDepth: 0.2 };
let ghost: PlacementPreview | null = null; const qa = new THREE.Quaternion(), ax = new THREE.Vector3(), focus = new THREE.Vector3(0, 0.7, 0);
const base0 = new Map<number, { s: Float32Array; r: number; x: number; y: number }>();

function meltStep(t: number, dt: number) {
  const k = t / dur, sun = new THREE.Vector3(day.sunDir.x, day.sunDir.y, day.sunDir.z), m = smooth(0.08, 1, k);
  let y = -1;
  people.forEach((b, i) => {
    if (!base0.has(b.id)) base0.set(b.id, { s: b.surface.slice(), r: b.radius, x: b.pos.x, y: b.pos.y });
    const o = base0.get(b.id)!;
    b.meltRate = smooth(0.05, 0.4, k) * (0.6 + 0.4 * day.sunPower); b.wetness = wet0 + 0.14 * smooth(0.02, 0.85, k);
    b.radius = o.r * (1 - m * (0.24 + 0.1 * i));
    for (let j = 0; j < SURF_N; j++) {
      const d = dirs[j], face = Math.max(0, d.x * sun.x + d.y * sun.y + d.z * sun.z);
      b.surface[j] += (o.s[j] * (1 - m * 0.10 * face - m * 0.035 * (wob(d, i * 5 + 9) + 0.4)) - b.surface[j]) * Math.min(1, dt * 2);
    }
    b.surfaceVersion++; b.puddle = i === 0 ? 0.75 * smooth(0.12, 1, k) : 0;
    const lo = people[i - 1]; y = lo ? lo.pos.y + lo.radius * 0.9 + b.radius * 0.86 : o.y - (o.r - b.radius) * 0.93;
    const lean = i * i * 0.022 * smooth(0.3, 1, k); b.pos.y = y; b.pos.x = o.x + sun.x * lean * 0.6; b.pos.z = lean;
    ax.set(1, 0, 0); qa.setFromAxisAngle(ax, i * 0.10 * smooth(0.35, 1, k)); b.quat = { x: qa.x, y: qa.y, z: qa.z, w: qa.w };
    if (lo) { const J = stack.joints[i - 1]; J.pos = { x: b.pos.x, y: b.pos.y - b.radius * 0.88, z: b.pos.z }; J.contactRadius = b.radius * (0.5 - 0.18 * m); }
  });
  for (const d of decor.values()) {
    const b = balls.get(d.ball)!; qa.set(b.quat.x, b.quat.y, b.quat.z, b.quat.w); const lp = d.localPos as THREE.Vector3;
    if (lp.lengthSq() > 1e-4) lp.setLength(b.radius * (d.def === 'tophat' ? 0.97 : 1) * surfAt(b, lp));
    (d.pos as THREE.Vector3).copy(lp).applyQuaternion(qa).add(b.pos as THREE.Vector3); (d.quat as THREE.Quaternion).copy(qa).multiply(d.localQuat as THREE.Quaternion);
    d.grip = 1 - smooth(0.35 + (d.id % 5) * 0.08, 1.1, k);
  }
  for (const [j, at] of [0.32, 0.5, 0.62, 0.78].entries()) if (k > at) once('slab' + j, () => { const b = people[[1, 0, 2, 0][j]], a = j * 1.3 + 0.7; bus.emit('slump', { ball: b.id, pos: { x: b.pos.x + Math.cos(a) * b.radius * 0.8, y: b.pos.y + b.radius * 0.5, z: b.pos.z + Math.sin(a) * b.radius * 0.8 } }); });
  each(0, 0, 1.6, (i, d) => { field.wetness[i] = Math.max(field.wetness[i], wet0 + 0.12 * smooth(1.5, 0.3, d) * smooth(0.1, 0.8, k)); field.depth[i] = Math.min(field.depth[i], config.snowDepth * (1 - 0.75 * smooth(0.1, 1, k) * smooth(1.4, 0.4, d))); });
}
function surfAt(b: Ball, d: THREE.Vector3) { const l = d.length(), u = Math.floor((Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5) * SURF_W) % SURF_W, v = Math.min(SURF_H - 1, Math.floor(Math.acos(d.y / l) / Math.PI * SURF_H)); return b.surface[v * SURF_W + u]; }

const S: Record<string, (t: number, dt: number) => void> = {
  roll(t, dt) {
    once('i', () => { const b = ball(0.12, -2.2, 0.2, 0.6, { state: 'pushed', packing: 0.12, dirt: 0 }); people.push(b); bus.emit('ballCreated', { ball: b.id, pos: b.pos }); });
    const b = people[0], go = smooth(0.6, 1.2, t) * (1 - smooth(dur - 0.8, dur - 0.2, t)), a = -0.1 + 0.9 * Math.sin(t * 0.7), v = 0.85 * go;
    const dx = Math.cos(a) * v * dt, dz = Math.sin(a) * v * dt; b.pos.x += dx; b.pos.z += dz;
    if (v > 0.01) {
      b.radius += 0.045 * dt * go * num('grow', 1); ax.set(Math.sin(a), 0, -Math.cos(a)); qa.setFromAxisAngle(ax, v * dt / b.radius);
      const q = new THREE.Quaternion(b.quat.x, b.quat.y, b.quat.z, b.quat.w).premultiply(qa).normalize(); b.quat = { x: q.x, y: q.y, z: q.z, w: q.w };
      const c = new THREE.Vector3(0, -1, 0).applyQuaternion(q.clone().invert());
      for (let i = 0; i < SURF_N; i++) { const d = dirs[i], e = d.x * c.x + d.y * c.y + d.z * c.z; b.surface[i] += ((e > 0.75 ? 1.03 + 0.05 * wob(d, t * 0.6) : 1) - b.surface[i]) * dt * (e > 0.75 ? 6 : 0.25); }
      b.surfaceVersion++; b.mass = 4.19 * b.radius ** 3 * 300; b.dirt = Math.min(num('dirt', 0.35), b.dirt + dt * 0.05);
      each(b.pos.x, b.pos.z, b.radius, (k, d) => { if (d < b.radius * 0.6) field.depth[k] = Math.min(field.depth[k], 0.015 + 0.05 * (d / b.radius) ** 2); else if (d < b.radius) field.depth[k] = Math.min(config.snowDepth * 1.25, field.depth[k] + 0.04 * dt); });
      bus.emit('ballGrew', { ball: b.id, radius: b.radius, mass: b.mass, pos: b.pos });
    }
    b.pos.y = groundHeight(b.pos.x, b.pos.z) + 0.03 + b.radius * 0.97; focus.set(b.pos.x, 0.35, b.pos.z); player.pos.x = b.pos.x - 0.6;
  },
  stack(t) {
    once('i', () => snowman(1));
    const drop = (i: number, at: number, r: number) => {
      const lo = people[i - 1]; if (t < at - 1.2) return;
      once('c' + i, () => { people.push(ball(r, 1.1, 0.5, 0.4, { state: 'carried' })); bus.emit('liftStart', { mass: 15, effort: 0.5 }); });
      const b = people[i], Y = lo.pos.y + lo.radius * 0.9 + r * 0.87, k = smooth(at - 1.1, at - 0.25, t);
      if (t < at) { b.pos.x = 1.1 * (1 - k); b.pos.z = 0.4 * (1 - k); b.pos.y = 0.45 + (Y + 0.14 - 0.45) * smooth(at - 1.2, at - 0.5, t) - 0.14 * Math.pow(smooth(at - 0.12, at, t), 2); return; }
      once('s' + i, () => { b.state = 'stacked'; b.stack = 1; b.index = i; b.pos.x = 0.012 * i; b.pos.z = 0; b.pos.y = Y; flat(b, -1, 0.93); flat(lo, 1, 0.92); stack.balls.push(b.id); stack.joints.push(joint(lo, b, 0.1)); bus.emit('stacked', { ball: b.id, index: i, pos: stack.joints[i - 1].pos, offset: 0 }); bus.emit('impact', { pos: stack.joints[i - 1].pos, strength: 0.1, surface: 'snow' }); });
      stack.joints[i - 1].collar = 0.1 + 0.8 * smooth(at + 0.8, at + 1.6, t);
    };
    drop(1, 1.6, R0 * 0.7); if (t > 2.6) drop(2, 4.2, R0 * 0.5);
  },
  crack(t) {
    once('i', () => { snowman(3); people[1].packing = 0.3; });
    const k = smooth(0.5, dur, t); people[1].crack = k; people[0].crack = smooth(dur * 0.5, dur, t) * 0.6;
    for (const [i, a] of [0.12, 0.35, 0.6, 0.85].entries()) if (k > a) once('k' + i, () => { const b = people[1]; bus.emit('crack', { ball: b.id, pos: { x: b.pos.x + [0.2, -0.1, 0.25, 0][i], y: b.pos.y - 0.05, z: b.pos.z + b.radius * 0.9 }, severity: a }); });
  },
  collapse(t, dt) {
    once('i', () => { snowman(3); dress(6); });
    people[0]; if (t < 1.2) people[1].crack = t / 1.2;
    if (t >= 1.2) once('boom', () => {
      for (const b of people.slice(1)) {
        balls.delete(b.id); bus.emit('ballBroke', { ball: b.id, pos: b.pos, radius: b.radius, reason: 'drop' });
        for (let i = 0; i < 16; i++) { const p = new THREE.Vector3().randomDirection().multiplyScalar(b.radius * 0.6); debris.push({ pos: { x: b.pos.x + p.x, y: b.pos.y + p.y, z: b.pos.z + p.z }, quat: new THREE.Quaternion().random(), radius: b.radius * (0.14 + Math.random() ** 2 * 0.36), life: 99, wetness: wet0, v: p.multiplyScalar(5).setY(p.y * 3 + 0.6), w: new THREE.Vector3().randomDirection().multiplyScalar(6) } as DebrisChunk); }
      }
      for (const d of [...decor.values()]) decor.delete(d.id);
      stack.balls.length = 1; stack.joints.length = 0; bus.emit('collapse', { pos: people[1].pos, mass: 70, ballsLost: 2 });
    });
    for (const c of debris as (DebrisChunk & { v: THREE.Vector3; w: THREE.Vector3 })[]) {
      c.v.y -= 9.8 * dt; c.pos.x += c.v.x * dt; c.pos.y += c.v.y * dt; c.pos.z += c.v.z * dt;
      const d = Math.hypot(c.pos.x, c.pos.z), top = d < R0 ? people[0].pos.y + Math.sqrt(R0 * R0 - d * d) : 0, f = Math.max(top, ground(c.pos.x, c.pos.z)) + c.radius * 0.55;
      if (c.pos.y < f) { c.pos.y = f; c.v.y *= -0.12; if (top > 0) { c.v.x += c.pos.x * 6 * dt; c.v.z += c.pos.z * 6 * dt; } else { c.v.x *= 0.86; c.v.z *= 0.86; c.w.multiplyScalar(0.86); } }
      const l = c.w.length(); if (l > 0.01) (c.quat as THREE.Quaternion).premultiply(qa.setFromAxisAngle(ax.copy(c.w).divideScalar(l), l * dt));
    }
  },
  melt(t, dt) { once('i', () => { snowman(3); if (!Q.has('nude')) dress(99); }); meltStep(t, dt); },
  decor(t) { once('i', () => snowman(3)); dress(Math.floor(t / 0.55)); },
  ghost(t) {
    once('i', () => { snowman(2); });
    const o = Math.abs(Math.sin(t * 1.05)) * 0.2, b = people[1]; ghost = { valid: true, reason: '', stack: 1, pos: { x: b.pos.x + o, y: b.pos.y + b.radius * 0.9 + 0.2 - o * 0.25, z: 0 }, offset: o, predictedStability: 1 - o * 4.7, bond: 0.5 };
    snow.setGhost(ghost, R0 * 0.5); snow.highlight(people[0].id);
  },
  step(t) {
    const n = Math.floor(t / 0.36); once('f' + n, () => { const p = { x: -1.5 + n * 0.42, y: 0, z: 0.8 + (n % 2) * 0.2 }; player.yaw = Math.PI / 2; each(p.x, p.z, 0.14, (k, d) => { if (d < 0.12) { field.depth[k] *= 0.5; field.compaction[k] = 0.8; } }); bus.emit('footstep', { pos: p, foot: n % 2 ? 'L' : 'R', depth: 0.16, speed: 2.4, surface: 'snow' }); });
    if (t > 2) once('sc', () => bus.emit('scoop', { pos: { x: 0.3, y: 0.18, z: 0 } }));
    if (t > 3) once('pk', () => bus.emit('decorPicked', { id: 'stick', pos: { x: -0.4, y: 0.2, z: 0 } }));
  },
  ramp(t) {
    once('i', () => { snowman(1); people.push(ball(0.4, 0, 0.5, 2.4, { state: 'ramp' })); });
    const b = people[1], k = smooth(0.5, dur, t), top = people[0].pos.y + R0 * 0.9; b.pos.z = 2 - 1.9 * k; b.pos.x = 0; b.pos.y = 0.16 + (top - 0.16) * k + 0.43; const q = qa.setFromAxisAngle(ax.set(1, 0, 0), -k * 5); b.quat = { x: q.x, y: q.y, z: q.z, w: q.w };
  },
};

// ── camera
const cams: Record<string, [number, number, number, number, number]> = {   // distance, height, target y, yaw, fov
  wide: [5.5, 1.7, 0.7, 0.35, 42], mid: [3.1, 1.15, 0.78, 0.35, 42], close: [1.5, 1.35, 1.15, 0.3, 42], macro: [0.75, 1.1, 0.98, 0.4, 42], low: [2.3, 0.4, 0.55, 0.5, 42],
  face: [1.15, 1.48, 1.42, 0.25, 40], base: [1.7, 0.75, 0.22, 0.45, 42], side: [3, 1.1, 0.75, 1.4, 42], back: [3, 1.1, 0.8, 3.6, 42], joint: [1.1, 1.0, 0.95, 0.5, 40],
};
let c = cams[Q.get('cam') ?? 'mid'], yaw = num('yaw', c[3]), dist = num('dist', c[0]);
const cam = (n: string, y?: number, d?: number) => { c = cams[n]; yaw = y ?? c[3]; dist = d ?? c[0]; for (let i = 0; i < 3; i++) draw(0.016); };
const resize = () => R.resize(innerWidth, innerHeight, 1); resize(); addEventListener('resize', resize);
if (Q.has('dof')) R.setFocus(dist, num('dof', 0.5));

let clock = 0; const sim = { field, balls, stacks, decor, debris, player } as unknown as SimApi;
function advance(dt: number, script = true) {
  if (script) { clock += dt; dayStateAt(config, h0 + (h1 - h0) * Math.min(1, clock / dur), day); S[scenario](clock, dt); }
  snow.update(dt, sim, day);
}
const cpu = { snow: 0 };
function draw(dt: number) {
  R.camera.fov = c[4]; R.camera.updateProjectionMatrix();
  R.camera.position.set(focus.x + Math.sin(yaw) * dist, c[1], focus.z + Math.cos(yaw) * dist); const hd = c === cams.face && people[2] ? people[2].pos : null; if (hd) R.camera.position.y = hd.y + 0.08; R.camera.lookAt(hd ? hd.x : focus.x, hd ? hd.y : scenario === 'roll' ? 0.35 : c[2], hd ? hd.z : focus.z);
  world.update(dt, day, player.pos); R.update(dt, day, field, focus); R.render(dt);
}
const go = (t: number) => { const T = t * dur; while (clock < T - 1e-6) advance(Math.min(1 / 40, T - clock)); };
go(num('t', 0)); let last = performance.now();
const play = Q.has('play');
function tick(now: number) {
  requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const a = performance.now(); advance(dt * num('speed', 1), play && clock < dur); cpu.snow = cpu.snow * 0.95 + (performance.now() - a) * 0.05; draw(dt);
}
draw(0.016);
if (Q.has('freeze')) Object.assign(window, { ready: true }); else requestAnimationFrame(tick);
Object.assign(window, { H: { cam, R, THREE, snow, sim, bus, go: (t: number) => { go(t); draw(0.016); draw(0.016); return clock; }, draw, stats: () => ({ gpu: +R.gpuMs.toFixed(2), snowCpu: +cpu.snow.toFixed(2), calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles }) } });
