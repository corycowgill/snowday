/** Snow field on the GPU: RGBA16F, only dirty rects uploaded, plus a 64² map of the local undisturbed depth. */
import * as THREE from 'three';
import type { SnowField } from '@/core/contracts';
import { FIELD_RES, POND } from '@/core/terrain';

const REF = 64, BLOCK = FIELD_RES / REF;

export const fieldUniforms = {
  uFieldRef: { value: null as THREE.Texture | null },
  uOuterDepth: { value: 0.26 },
};

/**
 * snowField(p): x depth, y wetness, z compaction, w depth / local undisturbed depth.
 * The 9 cm cells are smoothed with a B-spline, edge-warped, then re-steepened so rolled trails keep crisp crumbling walls.
 */
export const FIELD_GLSL = /* glsl */`
uniform sampler2D uFieldTex, uFieldRef, uSnowSoftF; uniform float uOuterDepth;
vec4 fieldCubic(vec2 p){
  vec2 t = (p + 24.) / 48. * ${FIELD_RES}. - .5, i = floor(t), f = t - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - f); w0 = w0 * w0 * w0 / 6.;
  vec2 w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 u0 = (i - 1. + w1 / a + .5) / ${FIELD_RES}., u1 = (i + 1. + w3 / b + .5) / ${FIELD_RES}.;
  return (textureLod(uFieldTex, u0, 0.) * a.x + textureLod(uFieldTex, vec2(u1.x, u0.y), 0.) * b.x) * a.y
       + (textureLod(uFieldTex, vec2(u0.x, u1.y), 0.) * a.x + textureLod(uFieldTex, u1, 0.) * b.x) * b.y;
}
/** shared, slowly varying part: xy edge warp, z undisturbed depth, w blend to the depth outside the field */
vec4 fieldLocal(vec2 p){
  vec2 e = abs(p);
  return vec4((textureLod(uSnowSoftF, p * .31, 2.).rg - .5) * .15, max(textureLod(uFieldRef, (p + 24.) / 48., 0.).r, .02), smoothstep(22.6, 23.7, max(e.x, e.y)));
}
vec4 snowFieldAt(vec2 p, vec4 l){
  vec4 f = fieldCubic(p + l.xy);
  float r = clamp(f.r / l.z, 0., 1.3), s = smoothstep(.14, .86, r);
  return vec4(mix(l.z * mix(r, max(s, r - .86), .5), uOuterDepth, l.w), mix(f.g, .02, l.w), f.b * (1. - l.w), mix(r, 1., l.w));
}
vec4 snowField(vec2 p){ return snowFieldAt(p, fieldLocal(p)); }
float sm(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float pondR(vec2 p){ return length((p - vec2(${POND.x.toFixed(1)}, ${POND.z.toFixed(1)})) / vec2(${POND.rx.toFixed(1)}, ${POND.rz.toFixed(1)})); }
/** mirror of core/terrain.ts groundHeight */
float groundH(vec2 q){
  float h = .1 * sin(q.x * .31 + 1.3) * cos(q.y * .27) + .05 * sin(q.x * .7 - q.y * .53);
  h *= sm(3., 9., length(q));
  h += 2.3 * (1. - sm(-19., -9., q.x)) * (.75 + .25 * sin(q.y * .16 + .6));
  float p = pondR(q);
  h = h * sm(.95, 1.5, p) - .28 * (1. - sm(.8, 1.15, p));
  float r = max(abs(q.x), abs(q.y));
  h += 5. * pow(sm(26., 90., r), 1.3) * (.8 + .35 * sin(q.x * .05) * cos(q.y * .043));
  return h;
}
`;

const toHalf = THREE.DataUtils.toHalfFloat;

export function createFieldTexture(renderer: THREE.WebGLRenderer) {
  const data = new Uint16Array(FIELD_RES * FIELD_RES * 4), ref = new Float32Array(REF * REF), refBlur = new Uint16Array(REF * REF);
  const one = toHalf(1);
  for (let i = 3; i < data.length; i += 4) data[i] = one;
  const make = () => {
    const t = new THREE.DataTexture(data, FIELD_RES, FIELD_RES, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false;
    return t;
  };
  // `staging` never reaches the GPU; it only describes the CPU rows for the sub-image copy
  const live = make(), staging = make(); live.needsUpdate = true;
  const refTex = new THREE.DataTexture(refBlur, REF, REF, THREE.RedFormat, THREE.HalfFloatType);
  refTex.minFilter = refTex.magFilter = THREE.LinearFilter; refTex.needsUpdate = true;
  fieldUniforms.uFieldRef.value = refTex;
  const box = new THREE.Box2(), at = new THREE.Vector3();
  let first = true, seen: SnowField | null = null;

  const maxOver = (x: number, z: number) => {
    let m = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const a = Math.min(REF - 1, Math.max(0, x + i)), b = Math.min(REF - 1, Math.max(0, z + j));
      const v = ref[b * REF + a]; if (v > m) m = v;
    }
    return m;
  };

  return {
    texture: live,
    update(field: SnowField) {
      let d = field.dirty;
      if (field !== seen) { seen = field; d = { x0: 0, z0: 0, x1: FIELD_RES, z1: FIELD_RES }; }
      if (!d) return;
      const x0 = Math.max(0, d.x0 | 0), z0 = Math.max(0, d.z0 | 0), x1 = Math.min(FIELD_RES, Math.ceil(d.x1)), z1 = Math.min(FIELD_RES, Math.ceil(d.z1));
      field.clearDirty();
      if (x1 <= x0 || z1 <= z0) return;
      const { depth, wetness, compaction } = field;
      for (let z = z0; z < z1; z++) {
        let i = z * FIELD_RES + x0, k = i * 4;
        for (let x = x0; x < x1; x++, i++, k += 4) {
          data[k] = toHalf(depth[i]); data[k + 1] = toHalf(wetness[i]); data[k + 2] = toHalf(compaction[i]);
        }
      }
      const bx0 = (x0 / BLOCK) | 0, bz0 = (z0 / BLOCK) | 0, bx1 = Math.ceil(x1 / BLOCK), bz1 = Math.ceil(z1 / BLOCK);
      for (let b = bz0; b < bz1; b++) for (let a = bx0; a < bx1; a++) {
        let m = 0;
        for (let z = b * BLOCK; z < (b + 1) * BLOCK; z++) for (let x = a * BLOCK, i = z * FIELD_RES + x; x < (a + 1) * BLOCK; x++, i++) if (depth[i] > m) m = depth[i];
        ref[b * REF + a] = m;
      }
      for (let b = Math.max(0, bz0 - 1); b < Math.min(REF, bz1 + 1); b++) for (let a = Math.max(0, bx0 - 1); a < Math.min(REF, bx1 + 1); a++) refBlur[b * REF + a] = toHalf(maxOver(a, b));
      refTex.needsUpdate = true;                          // 8 kB
      if ((x1 - x0) * (z1 - z0) > FIELD_RES * FIELD_RES * 0.5) {
        let s = 0, n = 0;                                 // rim average carries on outside the field
        for (let i = 0; i < FIELD_RES; i += 4) for (const e of [8, FIELD_RES - 9]) { s += depth[e * FIELD_RES + i] + depth[i * FIELD_RES + e]; n += 2; }
        fieldUniforms.uOuterDepth.value = s / n;
      }
      if (first) { live.needsUpdate = true; first = false; return; }
      box.min.set(x0, z0); box.max.set(x1, z1); at.set(x0, z0, 0);
      renderer.copyTextureToTexture(staging, live, box, at);
    },
  };
}
