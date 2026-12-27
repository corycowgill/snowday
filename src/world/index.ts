/** Everything that stands in and around the yard. Placement comes from core/layout + dressing.ts; art from tools/blender/env. */
import * as THREE from 'three';
import type { CreateWorld, RenderApi } from '@/core/contracts';
import { LAYOUT } from '@/core/layout';
import { groundHeight } from '@/core/terrain';
import { createAmbient } from './ambient';
import { createCardinal } from './cardinal';
import { loadDecorModels } from './decorBridge';
import { ASSETS, dressYard } from './dressing';
import { assetGroup, Batcher, instanced, loadAssets } from './library';
import { createMaterials } from './materials';
import { createSurfaceBits } from './surface';

const PENDULUMS: Record<string, { len: number; amp: number; axis: 'x' | 'z' }> = {
  tire_swing: { len: 2, amp: 0.05, axis: 'x' }, swing_seat: { len: 1.5, amp: 0.045, axis: 'x' },
};
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const createWorld: CreateWorld = async (render: RenderApi) => {
  const [mats, assets, decor] = await Promise.all([createMaterials(render), loadAssets(ASSETS), loadDecorModels(render)]);
  const root = new THREE.Group(); root.name = 'world'; root.matrixAutoUpdate = false; render.scene.add(root);
  const batch = new Batcher(mats), get = (n: string) => { const a = assets.get(n); if (!a) throw new Error(`world: missing asset ${n}`); return a; };
  const place = (x: number, z: number, rot = 0, s = 1, y = groundHeight(x, z)) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(s, s, s));

  const anchors: Record<string, THREE.Vector3[]> = {};
  const collect = (name: string, m: THREE.Matrix4) => {
    for (const [k, l] of Object.entries(get(name).anchors)) for (const p of l) (anchors[k] ??= []).push(new THREE.Vector3(...p).applyMatrix4(m));
  };
  const swings: { o: THREE.Object3D; amp: number; w: number; ph: number }[] = [];
  const hang = (name: string, p: THREE.Vector3, rot: number) => {
    const g = assetGroup(get(name), mats), d = PENDULUMS[name]; g.position.copy(p); g.rotation.order = 'YXZ'; g.rotation.y = rot;
    root.add(g); swings.push({ o: g, amp: d.amp, w: Math.sqrt(9.8 / d.len), ph: swings.length * 1.9 });
  };

  let pines = 0;
  for (const p of LAYOUT) {
    const m = place(p.x, p.z, p.rot, p.scale);
    if (p.model === 'pine_big' || p.model === 'pine_small') {
      const name = p.model === 'pine_big' && pines++ % 2 ? 'pine_big_b' : p.model, g = assetGroup(get(name), mats);
      g.applyMatrix4(m); g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; }); root.add(g); collect(name, m);
      continue;
    }
    if (p.model === 'sled') {                                            // lies on the hillside, so its drift has to follow the slope
      const e = 0.8, n = new THREE.Vector3(groundHeight(p.x - e, p.z) - groundHeight(p.x + e, p.z), 2 * e, groundHeight(p.x, p.z - e) - groundHeight(p.x, p.z + e)).normalize();
      m.setPosition(0, 0, 0).premultiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n))).setPosition(p.x, groundHeight(p.x, p.z), p.z);
    }
    if (p.model === 'house') m.setPosition(p.x, 0, p.z);                 // level floor; foundation goes below ground
    batch.add(get(p.model), m, p.id === 'house' ? 'house' : p.z < -4 ? 'n' : 's');
    collect(p.model, m);
    if (p.model === 'oak_bare') for (const q of get('oak_bare').anchors.swing ?? []) hang('tire_swing', new THREE.Vector3(...q).applyMatrix4(m), -1.75);
    if (p.model === 'swing') for (const q of get('swing').anchors.seat ?? []) hang('swing_seat', new THREE.Vector3(...q).applyMatrix4(m), p.rot);
  }
  dressYard({ batch, get, place, root, mats, collect, instanced: (n, ms, sh) => instanced(get(n), mats, ms, root, sh) });
  batch.build(root, (r) => r !== 'far' && r !== 'fN');                 // the north fence only shades the neighbours

  // two warm practicals; intensity follows dusk
  const porch = new THREE.PointLight(0xffa04a, 0, 9, 1.6), lamp = new THREE.PointLight(0xffb45e, 0, 10, 1.6);
  if (anchors.lamp?.[0]) porch.position.copy(anchors.lamp[0]);
  if (anchors.bulbTop?.[0]) lamp.position.copy(anchors.bulbTop[0]);
  root.add(porch, lamp);

  const ambient = createAmbient(render, mats, anchors), cardinal = createCardinal(get('cardinal'), mats, anchors.perch?.[0] ?? new THREE.Vector3(-3.6, 2, 10.5));
  root.add(ambient.object, cardinal.object, createSurfaceBits(render, mats, get('twig')));

  const plank = assetGroup(get('plank'), mats); plank.name = 'plank';
  root.updateMatrixWorld(true);
  const u = mats.uniforms, win = mats.get('window'), bulb = mats.get('bulb');
  let time = 0;

  return {
    plank,
    decorModel: (def) => decor.model(def),
    update(dt, day, player) {
      time += dt;
      const h = day.hour, dusk = Math.max(smooth(14.5, 17.2, h), 1 - smooth(6.8, 9, h) * 1), late = smooth(0.35, 1.15, day.progress);
      u.uDusk.value = dusk;
      u.uMelt.value = Math.min(1, smooth(0.2, 1, day.thaw) * late * 0.95);
      u.uWind.value = 0.7 + day.config.snowfall * 1.1;
      u.uSee.value.set(player.x, player.y + 0.75, player.z, Math.hypot(render.camera.position.x - player.x, render.camera.position.z - player.z) < 16 ? 1 : 0);
      mats.snow.uSnowWet.value = 0.01 + 0.09 * smooth(0.3, 1, day.thaw);
      win.emissiveIntensity = 0.85 + 0.75 * dusk; win.emissive.setRGB(1, 1 - 0.16 * dusk, 1 - 0.42 * dusk);
      bulb.emissiveIntensity = 1.1 + 3 * dusk;
      porch.intensity = 1.2 + 11 * dusk; lamp.intensity = 0.5 + 12 * dusk;
      for (const s of swings) { s.o.rotation.x = Math.sin(time * s.w + s.ph) * s.amp * (0.6 + 0.4 * Math.sin(time * 0.31 + s.ph)); s.o.rotation.z = Math.sin(time * s.w * 0.93 + s.ph * 2) * s.amp * 0.35; }
      ambient.update(dt, day, player); cardinal.update(dt, player);
    },
  };
};
