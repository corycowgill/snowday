/**
 * Plain debug view of the simulation. WASD walk/steer, Shift run, Space start or hold to push, E lift / place / set down,
 * F pat, Q flatten, G pack joint, C shave, R plank (hold W), T fast clock, 1-3 day, B instant build, K knock.
 */
import * as THREE from 'three';
import { SURF_H, SURF_W, sampleSurface } from '../src/core/ballSurface';
import { createBus, type Ball, type PlacementPreview } from '../src/core/contracts';
import { DAYS, dayStateAt } from '../src/core/day';
import { LAYOUT } from '../src/core/layout';
import { groundHeight } from '../src/core/terrain';
import { createSim } from '../src/sim/index';

const canvas = document.querySelector('canvas') ?? document.body.appendChild(document.createElement('canvas'));
const r = new THREE.WebGLRenderer({ canvas, antialias: true }); r.shadowMap.enabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#aebfe0'); const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
const sun = new THREE.DirectionalLight('#fff0dc', 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target, new THREE.HemisphereLight('#c8d4ff', '#8a86a8', 1.2));
const bus = createBus(), sim = await createSim(bus); let day = DAYS[+(new URLSearchParams(location.search).get('day') ?? 0)], hour = day.startHour, fast = false; sim.reset(day);
const notes: string[] = []; for (const k of ['crack', 'collapse', 'ballBroke', 'jointBroke', 'stacked', 'decorFell', 'slump'] as const) bus.on(k, (e) => { notes.push(`${hour.toFixed(2)} ${k} ${JSON.stringify(e).slice(0, 90)}`); if (notes.length > 7) notes.shift(); });

// ground: 24 m window following the kid, coloured by what is left
const GN = 256, SPAN = 24, ground = new THREE.PlaneGeometry(SPAN, SPAN, GN, GN).rotateX(-Math.PI / 2); ground.setAttribute('color', new THREE.BufferAttribute(new Float32Array((GN + 1) ** 2 * 3), 3));
const gm = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })); gm.receiveShadow = true; gm.frustumCulled = false; scene.add(gm);
const cs = new THREE.Color('#f4efe9'), cg = new THREE.Color('#6d7a3c'), cw = new THREE.Color('#9fb6d8'), tc = new THREE.Color();
function drawGround(cx: number, cz: number) {
  const p = ground.attributes.position as THREE.BufferAttribute, c = ground.attributes.color as THREE.BufferAttribute, st = SPAN / GN, ox = Math.round(cx / st) * st, oz = Math.round(cz / st) * st;
  for (let j = 0, i = 0; j <= GN; j++) for (let k = 0; k <= GN; k++, i++) {
    const x = ox - SPAN / 2 + k * st, z = oz - SPAN / 2 + j * st, s = sim.field.sample(x, z); p.setXYZ(i, x, groundHeight(x, z) + s.depth, z);
    tc.copy(cg).lerp(cs, Math.min(1, s.depth / 0.05)).lerp(cw, Math.min(0.7, s.wetness * 5)).multiplyScalar(1 - 0.18 * s.compaction); c.setXYZ(i, tc.r, tc.g, tc.b);
  }
  p.needsUpdate = c.needsUpdate = true; ground.computeVertexNormals(); sim.field.clearDirty();
}
for (const o of LAYOUT) if (o.collider) {
  const c = o.collider, g = c.kind === 'box' ? new THREE.BoxGeometry(c.hx * 2, c.hy * 2, c.hz * 2) : new THREE.CylinderGeometry(c.r, c.r, c.h, 16), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#5a6e78' }));
  m.position.set(o.x, groundHeight(o.x, o.z) + (c.kind === 'box' ? c.hy : c.h / 2), o.z); m.rotation.y = o.rot; m.castShadow = true; scene.add(m);
}
const kid = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.72, 6, 16).translate(0, 0.56, 0), new THREE.MeshStandardMaterial({ color: '#ffb000' })), nose = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.2).translate(0, 0.92, 0.2), new THREE.MeshStandardMaterial({ color: '#f2442e' })); kid.add(nose); kid.castShadow = true; scene.add(kid);
const plank = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 2.2).translate(0, -0.03, 1.1), new THREE.MeshStandardMaterial({ color: '#8a5a3a' })); plank.castShadow = true; scene.add(plank);
const ghost = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: '#40ff90', transparent: true, opacity: 0.3 })); scene.add(ghost);

interface BV { m: THREE.Mesh; v: number }
const views = new Map<number, BV>(), decor = new Map<number, THREE.Mesh>(), bits: THREE.Mesh[] = [], sg = new THREE.SphereGeometry(1, SURF_W, SURF_H), bitG = new THREE.IcosahedronGeometry(1, 1), bitM = new THREE.MeshStandardMaterial({ color: '#f4efe9' });
function drawBall(b: Ball) {
  let v = views.get(b.id); if (!v) { const m = new THREE.Mesh(sg.clone(), new THREE.MeshStandardMaterial({ roughness: 0.85 })); m.castShadow = m.receiveShadow = true; scene.add(m); views.set(b.id, (v = { m, v: -1 })); }
  if (v.v !== b.surfaceVersion) {
    v.v = b.surfaceVersion; const p = v.m.geometry.attributes.position as THREE.BufferAttribute, n = sg.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const s = sampleSurface(b.surface, n.getX(i), n.getY(i), n.getZ(i)); p.setXYZ(i, n.getX(i) * s, n.getY(i) * s, n.getZ(i) * s); } p.needsUpdate = true; v.m.geometry.computeVertexNormals();
  }
  v.m.position.copy(b.pos as THREE.Vector3); v.m.quaternion.copy(b.quat as THREE.Quaternion); v.m.scale.setScalar(b.radius);
  (v.m.material as THREE.MeshStandardMaterial).color.set('#f7f2ec').lerp(tc.set('#ff5040'), b.crack * 0.7).lerp(tc.set('#86a4d6'), Math.min(0.6, b.wetness * 4)).lerp(tc.set('#6d6a3c'), b.dirt * 0.5);
}
const keys = new Set<string>(); let ramping = false, lifting = -1, pv: PlacementPreview | null = null;
const near = () => { let best: Ball | null = null, d = 1.6; const P = sim.player.pos; for (const b of sim.balls.values()) { const e = Math.hypot(b.pos.x - P.x, b.pos.z - P.z) - b.radius; if (e < d && b.index === (sim.stacks.get(b.stack)?.balls.length ?? 1) - 1) { d = e; best = b; } } return best; };
const held = () => [...sim.balls.values()].find((b) => b.state === 'carried') ?? null, ahead = (d: number) => ({ x: sim.player.pos.x + Math.sin(sim.player.yaw) * d, z: sim.player.pos.z + Math.cos(sim.player.yaw) * d });
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space') sim.endPush(); });
addEventListener('keydown', (e) => {
  if (e.repeat) return; keys.add(e.code); const b = near(), h = held(), a = ahead(0.5);
  if (e.code === 'Space' && !h) { const id = b?.id ?? sim.startBall(a.x, a.z).ball?.id; if (id) sim.beginPush(id); else notes.push(sim.startBall(a.x, a.z).reason); }
  if (e.code === 'KeyE') { if (h) { if (!pv || !sim.place(pv)) sim.drop(true); lifting = -1; } else if (b && sim.liftInfo(b.id, 1).kind !== 'impossible') { sim.beginCarry(b.id); lifting = 0; } }
  if (e.code === 'KeyF' && b) for (let i = 0; i < 4; i++) { const t = Math.random() * 6.28; sim.pat(b.id, { x: b.pos.x + Math.cos(t), y: b.pos.y + Math.random(), z: b.pos.z + Math.sin(t) }, 1); }
  if (e.code === 'KeyQ' && b) sim.flattenTop(b.id, 0.5); if (e.code === 'KeyC' && b) sim.shave(b.id, 3);
  if (e.code === 'KeyG' && b) { const s = sim.stacks.get(b.stack); s?.joints.forEach((j, i) => sim.packJoint(s.id, i, j.pos, 0.45)); }
  if (e.code === 'KeyT') fast = !fast; if (e.code === 'KeyR') { if (ramping) { sim.cancelRamp(); ramping = false; } else { const u = h ?? b, s = u && [...sim.stacks.values()].filter((q) => !q.balls.includes(u.id)).sort((p, q) => q.mass - p.mass)[0]; if (u && s) ramping = sim.beginRamp(u.id, s.id); } }
  if (e.code === 'KeyB') build(); if (e.code.startsWith('Digit') && DAYS[+e.code[5] - 1]) { day = DAYS[+e.code[5] - 1]; hour = day.startHour; sim.reset(day); }
});
function build(off = 0.02) { // quick snowman in front of the kid
  const P = sim.player.pos, x = P.x, z = P.z - 1.6, ids: number[] = [];
  for (const [i, q] of [0.42, 0.3, 0.21].entries()) { const { ball } = sim.startBall(x + i * 1.6, z); if (!ball) return; sim.teleportPlayer(x + i * 1.6, z + 0.6, Math.PI); sim.beginPush(ball.id); for (let k = 0; ball.radius < q && k < 6000; k++) { const a = k * 0.013; sim.push(Math.cos(a * 1.3), Math.sin(a), 1); step(1 / 60); } sim.push(0, 0, 0); for (let k = 0; k < 60; k++) step(1 / 60); sim.endPush(); for (let k = 0; k < 60; k++) step(1 / 60); ids.push(ball.id); for (let k = 0; k < 40; k++) sim.pat(ids[i], { x: ball.pos.x + Math.cos(k * 2.4), y: ball.pos.y + Math.sin(k), z: ball.pos.z + Math.sin(k * 2.4) }, 1); sim.flattenTop(ball.id, i < 2 ? 1 : 0); }
  const top = () => sim.balls.get(sim.stacks.get(ids[0])!.balls.at(-1)!)!;
  for (const i of [1, 2]) { const b = sim.balls.get(ids[i])!; sim.teleportPlayer(b.pos.x, b.pos.z + b.radius + 0.6, Math.PI); sim.beginCarry(b.id); sim.setLift(1); const t = top(); sim.teleportPlayer(t.pos.x, t.pos.z + t.radius + b.radius + 0.5, Math.PI); for (let k = 0; k < 30; k++) step(1 / 60); if (!sim.place(sim.preview(t.pos.x + off * i, t.pos.z))) sim.drop(true); for (let k = 0; k < 30; k++) step(1 / 60); sim.packJoint(ids[0], i - 1, t.pos, 0.6); }
  const stick = (def: string, b: Ball, x: number, y: number, z: number) => { const l = Math.hypot(x, y, z), hit = sim.raycastSnow({ x: b.pos.x + (x / l) * 2, y: b.pos.y + (y / l) * 2, z: b.pos.z + (z / l) * 2 }, { x: -x, y: -y, z: -z }, 4); if (hit) sim.attachDecor(def, b.id, hit.point, hit.normal, 0); };
  const h = top(), m = sim.balls.get(ids[1])!, bs = sim.balls.get(ids[0])!; stick('tophat', h, 0, 1, 0); stick('carrot', h, 0, 0, 1); stick('coal', h, 0.35, 0.35, 1); stick('coal', h, -0.35, 0.35, 1); stick('stick', m, 1, 0.3, 0); stick('stick', m, -1, 0.3, 0); stick('mitten', m, 1, 0.3, 0); stick('button', m, 0, 0.2, 1); stick('bowtie', h, 0, -0.6, 1); stick('boots', bs, 0, -0.3, 1);
}
const D = dayStateAt(day, hour); let worst = 0, avg = 0;
function step(dt: number) { hour += (dt * (day.endHour - day.startHour) * (fast ? 14 : 1)) / day.durationSec; const t = performance.now(); sim.step(dt, dayStateAt(day, hour, D)); const e = performance.now() - t; avg += (e - avg) * 0.02; worst = Math.max(worst * 0.995, e); }
const look = new THREE.Vector3(0, 0.6, 3); let last = performance.now(), frame = 0;
const hud = document.createElement('canvas'); hud.width = 1024; hud.height = 512; const hc = hud.getContext('2d')!, ht = new THREE.CanvasTexture(hud), hs = new THREE.Scene(), ho = new THREE.OrthographicCamera(0, 1, 1, 0), hm = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), new THREE.MeshBasicMaterial({ map: ht, transparent: true })); hs.add(hm);
function loop(now: number) {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now; frame++;
  const w = innerWidth, h = innerHeight; if (r.domElement.width !== w || r.domElement.height !== h) { r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  const mx = +keys.has('KeyD') - +keys.has('KeyA'), mz = +keys.has('KeyS') - +keys.has('KeyW'), l = Math.hypot(mx, mz) || 1, sp = keys.has('ShiftLeft') ? 4.2 : 2.4;
  sim.movePlayer((mx / l) * sp, (mz / l) * sp); sim.push(mx / l, mz / l, 1); if (lifting >= 0) sim.setLift((lifting = Math.min(1, lifting + dt * 2)));
  let rp = null; if (ramping) { rp = sim.driveRamp(-mz, dt); if (rp.done) ramping = false; } step(dt);
  const P = sim.player.pos; look.lerp(tc2.set(P.x, P.y + 0.5, P.z), 1 - Math.exp(-dt * 5)); cam.position.set(look.x, look.y + 2.4, look.z + 4.6); cam.lookAt(look); const V = (window as unknown as { view?: number[] }).view; if (V) { cam.position.set(V[0], V[1], V[2]); cam.lookAt(V[3], V[4], V[5]); }
  sun.target.position.copy(look); sun.position.copy(look).addScaledVector(D.sunDir as THREE.Vector3, 20); kid.position.copy(P as THREE.Vector3); kid.rotation.y = sim.player.yaw; if (frame % 3 === 1) drawGround(look.x, look.z);
  for (const b of sim.balls.values()) drawBall(b); for (const [id, v] of views) if (!sim.balls.has(id)) { scene.remove(v.m); views.delete(id); }
  for (const d of sim.decor.values()) { let m = decor.get(d.id); if (!m) { const len = { stick: 0.55, carrot: 0.16, tophat: 0.2, broom: 0.9, umbrella: 0.8, boots: 0.16 }[d.def] ?? 0.04, k = d.def === 'tophat' ? 0.13 : d.def === 'boots' ? 0.08 : d.def === 'stick' ? 0.014 : 0.026; m = new THREE.Mesh(new THREE.CylinderGeometry(d.def === 'carrot' ? 0.004 : k, k, len, 14).translate(0, len / 2, 0), new THREE.MeshStandardMaterial({ color: { carrot: '#ff7a1a', stick: '#6b3f2e', boots: '#f2c02e', mitten: '#f2442e', bowtie: '#f2442e' }[d.def] ?? '#221c2c' })); m.add(new THREE.AxesHelper(0.12)); m.castShadow = true; scene.add(m); decor.set(d.id, m); } m.position.copy(d.pos as THREE.Vector3); m.quaternion.copy(d.quat as THREE.Quaternion); }
  for (const [id, m] of decor) if (!sim.decor.has(id)) { scene.remove(m); decor.delete(id); }
  while (bits.length < sim.debris.length) { const m = new THREE.Mesh(bitG, bitM); m.castShadow = true; scene.add(m); bits.push(m); } bits.forEach((m, i) => { const d = sim.debris[i]; m.visible = !!d; if (d) { m.position.copy(d.pos as THREE.Vector3); m.quaternion.copy(d.quat as THREE.Quaternion); m.scale.setScalar(d.radius * Math.min(1, d.life)); } });
  const c = held(); ghost.visible = !!c; if (c) { const a = ahead(c.radius + 0.5); pv = sim.preview(a.x, a.z); ghost.position.copy(pv.pos as THREE.Vector3); ghost.scale.setScalar(c.radius * 1.02); (ghost.material as THREE.MeshBasicMaterial).color.setHSL(pv.valid ? pv.predictedStability * 0.35 : 0, 1, 0.5); } else pv = null;
  plank.visible = !!rp && !rp.done; if (rp) { plank.position.copy(rp.from as THREE.Vector3); plank.lookAt(rp.to as unknown as THREE.Vector3); }
  if (frame % 6 === 0) {
    hc.clearRect(0, 0, 1024, 512); hc.fillStyle = '#2b1b4acc'; hc.fillRect(0, 0, 1024, 512); hc.fillStyle = '#fff'; hc.font = '22px monospace'; let y = 28; const t = (s: string) => { hc.fillText(s, 12, y); y += 26; };
    t(`${day.name} ${hour.toFixed(2)}h T ${D.airTemp.toFixed(1)} sun ${D.sunPower.toFixed(2)}  step ${avg.toFixed(2)} ms (peak ${worst.toFixed(1)})`); const f = sim.field.sample(P.x, P.z); t(`snow ${(f.depth * 100).toFixed(0)} cm wet ${(f.wetness * 100).toFixed(1)}% ${f.kind}  v ${Math.hypot(sim.player.vel.x, sim.player.vel.z).toFixed(2)}`);
    for (const b of [...sim.balls.values()].slice(0, 5)) t(`#${b.id} ${b.state} r ${b.radius.toFixed(3)} m ${b.mass.toFixed(1)} rho ${b.density.toFixed(0)} wet ${(b.wetness * 100).toFixed(1)} pk ${b.packing.toFixed(2)} rd ${b.roundness.toFixed(2)} cr ${b.crack.toFixed(2)}`);
    for (const s of sim.stacks.values()) if (s.balls.length > 1) t(`stack ${s.balls} h ${s.height.toFixed(2)} stab ${s.stability.toFixed(2)} crush ${s.crush.toFixed(2)} ` + s.joints.map((j) => `L${j.load.toFixed(2)} S${j.strength.toFixed(2)} C${j.collar.toFixed(1)}`).join(' | ')); if (pv) t(`aim ${pv.reason || 'ok'} off ${pv.offset.toFixed(3)} stab ${pv.predictedStability.toFixed(2)}`); notes.forEach(t); ht.needsUpdate = true;
  }
  r.autoClear = true; r.render(scene, cam); r.autoClear = false; hm.scale.set(0.42, (0.42 * 0.5 * innerWidth) / innerHeight, 1); hm.position.set(0.01, 0.98 - hm.scale.y, 0); r.render(hs, ho);
}
const tc2 = new THREE.Vector3(); Object.assign(window, { sim, build, ready: true, setHour: (h: number) => (hour = h), info: () => ({ hour, avg, worst, notes }) }); requestAnimationFrame(loop);
