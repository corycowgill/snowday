/**
 * World harness. ?view=hero|house|porch|... &hour=10 &day=0 &cam=x,y,z&look=x,y,z&fov=42 &player=x,z &timer=1
 * window.world.go(view, hour) re-aims without a reload; window.world.stats() counts what the world adds.
 */
import * as THREE from 'three';
import type { SnowField } from '@/core/contracts';
import { DAYS, dayStateAt, snowKind } from '@/core/day';
import { FIELD_RES, groundHeight, onPond } from '@/core/terrain';
import { createRenderer } from '@/render';
import { createWorld } from '@/world';

const q = new URLSearchParams(location.search), vec = (s: string | null, d: number[]) => (s ? s.split(',').map(Number) : d);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const render = await createRenderer(canvas);
render.resize(innerWidth, innerHeight, 1);
const N = FIELD_RES * FIELD_RES, cfg = DAYS[Number(q.get('day') ?? 0)];
const field: SnowField = {
  depth: new Float32Array(N).fill(cfg.snowDepth), wetness: new Float32Array(N).fill(cfg.snowWetness), compaction: new Float32Array(N),
  dirty: { x0: 0, z0: 0, x1: FIELD_RES, z1: FIELD_RES }, clearDirty() { this.dirty = null; },
  sample() { return { depth: cfg.snowDepth, wetness: cfg.snowWetness, compaction: 0, kind: snowKind(cfg.snowWetness) }; },
};
for (let i = 0; i < N; i++) if (onPond(((i % FIELD_RES) + 0.5) * 48 / FIELD_RES - 24, (Math.floor(i / FIELD_RES) + 0.5) * 48 / FIELD_RES - 24)) field.depth[i] = 0.03;
const before = new Set<THREE.Object3D>(); render.scene.traverse((o) => before.add(o));
const world = await createWorld(render);

type View = [number[], number[], number?, number[]?];   // cam, look, fov, player
const VIEWS: Record<string, View> = {
  hero: [[0, 2.3, 7.5], [0, 1.6, -8]], house: [[-1, 2.6, -5], [1, 3, -19], 45], porch: [[2.6, 1.9, -11.6], [0.2, 1.7, -17], 42], gable: [[-6, 1.8, -10], [-2.6, 3, -19], 42],
  east: [[-6, 2.4, 0], [16, 1, 0]], south: [[0, 2.4, -6], [0, 1.2, 14]], west: [[6, 2.6, 0], [-16, 1.6, 0]], se: [[2, 2.4, 2], [16, 1, 14]], nw: [[0, 2.4, -2], [-16, 2, -16]], ne: [[4, 2.2, -4], [14, 1, -15]],
  pine: [[-10, 2.6, 9.5], [-4.5, 3.4, 15.5], 45], pineClose: [[-4.5, 1.7, 11.6], [-4.4, 1.9, 15.5], 40], oak: [[2.5, 2, 9.5], [7.5, 3, 4.5], 50], tire: [[7, 1.4, 8.4], [8.6, 1.2, 4], 40],
  shed: [[9.5, 2, -8], [14, 1.3, -14], 42], line: [[-8, 2, -9], [-11, 1.2, -14.5], 42], swing: [[-3.5, 1.9, -5], [-7, 1, -9.5], 42], wall: [[12.5, 1.7, 4], [17.5, 0.5, 2], 42], bird: [[-2.9, 2.1, 12.4], [-3.6, 1.85, 10.5], 26],
  sled: [[-8.4, 1.7, 3.2], [-10.5, 0.3, 4], 40], bench: [[4, 1.5, 10], [5.4, 0.5, 13.2], 40], dog: [[5.6, 1.4, -6.4], [7.6, 0.6, -9.2], 40], crate: [[2.4, 1.6, -4], [3.4, 0.4, -6.2], 38], logs: [[9.2, 1.4, -10.4], [9.6, 0.5, -13.2], 40],
  mail: [[-12.6, 2.9, -16.4], [-13.5, 1.9, -19], 42], card: [[-3.1, 2.3, 11.6], [-3.6, 2.12, 10.5], 20, [0, 0]], pineTop: [[-9, 4.5, 8], [-4.5, 6.5, 15.5], 35], plank: [[1.6, 1, 2.6], [0, 0.3, 0.6], 42], dressW: [[-2, 2.6, 4], [-14, 1.8, 11], 45], tracks: [[13.6, 1.7, 0.6], [15.4, 0.1, 5], 42], lamp: [[-3.6, 2.2, -9.5], [-5.5, 1.9, -13.8], 42], fence: [[9, 1.6, 18.4], [15, 0.8, 22], 42], top: [[0, 46, 30], [0, 0, -2], 42], see: [[-4.5, 2.4, 20.6], [-4.6, 0.9, 12], 50, [-4.6, 12]],
};
const state = { hour: Number(q.get('hour') ?? 10), player: new THREE.Vector3(0, 0, 0), t: 0 };
const cam = render.camera, look = new THREE.Vector3();
function go(name: string, hour?: number) {
  const v = VIEWS[name] ?? VIEWS.hero; if (hour !== undefined) state.hour = hour;
  cam.position.set(...(v[0] as [number, number, number])); look.set(...(v[1] as [number, number, number])); cam.fov = v[2] ?? 42; cam.updateProjectionMatrix();
  const p = v[3] ?? [cam.position.x + (look.x - cam.position.x) * 0.02, cam.position.z + (look.z - cam.position.z) * 0.02]; state.player.set(p[0], groundHeight(p[0], p[1]), p[1]);
}
go(q.get('view') ?? 'hero');
if (q.has('cam')) { cam.position.set(...(vec(q.get('cam'), []) as [number, number, number])); look.set(...(vec(q.get('look'), [0, 1, 0]) as [number, number, number])); cam.fov = Number(q.get('fov') ?? 42); cam.updateProjectionMatrix(); state.player.copy(cam.position); }
if (q.has('player')) { const p = vec(q.get('player'), [0, 0]); state.player.set(p[0], groundHeight(p[0], p[1]), p[1]); }
const kid = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.7, 6, 16).translate(0, 0.55, 0), new THREE.MeshStandardMaterial({ color: 0xffb000, roughness: 0.7 }));
kid.castShadow = true; kid.visible = q.has('player'); render.scene.add(kid);

if (q.has('plank')) { world.plank.position.set(0, groundHeight(0, 0) + 0.3, 0); world.plank.rotation.x = -0.35; render.scene.add(world.plank); }
const day = dayStateAt(cfg, state.hour); let last = performance.now(), frames = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; dayStateAt(cfg, state.hour, day); cam.lookAt(look); cam.updateMatrixWorld();
  kid.position.copy(state.player);
  render.update(dt, day, field, look.distanceTo(cam.position) > 14 ? { x: cam.position.x + (look.x - cam.position.x) * 0.4, y: 0, z: cam.position.z + (look.z - cam.position.z) * 0.4 } : look);
  world.update(dt, day, state.player); render.render(dt); frames++;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
(render as unknown as { enableGpuTimer(): void }).enableGpuTimer();
const stats = () => {
  let meshes = 0, tris = 0; const by: Record<string, number> = {};
  render.scene.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || before.has(o) || o === kid) return;
    const t = (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);
    meshes++; tris += t; const k = m.name || m.parent?.name || '?'; by[k] = (by[k] ?? 0) + Math.round(t);
  });
  return { gpuMs: (render as unknown as { gpuMs: number }).gpuMs, meshes, tris: Math.round(tris), calls: render.renderer.info.render.calls, frameTris: render.renderer.info.render.triangles, by };
};
Object.assign(window, { world: { go, state, stats, get frames() { return frames; }, render, view: world }, ready: true });
