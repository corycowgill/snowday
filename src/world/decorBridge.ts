/** Decorations come from the props artist (src/world/decor). Until or unless that loads, plain stand-ins keep the game running. */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';

interface DecorLib { model(def: string): THREE.Object3D }
const found = import.meta.glob<{ loadDecor(r: RenderApi): Promise<DecorLib> }>('./decor/index.ts');

const fallback: DecorLib = {
  model(def) {
    const carrot = def === 'carrot', long = def === 'stick' || def === 'broom' || def === 'umbrella';
    const g = carrot ? new THREE.ConeGeometry(0.03, 0.2, 14).translate(0, 0.05, 0) : long ? new THREE.CapsuleGeometry(0.015, 0.7, 4, 8).translate(0, 0.25, 0) : new THREE.IcosahedronGeometry(0.05, 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: carrot ? 0xff7a1f : long ? 0x6b3f2e : 0xd9402c, roughness: 0.6 }));
    m.castShadow = m.receiveShadow = true;
    const o = new THREE.Group(); o.add(m); return o;
  },
};
export async function loadDecorModels(render: RenderApi): Promise<DecorLib> {
  const load = found['./decor/index.ts'];
  if (!load) return fallback;
  try { return await (await load()).loadDecor(render); } catch (e) { console.warn('[world] decorations unavailable, using stand-ins', e); return fallback; }
}
