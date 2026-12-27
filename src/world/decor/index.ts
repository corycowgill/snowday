/** Decorations: loads public/models/decor.glb once and hands out cheap clones that share geometry and materials. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { RenderApi } from '../../core/contracts';
import { decorById } from '../../core/decor';
import { CHEST_DEFAULT, DecorMaterials } from './materials';
import { animateBird } from './bird';
export { DECOR_META, decorScale, decorTransform } from './meta';
export type { DecorMeta, DecorFrame } from './meta';

/** Coal, pebbles and buttons are used in handfuls, so successive clones differ. */
const VARIANTS: Record<string, string[]> = { coal: ['coal', 'coal_b', 'coal_c'], pebble: ['pebble', 'pebble_b', 'pebble_c'] };
const BUTTON_TINTS = ['#f2442e', '#ffb000', '#17857a', '#7a4fc9'];

export interface DecorLibrary {
  /**
   * Fresh clone. `variant` picks a look for coal, pebble and button; left out, it cycles.
   * userData.update(dt) exists on animated props, userData.fitChest(lowerRadius, centreDistance) on the scarf,
   * userData.setGloved(on) on the stick (hides the finger twigs so they do not poke through a mitten).
   */
  model(def: string, variant?: number): THREE.Object3D;
}

export async function loadDecor(render: RenderApi): Promise<DecorLibrary> {
  const base = import.meta.env.BASE_URL;
  const manager = new THREE.LoadingManager();
  const ready = new Promise<void>((ok) => { manager.onLoad = ok; });
  manager.onError = (u) => console.warn('decor asset missing', u);
  const mats = new DecorMaterials(base, { uTime: render.uniforms.uTime, uChest: { value: CHEST_DEFAULT.clone() } },
    Math.min(8, render.renderer.capabilities.getMaxAnisotropy()), new THREE.TextureLoader(manager));
  manager.itemStart('decor');                          // hold onLoad until the materials have asked for their textures
  const gltf = await new GLTFLoader(manager).loadAsync(`${base}models/decor.glb`);
  const protos = new Map<string, THREE.Object3D>();
  for (const o of [...gltf.scene.children]) { prepare(o, mats); protos.set(o.name, o); }
  manager.itemEnd('decor');
  await ready;

  const count: Record<string, number> = {};
  return {
    model(def, variant) {
      const n = variant ?? (count[def] = (count[def] ?? -1) + 1);
      const list = VARIANTS[def];
      const src = protos.get(list ? list[n % list.length] : decorById(def)?.model ?? def);
      const root = new THREE.Group();
      root.name = `decor:${def}`;
      if (!src) { console.warn('decor model missing:', def); return root; }
      const inst = src.clone(true);
      root.add(inst);
      if (def === 'button') {
        const m = mats.get('plastic', BUTTON_TINTS[n % BUTTON_TINTS.length]);
        inst.traverse((o) => { if (o instanceof THREE.Mesh && o.material.name === 'decor_plastic') o.material = m; });
      }
      if (def === 'scarf') wireScarf(root, mats);
      if (def === 'stick') {
        const fingers = inst.getObjectByName('stick_fingers');
        root.userData.setGloved = (on: boolean) => { if (fingers) fingers.visible = !on; };
      }
      if (def === 'birdie') root.userData.update = animateBird(inst, n * 1.7);
      return root;
    },
  };
}

function prepare(root: THREE.Object3D, mats: DecorMaterials) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.material as THREE.Material).name;
    const g = o.geometry as THREE.BufferGeometry;
    // renamed so three does not treat the packed AO/mask pair as a texture coordinate
    if (g.attributes.uv1) { g.setAttribute('uv1x', g.attributes.uv1); g.deleteAttribute('uv1'); }
    o.material = mats.get(name);
    o.castShadow = o.receiveShadow = name !== 'bubble';
    if (name === 'bubble') o.renderOrder = 2;
  });
}

/** One chest shape per scarf instance on a shared material: the uniform is swapped right before each draw. */
function wireScarf(root: THREE.Object3D, mats: DecorMaterials) {
  const chest = CHEST_DEFAULT.clone();
  const set = (m: THREE.Material) => { mats.u.uChest.value.copy(chest); (m as THREE.ShaderMaterial).uniformsNeedUpdate = true; };
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.customDepthMaterial = mats.tailDepth;
    o.onBeforeRender = (_r, _s, _c, _g, m) => set(m);
    o.onBeforeShadow = (_r, _o, _c, _sc, _g, m) => set(m);
    o.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.25, 0), 0.75);
  });
  /** metres in the parent's space; call after setting root.scale */
  root.userData.fitChest = (lowerRadius: number, centreDistance: number) => {
    const s = root.scale.x || 1, R = lowerRadius / s;
    // tails leave the knot 0.1535 out from the axis whatever the size of the ball below
    chest.set(R, -centreDistance / s, Math.asin(Math.min(0.95, 0.1535 / Math.max(R, 0.16))));
  };
}
