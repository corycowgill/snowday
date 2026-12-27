/** Winter blades that stand up only where the snow has been stripped. A toroidal instanced patch follows the focus. */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { FIELD_GLSL, fieldUniforms } from './fieldTexture';
import { snowGlobals } from './snowShading';

const SPACING = 0.085;

function tuft(): THREE.BufferGeometry {
  // four bent, tapering blades; x = blade id, y = height 0..1, z = side
  const p: number[] = [], idx: number[] = [], seg = 3;
  for (let b = 0; b < 4; b++) {
    const o = p.length / 3;
    for (let s = 0; s < seg; s++) p.push(b, s / seg, -1, b, s / seg, 1);
    p.push(b, 1, 0);
    for (let s = 0; s < seg - 1; s++) { const i = o + s * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
    idx.push(o + seg * 2 - 2, o + seg * 2 - 1, o + seg * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(p.length), 3, true)); g.setIndex(idx);
  return g;
}

export function createGrass(u: RenderApi['uniforms']) {
  const uniforms: Record<string, THREE.IUniform> = {
    ...u, ...fieldUniforms, uSnowSoftF: snowGlobals.uSnowSoft, uGrid: { value: new THREE.Vector4(0, 0, SPACING, 160) },
  };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
        ${FIELD_GLSL}
        uniform vec4 uGrid; uniform float uTime; varying vec3 vTint;
        vec3 gh3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        float n = uGrid.w; vec2 ij = vec2(mod(float(gl_InstanceID), n), floor(float(gl_InstanceID) / n));
        vec2 c0 = floor(uGrid.xy / uGrid.z);
        vec2 id = ij + n * floor((c0 - ij) / n + .5);
        vec3 r = gh3(id), rb = gh3(id * 1.37 + position.x * 7.1 + 3.);
        vec2 root = (id + r.xy) * uGrid.z + (rb.xy - .5) * .07;
        vec4 fd = snowField(root);
        float patchy = textureLod(uSnowSoftF, root * .37, 1.).a;
        float far = 1. - smoothstep(.40, .49, length((root - uGrid.xy) / uGrid.z) / n);
        float up = (1. - smoothstep(.015, .055, fd.x)) * far * step(pondR(root), .99) * step(max(abs(root.x), abs(root.y)), 22.5);
        up *= smoothstep(.25, .5, patchy + r.z * .35);
        float H = (.05 + .11 * rb.z * rb.z + .05 * patchy) * up * (1. - .45 * fd.z);
        float ang = rb.x * 6.283, lean = .35 + .9 * rb.y;
        vec2 dir = vec2(cos(ang), sin(ang)), side = vec2(-dir.y, dir.x);
        float t = position.y, w = .0042 * (1. - t * .8) * (.7 + .6 * r.z);
        float sway = sin(uTime * 1.7 + root.x * 1.3 + root.y * .9 + rb.x * 6.) * .012 * t * t;
        vec3 blade = vec3(root.x, groundH(root) + fd.x * .6 - .004, root.y);
        blade.xz += dir * (lean * H * t * t + sway) + side * position.z * w;
        blade.y += H * t * (1. - .28 * lean * t);
        vec3 objectNormal = normalize(vec3(dir.x * -t * .5 + side.x * position.z * .5, 1., dir.y * -t * .5 + side.y * position.z * .5));
        vec3 green = mix(vec3(.085, .105, .030), vec3(.18, .21, .065), rb.z), straw = mix(vec3(.36, .25, .105), vec3(.55, .42, .20), rb.x);
        vTint = mix(green, straw, step(.52, r.x * .6 + rb.y * .4)) * (.40 + .75 * t);
        vTint = mix(vTint, vec3(.62, .66, .74), smoothstep(.55, 1., t) * .6 * (1. - uThaw) * smoothstep(.3, .8, rb.z + .25));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = blade;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nif (H < .012) gl_Position = vec4(0., 0., 2., 1.);');
    s.vertexShader = s.vertexShader.replace('uniform vec4 uGrid;', 'uniform vec4 uGrid; uniform float uThaw;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
      // blades are translucent: light both faces from above
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  // position comes from gl_InstanceID, so no per-instance attributes at all
  const base = tuft(), geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index; geo.setAttribute('position', base.getAttribute('position')); geo.setAttribute('normal', base.getAttribute('normal')); geo.instanceCount = 160 * 160;
  const plain = new THREE.Mesh(geo, mat); plain.frustumCulled = false; plain.receiveShadow = true; plain.name = 'grass';
  return {
    mesh: plain,
    setCount(n: number) { plain.visible = n > 0; geo.instanceCount = n * n; uniforms.uGrid.value.w = Math.max(1, n); },
    update(x: number, z: number) { uniforms.uGrid.value.x = x; uniforms.uGrid.value.y = z; },
  };
}
