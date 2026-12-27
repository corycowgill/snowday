/**
 * Render harness. ?hour=14&day=packing|powder|thaw&cam=game|low|wide|pond|sun|top|east|west|macro&x=0&z=0&yaw=0&q=high
 * flags: clean (no trails) empty (no props) walk (moving trail) run=hoursPerSec capture dof=1 frost=1
 * window.H exposes the render api, day and field for tools/shot.mjs evals.
 */
import * as THREE from 'three';
import { DAYS, dayStateAt, snowKind } from '@/core/day';
import { LAYOUT } from '@/core/layout';
import { FIELD_CELL, FIELD_RES, groundHeight, onPond } from '@/core/terrain';
import type { SnowField } from '@/core/contracts';
import { createRenderer, type RenderExtras } from '@/render';
import { applySnowShading } from '@/render/snowShading';

const Q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(Q.get(k) ?? d);
const config = DAYS.find((d) => d.id === (Q.get('day') ?? 'packing'))!;
let hour = num('hour', 11);
const day = dayStateAt(config, hour);

// ── fake field
const N = FIELD_RES * FIELD_RES;
const field: SnowField = {
  depth: new Float32Array(N), wetness: new Float32Array(N), compaction: new Float32Array(N), dirty: { x0: 0, z0: 0, x1: FIELD_RES, z1: FIELD_RES },
  clearDirty() { this.dirty = null; },
  sample(x, z) {
    const i = Math.floor((z + 24) / FIELD_CELL) * FIELD_RES + Math.floor((x + 24) / FIELD_CELL);
    return { depth: this.depth[i], wetness: this.wetness[i], compaction: this.compaction[i], kind: snowKind(this.wetness[i]) };
  },
};
function mark(x0: number, z0: number, x1: number, z1: number) {
  x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(FIELD_RES, x1); z1 = Math.min(FIELD_RES, z1);
  const d = field.dirty;
  field.dirty = d ? { x0: Math.min(d.x0, x0), z0: Math.min(d.z0, z0), x1: Math.max(d.x1, x1), z1: Math.max(d.z1, z1) } : { x0, z0, x1, z1 };
}
const wet = config.snowWetness + day.thaw * 0.06;
for (let z = 0; z < FIELD_RES; z++) for (let x = 0; x < FIELD_RES; x++) {
  const wx = (x + 0.5) * FIELD_CELL - 24, wz = (z + 0.5) * FIELD_CELL - 24, i = z * FIELD_RES + x;
  field.depth[i] = onPond(wx, wz)
    ? 0.012 + 0.03 * Math.max(0, Math.sin(wx * 1.1) * Math.sin(wz * 1.3 + 1)) - 0.012 * (Math.hypot(wx - 12, wz - 10) < 2.8 ? 1 : 0)
    : config.snowDepth * (1 + 0.12 * Math.sin(wx * 0.5) * Math.cos(wz * 0.43) + 0.05 * Math.sin(wx * 1.9 + wz));
  field.wetness[i] = wet;
}
const cellOf = (v: number) => Math.floor((v + 24) / FIELD_CELL);
/** ball trail: stripped swath with a softened rim */
function trail(x: number, z: number, r: number, leave: number) {
  const R = Math.ceil((r + 0.15) / FIELD_CELL), cx = cellOf(x), cz = cellOf(z);
  for (let j = cz - R; j <= cz + R; j++) for (let i = cx - R; i <= cx + R; i++) {
    if (i < 0 || j < 0 || i >= FIELD_RES || j >= FIELD_RES) continue;
    const d = Math.hypot((i + 0.5) * FIELD_CELL - 24 - x, (j + 0.5) * FIELD_CELL - 24 - z), k = j * FIELD_RES + i;
    if (d < r) field.depth[k] = Math.min(field.depth[k], leave + (0.1 * Math.max(0, d / r - 0.7)) / 0.3);
  }
  mark(cx - R, cz - R, cx + R + 1, cz + R + 1);
}
function foot(x: number, z: number) {
  const cx = cellOf(x), cz = cellOf(z);
  for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
    const k = j * FIELD_RES + i, w = i === cx && j === cz ? 1 : 0.55;
    field.depth[k] *= 1 - 0.55 * w; field.compaction[k] = Math.min(1, field.compaction[k] + 0.7 * w);
  }
  mark(cx - 1, cz - 1, cx + 2, cz + 2);
}
if (!Q.has('clean')) {
  for (let t = 0; t < 1; t += 0.004) { const a = t * 7; trail(-3 + 4.6 * Math.sin(a) * (0.4 + t), 1.5 - t * 5 + 2 * Math.cos(a * 1.3), 0.16 + 0.34 * t, 0.004); }
  for (let t = 0; t < 1; t += 0.006) trail(2 + t * 7, 3 - t * 9, 0.42, 0.03);
  for (let i = 0; i < 70; i++) { const s = i * 0.33; foot(1.2 + Math.sin(s * 0.25) * 2 + (i % 2) * 0.22, 6 - s * 0.6); }
}

// ── scene
const R = (await createRenderer(document.getElementById('game') as HTMLCanvasElement)) as Awaited<ReturnType<typeof createRenderer>> & RenderExtras;
R.enableGpuTimer();
if (Q.has('q')) R.setQuality(Q.get('q') as 'high');
const std = (c: number, rough = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
const mesh = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
};
const wood = std(0x6b3f2e), spruce = std(0x0f5c55), stone = std(0x8a8594);
if (!Q.has('empty')) for (const p of LAYOUT) {
  const y = groundHeight(p.x, p.z), c = p.collider;
  if (c?.kind === 'box') mesh(R.scene, new THREE.BoxGeometry(c.hx * 2, c.hy * 2, c.hz * 2), p.model === 'house' ? spruce : p.model === 'stone_wall' ? stone : wood, p.x, y + c.hy, p.z).rotation.y = p.rot;
  else if (c) mesh(R.scene, new THREE.CylinderGeometry(c.r * 0.6, c.r, c.h, 12), wood, p.x, y + c.h / 2, p.z);
  if (p.canopy && p.model !== 'oak_bare') mesh(R.scene, new THREE.ConeGeometry(p.canopy.r, p.canopy.y * 1.7, 14), spruce, p.x, y + p.canopy.y * 1.05, p.z);
}
// exposure dummies: a kid in marigold and tomato, a snowman using the shared shading
const kid = new THREE.Group(), kx = num('x', 0), kz = num('z', 0), marigold = std(0xffb000, 0.55), tomato = std(0xf2442e, 0.95);
mesh(kid, new THREE.CapsuleGeometry(0.2, 0.28, 8, 24), marigold, 0, 0.62, 0);
mesh(kid, new THREE.SphereGeometry(0.17, 32, 24), std(0xf0b48c), 0, 1.02, 0);
mesh(kid, new THREE.SphereGeometry(0.18, 32, 24, 0, 6.3, 0, 1.4), tomato, 0, 1.06, 0);
for (const s of [-1, 1]) {
  mesh(kid, new THREE.SphereGeometry(0.075, 20, 16), tomato, s * 0.27, 0.52, 0.06);
  mesh(kid, new THREE.CapsuleGeometry(0.075, 0.28, 6, 16), spruce, s * 0.09, 0.22, 0);
}
R.scene.add(kid);
const snowMat = new THREE.MeshStandardMaterial();
const h = applySnowShading(snowMat, R.uniforms, { wetness: wet, packing: 0.4 });
const topY = (x: number, z: number) => groundHeight(x, z) + field.sample(x, z).depth;
if (!Q.has('empty')) for (const [x, z, r, dy] of [[1.7, -1.4, 0.55, 0], [1.7, -1.4, 0.38, 0.8], [1.72, -1.4, 0.26, 1.34], [-1.6, 0.4, 0.3, 0]]) {
  mesh(R.scene, new THREE.SphereGeometry(1, 96, 64), snowMat, x, topY(x, z) + r * 0.85 + dy - 0.05, z).scale.setScalar(r);
}

// ── cameras: eye offset, target offset, relative to the kid
const cams: Record<string, [number, number, number, number, number, number]> = {
  game: [0, 2.2, 4.5, 0, 0.75, 0], low: [1.5, 0.5, 2, 0.4, 0.3, 0], wide: [14, 7, 16, 0, 0, -4], top: [0, 14, 7, 0, 0, 0],
  sun: [0, 1.7, -4.5, 0, 1.4, 0], pond: [6, 1.8, 6, 12, 0, 10.5], east: [-4.5, 2.2, 0, 0, 0.8, 0], west: [4.5, 2.2, 0, 0, 0.8, 0],
  macro: [0.5, 0.9, 1.6, -0.6, 0.1, 0],
};
let cam = cams[Q.get('cam') ?? 'game'], yaw = num('yaw', 0);
const resize = () => R.resize(innerWidth, innerHeight, 1); resize(); addEventListener('resize', resize);
if (Q.has('dof')) R.setFocus(4.6, num('dof', 1));
if (Q.has('frost')) R.setFrost(num('frost', 1));

let last = performance.now(), frame = 0, walked = 0, cpu = 0, worst = 0, photo: ((r: THREE.WebGLRenderer) => void) | undefined;
const pos = new THREE.Vector3(kx, 0, kz);
function tick(now: number) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; frame++;
  if (Q.has('run')) hour += dt * num('run', 1);
  dayStateAt(config, hour, day);
  if (Q.has('walk')) {
    walked += dt; pos.x = kx + Math.sin(walked * 0.5) * 6; pos.z = kz + Math.cos(walked * 0.37) * 5 - 5; trail(pos.x, pos.z, 0.35, 0.005);
  }
  pos.y = topY(pos.x, pos.z); kid.position.copy(pos); kid.position.y -= 0.06;
  const c = Math.cos(yaw), s = Math.sin(yaw), base = groundHeight(pos.x, pos.z);
  const px = pos.x + cam[0] * c + cam[2] * s, pz = pos.z - cam[0] * s + cam[2] * c, tx = pos.x + cam[3] * c + cam[5] * s, tz = pos.z - cam[3] * s + cam[5] * c;
  R.camera.position.set(px, Math.max(groundHeight(px, pz) + 0.45, base + cam[1]), pz); R.camera.lookAt(tx, base + cam[4], tz);
  const t0 = performance.now();
  R.update(dt, day, field, pos);
  if (frame === 60 && Q.has('capture')) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: R.capture(1024, 1024), toneMapped: false }));
    m.position.x = 1.1;
    const sc = new THREE.Scene(), oc = new THREE.OrthographicCamera(-1.6, 1.6, 0.9, -0.9, -1, 1); sc.add(m);
    photo = (r) => r.render(sc, oc);
  }
  R.render(dt, photo);
  const ms = performance.now() - t0; cpu = cpu * 0.95 + ms * 0.05; if (frame > 60) worst = Math.max(worst, ms);
}
requestAnimationFrame(tick);
Object.assign(window, {
  H: {
    R, day, field, h, THREE, setHour: (v: number) => { hour = v; }, setCam: (n: string, y = 0) => { cam = cams[n]; yaw = y; },
    /** ms per frame, GPU-bound: n frames back to back, then a forced sync */
    bench: (n = 40) => {
      const gl = R.renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let best = 1e9;
      for (let k = 0; k < 4; k++) { R.render(0); sync(); const t = performance.now(); for (let i = 0; i < n; i++) R.render(0); sync(); best = Math.min(best, (performance.now() - t) / n); }
      return +best.toFixed(2);
    },
    stats: () => ({ gpu: +R.gpuMs.toFixed(2), cpu: +cpu.toFixed(2), worstCpu: +worst.toFixed(1), calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, frame }),
  },
});
