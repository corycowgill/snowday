/** Loads kid.glb and exposes bones whose rest rotations are all identity, so poses are written in plain character space. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { RenderApi } from '@/core/contracts';
import { loadKidMaterials } from './materials';

export const SIDES = ['L', 'R'] as const;
export type MorphName = 'open' | 'smile' | 'grimace' | 'sad' | 'puff' | 'ooh' | 'blinkA' | 'blinkB' | 'squint' | 'wide' | 'lidsad' | 'browUp' | 'browDown' | 'browSad';

export interface Rig {
  root: THREE.Group;                         // placed at the kid's feet, yawed
  bones: Record<string, THREE.Bone>;
  /** rest offset of a bone from its parent */
  off: Record<string, THREE.Vector3>;
  /** rest position in character space */
  rest: Record<string, THREE.Vector3>;
  setMorph(n: MorphName, v: number): void;
  eye: { uPupil: { value: number }; uLid: { value: number } };
  meshes: THREE.SkinnedMesh[];
}

export async function loadRig(r: RenderApi): Promise<Rig> {
  const [gltf, mats] = await Promise.all([
    new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/kid.glb`),
    loadKidMaterials(Math.min(8, r.renderer.capabilities.getMaxAnisotropy()))]);
  const root = new THREE.Group(); root.name = 'kid'; root.add(gltf.scene);
  const bones: Rig['bones'] = {}, off: Rig['off'] = {}, rest: Rig['rest'] = {}, meshes: THREE.SkinnedMesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) { bones[o.name] = o as THREE.Bone; off[o.name] = o.position.clone(); rest[o.name] = o.getWorldPosition(new THREE.Vector3()); }
    const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) meshes.push(m);
  });
  const slots = new Map<MorphName, { a: number[]; i: number }[]>();
  for (const m of meshes) {
    const kind = m.name.replace('kid_', ''), mat = mats[kind];
    if (!mat) throw new Error(`kid: no material for ${m.name}`);
    m.material = mat; m.castShadow = kind !== 'eye' && kind !== 'mouth' && kind !== 'brow' && kind !== 'metal'; m.receiveShadow = true; m.frustumCulled = false;
    for (const [n, i] of Object.entries(m.morphTargetDictionary ?? {})) {
      const k = n as MorphName; if (!slots.has(k)) slots.set(k, []); slots.get(k)!.push({ a: m.morphTargetInfluences!, i });
    }
  }
  return {
    root, bones, off, rest, meshes, eye: mats.eye.userData.uniforms,
    setMorph(n, v) { const s = slots.get(n); if (s) for (let k = 0; k < s.length; k++) s[k].a[s[k].i] = v; },
  };
}
