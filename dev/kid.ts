/**
 * Kid harness. ?anim=push&speed=1.2&effort=.8&r=.35&depth=.2&cam=back|front|side|q|qb|face|top&dist=2.6&t=1.2 (freeze) &sheet=8&dt=.12 (contact sheet)
 * &turn=1 walks a circle, &rest=1 shows the bind pose, &perf=1 logs update cost, &check=1 measures contact and foot lock, &fuzz=seed feeds it garbage, &ice=1 walks on the pond. No anim = cycles through everything.
 */
import * as THREE from 'three';
import type { KidAnim, KidFrame, RenderApi } from '@/core/contracts';
import { createBus } from '@/core/contracts';
import { groundHeight, POND } from '@/core/terrain';
import { createKid } from '@/character';
import { loadRig } from '@/character/rig';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight, false); renderer.shadowMap.enabled = !q.has('noshadow');
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xc9c6ea);
const cam = new THREE.PerspectiveCamera(num('fov', 30), innerWidth / innerHeight, 0.05, 100);
const sun = new THREE.DirectionalLight(0xffe2c0, 3.4), az = num('sun', 0.7);
sun.position.set(Math.sin(az) * 4, 4.2, Math.cos(az) * 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3; sun.shadow.normalBias = 0.01;
Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.4, near: 0.5, far: 14 }); scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xc3cdf5, 0xe6d6cf, 1.1));
{ // little sky for reflections
  const env = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 16), c = new Float32Array(g.attributes.position.count * 3), col = new THREE.Color();
  for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 10; col.set(y > 0 ? 0xbfd0ff : 0xfff0e2).lerp(new THREE.Color(0xffe6d0), Math.exp(-Math.abs(y) * 5)); c.set([col.r, col.g, col.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); env.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const s = new THREE.Mesh(new THREE.SphereGeometry(1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 11, 8) })); s.position.copy(sun.position).normalize().multiplyScalar(8); env.add(s);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.02).texture; scene.environmentIntensity = 0.5;
}
const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4efee, roughness: 0.9 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(48, 48, 240, 240).rotateX(-Math.PI / 2), snowMat); ground.receiveShadow = true;
{ const p = ground.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i))); ground.geometry.computeVertexNormals(); } scene.add(ground);
const marks = new THREE.InstancedMesh(new THREE.CircleGeometry(0.05, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8d8bd0 }), 64); scene.add(marks); marks.frustumCulled = false;
const ballMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 24), new THREE.MeshStandardMaterial({ color: 0xf1ebea, roughness: 0.9 })); ballMesh.castShadow = ballMesh.receiveShadow = true; scene.add(ballMesh);

const bus = createBus(); let steps = 0; const V = { value: new THREE.Vector3() }, C = () => ({ value: new THREE.Color() });
bus.on('footstep', (e) => { marks.setMatrixAt(steps % 64, new THREE.Matrix4().makeTranslation(e.pos.x, e.pos.y + 0.004, e.pos.z)); marks.instanceMatrix.needsUpdate = true; steps++; });
const api = { renderer, scene, camera: cam, uniforms: { uTime: { value: 0 }, uSunDir: V, uSunColor: C(), uSkyColor: C(), uGroundBounce: C(), uThaw: { value: 0 }, uFieldTex: { value: new THREE.Texture() } } } as unknown as RenderApi;
api.uniforms.uSunDir.value.copy(sun.position).normalize(); api.uniforms.uSunColor.value.set(0xffe2c0); api.uniforms.uSkyColor.value.set(0xc3cdf5); api.uniforms.uGroundBounce.value.set(0xe6d6cf);

const ANIMS: KidAnim[] = ['idle', 'move', 'push', 'lift', 'carry', 'place', 'pat', 'scoop', 'decorate', 'cheer', 'sad', 'wave', 'slip', 'shiver', 'photo'];
const DUR: Partial<Record<KidAnim, number>> = { place: 0.9, scoop: 0.6, cheer: 1.5, sad: 1.8, slip: 1.25, lift: 1.4 };
const f: KidFrame = { anim: 'idle', pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, effort: 0, ball: null, lookAt: null, stamina: num('stamina', 1), snowDepth: num('depth', 0.15) };
const ballPos = { x: 0, y: 0, z: 0 }; let time = 0, st = 0, cur: KidAnim = 'idle', idx = 0; const radius = num('r', 0.32);
f.pos.x = q.has('ice') ? POND.x : num('x', 0); f.pos.z = q.has('ice') ? POND.z - 2 : num('z', -2);
/** Mimics the distances the sim keeps between kid and ball. */
function drive(dt: number) {
  time += dt; st += dt; const want = q.get('anim') as KidAnim | null;
  if (!want && st > (cur === 'move' ? 4 : 2.6)) { idx = (idx + 1) % ANIMS.length; cur = ANIMS[idx]; st = 0; }
  if (want && cur !== want && time > num('lead', 0.6)) { cur = want; st = 0; }
  const dur = DUR[cur], moves = cur === 'move' || cur === 'push' || cur === 'carry', sp = moves ? num('speed', cur === 'push' ? 1.1 : cur === 'carry' ? 1.3 : 2.1) : 0;
  f.anim = dur && want && st > dur + 0.8 ? ((st = 0), 'idle') : dur && st > dur && cur !== 'lift' ? 'idle' : cur;
  if (q.has('turn')) f.yaw += dt * num('turn', 1) * (moves ? 1 : 0);
  f.pos.x += Math.sin(f.yaw) * sp * dt; f.pos.z += Math.cos(f.yaw) * sp * dt; f.pos.y = groundHeight(f.pos.x, f.pos.z) + num('ph', 0); f.speed = sp; f.effort = num('effort', cur === 'push' || cur === 'carry' || cur === 'lift' ? 0.6 : 0);
  const uses = cur === 'push' || cur === 'lift' || cur === 'carry' || cur === 'pat' || cur === 'place'; f.ball = null; ballMesh.visible = uses; f.lookAt = null;
  if (uses) {
    const t = cur === 'carry' ? 1 : cur === 'lift' ? Math.min(1, st / 1.1) : cur === 'place' ? Math.max(0, 1 - st * 4) : 0, e = t * t * (3 - 2 * t);
    const d = cur === 'push' ? radius * 0.96 + 0.3 : cur === 'pat' ? radius + 0.3 : THREE.MathUtils.lerp(radius * 0.92 + 0.2, radius * 0.92 + 0.2, e);
    ballPos.x = f.pos.x + Math.sin(f.yaw) * d; ballPos.z = f.pos.z + Math.cos(f.yaw) * d; ballPos.y = f.pos.y + THREE.MathUtils.lerp(radius * 0.92, Math.max(radius * 0.92, 0.78), e);
    f.ball = { pos: ballPos, radius }; ballMesh.position.set(ballPos.x, ballPos.y, ballPos.z); ballMesh.scale.setScalar(radius);
  }
  if (q.has('look')) f.lookAt = { x: f.pos.x + num('look', 0), y: f.pos.y + num('looky', 0.9), z: f.pos.z + 1.2 };
}
const CAMS: Record<string, [number, number, number]> = { back: [Math.PI, 0.32, 0.6], front: [0, 0.1, 0.6], side: [Math.PI / 2, 0.08, 0.58], sideR: [-Math.PI / 2, 0.08, 0.58], q: [0.7, 0.14, 0.58], qr: [-0.7, 0.14, 0.58], qb: [Math.PI - 0.7, 0.3, 0.58], face: [0.32, 0.04, 0.9], faceF: [0, 0.02, 0.9], top: [0, 1.4, 0.5], low: [0.9, 0, 0.15] };
function aim(name = q.get('cam') ?? 'q') {
  const [a, e, h] = CAMS[name], d = num('dist', name.startsWith('face') ? 0.95 : 2.9) * Math.max(1, 0.72 / cam.aspect), y = f.yaw * num('follow', 1) + a, zz = q.has('ball') ? 0.25 : 0;
  const tx = f.pos.x + Math.sin(f.yaw) * zz, tz = f.pos.z + Math.cos(f.yaw) * zz, ty = f.pos.y + num('h', h);
  cam.position.set(tx + Math.sin(y) * Math.cos(e) * d, ty + Math.sin(e) * d, tz + Math.cos(y) * Math.cos(e) * d); cam.lookAt(tx, ty, tz);
  sun.target.position.set(f.pos.x, f.pos.y, f.pos.z); sun.position.set(f.pos.x + Math.sin(az) * 4, f.pos.y + 4.2, f.pos.z + Math.cos(az) * 4);
}
const w = window as unknown as Record<string, unknown>;
if (q.has('rest')) {
  const rig = await loadRig(api); scene.add(rig.root); ballMesh.visible = false; rig.root.position.set(f.pos.x, groundHeight(f.pos.x, f.pos.z), f.pos.z); f.pos.y = rig.root.position.y;
  for (const kv of (q.get('m') ?? '').split(',')) if (kv) { const [k, v] = kv.split(':'); rig.setMorph(k as never, Number(v ?? 1)); }
  const views = (q.get('views') ?? 'faceF,q,back').split(','); renderer.autoClear = false; renderer.setScissorTest(true); renderer.clear();
  const W = innerWidth / views.length; cam.aspect = W / innerHeight; cam.updateProjectionMatrix();
  views.forEach((v, i) => { aim(v); renderer.setViewport(i * W, 0, W, innerHeight); renderer.setScissor(i * W, 0, W, innerHeight); renderer.render(scene, cam); }); w.ready = true;
} else {
  const kid = await createKid(api, bus); if (!kid.root.parent) scene.add(kid.root);
  const H = 1 / 60; let cost = 0, n = 0, worst = 0;
  const step = () => { drive(H); const a = performance.now(); kid.update(H, f); const b = performance.now() - a; if (n++ > 60) { cost += b; worst = Math.max(worst, b); } };
  const sheet = num('sheet', 0);
  if (sheet) {
    const names = (q.get('cam') ?? 'q').split(','), cols = Math.min(sheet, num('cols', 8)), rows = names.length > 1 ? names.length : Math.ceil(sheet / cols), cw = innerWidth / cols, ch = innerHeight / rows; cam.aspect = cw / ch; cam.updateProjectionMatrix();
    renderer.autoClear = false; renderer.setScissorTest(true); renderer.clear(); const t0 = num('t', 1.2), gap = num('dt', 0.1);
    while (time < t0) step();
    for (let i = 0; i < sheet; i++) {
      const t = t0 + (names.length > 1 ? Math.floor(i / cols) * 0 + (i % cols) : i) * gap; if (names.length === 1) while (time < t) step();
      if (names.length > 1 && i >= cols) break; if (names.length > 1) while (time < t) step();
      names.forEach((nm, r) => { const row = names.length > 1 ? r : Math.floor(i / cols); aim(nm); const x = (i % cols) * cw, y = innerHeight - (row + 1) * ch; renderer.setViewport(x, y, cw, ch); renderer.setScissor(x, y, cw, ch); renderer.render(scene, cam); });
    }
    w.ready = true;
  } else {
    const stop = num('t', 0); if (stop) while (time < stop) step();
    renderer.setAnimationLoop(() => { if (!stop) step(); aim(); renderer.render(scene, cam); w.ready = true; });
  }
  if (q.has('fuzz')) { // hostile inputs: random actions, sizes, teleports, degenerate targets and frame times
    let seed = num('fuzz', 1), bad = '', i = 0; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, fb = { pos: { x: 0, y: 0, z: 0 }, radius: 0.3 }, look = { x: 0, y: 0, z: 0 }; let sp = 0, big = 0;
    for (; i < 60000 && !bad; i++) {
      if (R() < 0.05) f.anim = ANIMS[Math.floor(R() * ANIMS.length)]; if (R() < 0.03) f.yaw += (R() - 0.5) * 6; if (R() < 0.02) sp = R() < 0.3 ? 0 : R() * 4; if (R() < 0.002) { f.pos.x = (R() - 0.5) * 30; f.pos.z = (R() - 0.5) * 30; }
      const dt = R() < 0.02 ? R() * 0.5 : R() < 0.02 ? 1e-6 : 0.004 + R() * 0.03; f.pos.x += Math.sin(f.yaw) * sp * Math.min(dt, 0.1); f.pos.z += Math.cos(f.yaw) * sp * Math.min(dt, 0.1); if (Math.hypot(f.pos.x, f.pos.z) > 20) f.pos.x = f.pos.z = 0; f.pos.y = groundHeight(f.pos.x, f.pos.z); f.speed = sp; f.effort = R(); f.stamina = R(); f.snowDepth = R() * 0.4;
      if (R() < 0.05) fb.radius = R() < 0.1 ? 0.01 : 0.05 + R() * 0.8; const d = R() < 0.02 ? 0 : fb.radius + 0.3; fb.pos.x = f.pos.x + Math.sin(f.yaw) * d; fb.pos.z = f.pos.z + Math.cos(f.yaw) * d; fb.pos.y = f.pos.y + (R() < 0.02 ? 0 : R() * 1.2); f.ball = R() < 0.7 ? fb : null; Object.assign(look, R() < 0.3 ? fb.pos : R() < 0.1 ? f.pos : { x: f.pos.x + R() - 0.5, y: f.pos.y + R() * 2, z: f.pos.z + R() - 0.5 }); f.lookAt = R() < 0.5 ? look : null;
      const why = JSON.stringify([dt, f]); kid.update(dt, f); kid.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!Number.isFinite(o.position.x + o.position.y + o.position.z + o.quaternion.x + o.quaternion.w + o.scale.x + (m.morphTargetInfluences?.reduce((x, y) => x + y, 0) ?? 0)) && !bad) bad = `${o.name} at ${i}: ${why}`; });
      const h = kid.root.getObjectByName('hips')!; big = Math.max(big, h.position.length());
    }
    console.log(`[dev] fuzz ${i} frames, ${bad ? 'NON-FINITE ' + bad : 'all finite'}, hips never further than ${big.toFixed(2)} m from the feet`);
  }
  if (q.has('check')) { // measured on the posed bones: palm gap to the ball, drift of the planted sole, sole height over the ground
    const rest = (await loadRig(api)).rest, sink = 0, B: Record<string, THREE.Object3D> = {}; kid.root.traverse((o) => { if (o.name) B[o.name] = o; }); while (time < num('t', 2.5)) step();
    const v = new THREE.Vector3(), last = { L: new THREE.Vector3(), R: new THREE.Vector3() }, gapMax = { L: -9, R: -9 }, gapMin = { L: 9, R: 9 }, slide: number[] = [], low: number[] = [];
    for (let i = 0; i < 600; i++) {
      step(); kid.root.updateMatrixWorld(true);
      for (const s of ['L', 'R'] as const) {
        const hand = B['hand_' + s]; v.copy(hand.position).normalize().multiplyScalar(0.04).applyMatrix4(hand.matrixWorld);
        if (f.ball) { const d = v.distanceTo(ballMesh.position) - radius - 0.0195; gapMax[s] = Math.max(gapMax[s], d); gapMin[s] = Math.min(gapMin[s], d); }
        const ft = rest['foot_' + s]; v.set(rest['toe_' + s].x - ft.x, -ft.y, 0.055 - ft.z).applyMatrix4(B['foot_' + s].matrixWorld); const h = v.y - groundHeight(v.x, v.z), planted = h < -sink + num('plant', 0.003); low.push(h); if (planted && last[s].lengthSq() > 0) slide.push(Math.hypot(v.x - last[s].x, v.z - last[s].z)); if (planted) last[s].copy(v); else last[s].set(0, 0, 0);
      }
    }
    slide.sort((a, b) => a - b); low.sort((a, b) => a - b); const mm = (x: number) => (x * 1000).toFixed(1), at = (a: number[], u: number) => mm(a[Math.floor((a.length - 1) * u)] ?? NaN);
    console.log(`[dev] check ${q.get('anim')} palm gap mm L ${mm(gapMin.L)}..${mm(gapMax.L)} R ${mm(gapMin.R)}..${mm(gapMax.R)} | planted-sole slide mm/frame p50 ${at(slide, 0.5)} p90 ${at(slide, 0.9)} p99 ${at(slide, 0.99)} n ${slide.length} | sole height mm min ${at(low, 0)} p50 ${at(low, 0.5)} max ${at(low, 1)}`);
  }
  if (q.has('perf')) { while (n < 4000) step(); console.log(`[dev] kid update avg ${(cost / (n - 61)).toFixed(4)} ms, worst ${worst.toFixed(2)} ms, footsteps ${steps}`); }
}
