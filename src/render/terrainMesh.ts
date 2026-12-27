/**
 * Geometry clipmap: nested square rings, each twice as coarse, snapped to its own grid and morphed into the next one,
 * so there are no cracks, no T-junctions and no swimming when the focus moves. One draw call.
 */
import * as THREE from 'three';

export const LEVELS = 7;
export const clipUniforms = {
  uClip: { value: Array.from({ length: LEVELS }, () => new THREE.Vector3()) },   // centre xz, spacing
  uClipCentre: { value: new THREE.Vector2() },
  uClipHalf: { value: 96 },                                                       // cells from centre to rim
};
/** position = (grid x, level, grid z); aCell = quad centre for quads that may lie under the finer ring, or 1e4 */
export const CLIP_GLSL = /* glsl */`
attribute vec2 aCell;
uniform vec3 uClip[${LEVELS}]; uniform vec2 uClipCentre; uniform float uClipHalf;
bool clipVertex(out vec2 xz, out float cell){
  xz = vec2(0.); cell = 1.;
  bool keep = true;
  int L = int(position.y + .5);
  vec3 c = uClip[L]; vec2 g = position.xz;
  xz = c.xy + g * c.z; cell = c.z;
  vec2 q = abs(xz - uClipCentre) / (uClipHalf * c.z);
  float m = smoothstep(.72, .94, max(q.x, q.y));
  xz -= mod(g, 2.) * c.z * m; cell *= 1. + m;
  if (L > 0 && aCell.x < 5e3) {
    vec2 o = abs(c.xy + aCell * c.z - uClip[L - 1].xy);
    if (max(o.x, o.y) < uClipHalf * .5 * c.z) keep = false;
  }
  return keep;
}
`;

export function clipGeometry(N: number): THREE.BufferGeometry {
  const H = N / 2, Q = N / 4, pos: number[] = [], cell: number[] = [], idx: number[] = [];
  for (let L = 0; L < LEVELS; L++) {
    const map = new Map<number, number>();
    const v = (x: number, z: number) => {
      const k = (z + H) * (N + 1) + x + H; let i = map.get(k);
      if (i === undefined) { i = pos.length / 3; pos.push(x, L, z); cell.push(1e4, 1e4); map.set(k, i); }
      return i;
    };
    for (let z = -H; z < H; z++) for (let x = -H; x < H; x++) {
      const cx = Math.abs(x + 0.5), cz = Math.abs(z + 0.5), m = Math.max(cx, cz);
      if (L > 0 && m < Q - 1) continue;
      let a: number, b: number, c: number, d: number;
      if (L > 0 && m < Q + 1) {
        a = pos.length / 3; b = a + 1; c = a + 2; d = a + 3;
        pos.push(x, L, z, x + 1, L, z, x, L, z + 1, x + 1, L, z + 1);
        for (let i = 0; i < 4; i++) cell.push(x + 0.5, z + 0.5);
      } else { a = v(x, z); b = v(x + 1, z); c = v(x, z + 1); d = v(x + 1, z + 1); }
      idx.push(a, c, d, a, d, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(pos.length), 3, true));   // computed in the shader; three only checks it exists
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cell, 2));
  g.setIndex(idx);
  return g;
}

export function updateClip(N: number, base: number, x: number, z: number) {
  clipUniforms.uClipHalf.value = N / 2; clipUniforms.uClipCentre.value.set(x, z);
  for (let L = 0, s = base; L < LEVELS; L++, s *= 2) clipUniforms.uClip.value[L].set(Math.round(x / (2 * s)) * 2 * s, Math.round(z / (2 * s)) * 2 * s, s);
}
