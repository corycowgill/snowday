/** Loads the env GLBs into plain {material, geometry} lists and merges placed copies into region batches. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Materials } from './materials';

const NO_CAST = new Set(['ice', 'bulb', 'window']);
export interface Chunk { mat: string; geo: THREE.BufferGeometry }
export interface Asset { name: string; chunks: Chunk[]; anchors: Record<string, [number, number, number][]>; tris: number }

/** position f32x3, normal i16x3n, uv f32x2, color (or aCap) u8x4n: 28 bytes, identical everywhere so anything can merge. */
function normalise(g: THREE.BufferGeometry, mat: string): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(), n = g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Int16Array(n * 4), U = new Float32Array(n * 2), C = new Uint8Array(n * 4);
  const { position: p, normal: nn, uv, color: c } = g.attributes as Record<string, THREE.BufferAttribute>;
  for (let i = 0; i < n; i++) {
    P[i * 3] = p.getX(i); P[i * 3 + 1] = p.getY(i); P[i * 3 + 2] = p.getZ(i);
    N[i * 4] = nn.getX(i) * 32767; N[i * 4 + 1] = nn.getY(i) * 32767; N[i * 4 + 2] = nn.getZ(i) * 32767;
    if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); }
    // square-root encode would be nicer for tints, but 8 bit linear is enough once the albedo map is on top
    C[i * 4] = c ? c.getX(i) * 255 + 0.5 : 255; C[i * 4 + 1] = c ? c.getY(i) * 255 + 0.5 : 255; C[i * 4 + 2] = c ? c.getZ(i) * 255 + 0.5 : 255;
    C[i * 4 + 3] = c && c.itemSize === 4 ? c.getW(i) * 255 + 0.5 : 0;
  }
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
  if (mat !== 'snowcap') out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  out.setAttribute(mat === 'snowcap' ? 'aCap' : 'color', new THREE.BufferAttribute(C, 4, true));
  const idx = g.index!; out.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx.array) : new Uint16Array(idx.array), 1));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

export async function loadAssets(names: string[]): Promise<Map<string, Asset>> {
  const loader = new GLTFLoader(), out = new Map<string, Asset>();
  await Promise.all(names.map(async (name) => {
    const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/env/${name}.glb`);
    const a: Asset = { name, chunks: [], anchors: {}, tris: 0 };
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      if (typeof o.userData.anchors === 'string') a.anchors = JSON.parse(o.userData.anchors);
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = (m.material as THREE.Material).name.replace(/\.\d+$/, '');
      a.chunks.push({ mat, geo: normalise(m.geometry, mat) });
      a.tris += m.geometry.index!.count / 3;
      m.geometry.dispose();
    });
    out.set(name, a);
  }));
  return out;
}

const v = new THREE.Vector3(), nm = new THREE.Matrix3();
/** Collects placed assets per region and material; `build` bakes each bucket to one mesh. */
export class Batcher {
  private buckets = new Map<string, { mat: string; region: string; items: { geo: THREE.BufferGeometry; m: THREE.Matrix4; tint?: THREE.Color }[] }>();
  constructor(private readonly mats: Materials) {}
  add(a: Asset, m: THREE.Matrix4, region: string, tint?: THREE.Color) {
    for (const c of a.chunks) {
      const k = `${region}|${c.mat}`;
      let b = this.buckets.get(k);
      if (!b) this.buckets.set(k, b = { mat: c.mat, region, items: [] });
      b.items.push({ geo: c.geo, m: m.clone(), tint });
    }
  }
  build(parent: THREE.Object3D, castShadow: (region: string) => boolean = () => true) {
    for (const b of this.buckets.values()) {
      let nv = 0, ni = 0;
      for (const i of b.items) { nv += i.geo.attributes.position.count; ni += i.geo.index!.count; }
      const P = new Float32Array(nv * 3), N = new Int16Array(nv * 4), C = new Uint8Array(nv * 4), cap = b.mat === 'snowcap';
      const U = cap ? null : new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let vo = 0, io = 0;
      for (const { geo, m, tint } of b.items) {
        const p = geo.attributes.position, n = geo.attributes.normal, c = geo.attributes[cap ? 'aCap' : 'color'], cnt = p.count;
        nm.getNormalMatrix(m);
        for (let i = 0; i < cnt; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m); P.set([v.x, v.y, v.z], (vo + i) * 3);
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); const q = (vo + i) * 4;
          N[q] = v.x * 32767; N[q + 1] = v.y * 32767; N[q + 2] = v.z * 32767;
        }
        C.set(c.array as Uint8Array, vo * 4);
        if (tint && !cap) for (let i = vo * 4; i < (vo + cnt) * 4; i += 4) { C[i] *= tint.r; C[i + 1] *= tint.g; C[i + 2] *= tint.b; }
        U?.set(geo.attributes.uv.array as Float32Array, vo * 2);
        const src = geo.index!.array; for (let i = 0; i < src.length; i++) I[io + i] = src[i] + vo;
        vo += cnt; io += src.length;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
      if (U) g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      g.setAttribute(cap ? 'aCap' : 'color', new THREE.BufferAttribute(C, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1));
      const mesh = new THREE.Mesh(g, this.mats.get(b.mat));
      mesh.name = `env:${b.region}:${b.mat}`; mesh.matrixAutoUpdate = false;
      // caps lie on things that already cast; only the roof's is big enough to matter
      mesh.castShadow = castShadow(b.region) && !NO_CAST.has(b.mat) && b.mat !== 'gloss' && (b.region === 'house' ? b.mat === 'snowcap' || b.mat === 'paint' : b.mat !== 'snowcap');
      mesh.receiveShadow = b.mat !== 'bulb';
      if (b.mat === 'ice') mesh.renderOrder = 2;
      parent.add(mesh);
    }
    this.buckets.clear();
  }
}
/** Un-merged copy, for things that move or that want their own culling. */
export function assetGroup(a: Asset, mats: Materials): THREE.Group {
  const g = new THREE.Group(); g.name = a.name;
  for (const c of a.chunks) {
    const m = new THREE.Mesh(c.geo, mats.get(c.mat));
    m.castShadow = !NO_CAST.has(c.mat) && c.mat !== 'snowcap' && !(c.mat === 'bark' && a.name.startsWith('pine')); m.receiveShadow = true; g.add(m);
  }
  return g;
}
export function instanced(a: Asset, mats: Materials, ms: THREE.Matrix4[], parent: THREE.Object3D, shadow: boolean) {
  for (const c of a.chunks) {
    const im = new THREE.InstancedMesh(c.geo, mats.get(c.mat), ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = shadow && c.mat === 'needles'; im.receiveShadow = true; im.name = `env:${a.name}:${c.mat}`; im.computeBoundingSphere(); parent.add(im);
  }
}
