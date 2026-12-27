/** Loose things that lie on the live snow: twigs, rabbit and bird tracks. Vertex shaders read the snow field, so they sink with it. */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { groundHeight } from '@/core/terrain';
import { TWIGS } from './dressing';
import type { Asset } from './library';
import type { Materials } from './materials';

const FIELD = /* glsl */`uniform sampler2D uFieldTex; vec4 fieldAt(vec2 p){ return textureLod(uFieldTex, (p + 24.) / 48., 0.); }`;

/** [kind, x, z, heading] along a wandering line */
function trail(out: number[][], kind: number, pts: [number, number][], step: number) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1]))), n = Math.floor(c.getLength() / step), p = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    c.getPointAt(i / n, p); c.getTangentAt(i / n, t);
    const side = kind ? (i % 2 ? 0.035 : -0.035) : Math.sin(i * 7.7) * 0.05;
    out.push([kind, p.x + t.z * side, p.z - t.x * side, Math.atan2(t.x, t.z) + Math.sin(i * 3.1) * 0.12]);
  }
}
export function createSurfaceBits(render: RenderApi, mats: Materials, twig: Asset) {
  const g = new THREE.Group(); g.name = 'surface';
  const c = twig.chunks[0], src = mats.get('bark'), mat = src.clone(), base = src.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    base.call(src, s, r); s.uniforms.uFieldTex = render.uniforms.uFieldTex;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${FIELD}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += max(0., fieldAt(instanceMatrix[3].xz).r - .012);');
  };
  mat.customProgramCacheKey = () => 'env-twig';
  const twigs = new THREE.InstancedMesh(c.geo, mat, TWIGS.length), m = new THREE.Matrix4();
  TWIGS.forEach(([x, z, a], i) => { const s = 0.55 + ((i * 0.37) % 1) * 0.7; twigs.setMatrixAt(i, m.makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, groundHeight(x, z), z)); });
  twigs.receiveShadow = true; twigs.computeBoundingSphere(); twigs.name = 'env:twigs'; g.add(twigs);

  const T: number[][] = [];
  trail(T, 0, [[19.6, 8.4], [17.4, 5.6], [15.2, 4.4], [13.6, 1.2], [14.6, -3.4], [12.4, -7.2], [10.6, -11.6]], 0.62);
  trail(T, 0, [[-20, 7.2], [-15.2, 9.4], [-11.4, 11.6], [-9.6, 14.6]], 0.6);
  trail(T, 1, [[-3.1, 10.1], [-2.5, 9.2], [-3, 8.3], [-4.1, 8.1], [-4.6, 9]], 0.1);
  trail(T, 1, [[4.3, -4.9], [3.5, -4.7], [2.7, -5.1], [2.3, -6.1]], 0.1);
  const q = new THREE.PlaneGeometry(1, 1, 2, 2).rotateX(-Math.PI / 2), dec = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    uniforms: { map: { value: mats.textures.tracks }, uFieldTex: render.uniforms.uFieldTex, uThaw: render.uniforms.uThaw },
    vertexShader: /* glsl */`${FIELD} varying vec2 vUv; varying float vK;
      void main(){ vec4 w = instanceMatrix * vec4(position, 1.); vec4 f = fieldAt(w.xz), o = fieldAt(instanceMatrix[3].xz);
        w.y += f.r + .006; w.xyz += normalize(cameraPosition - w.xyz) * .045;
        float kind = step(length(instanceMatrix[0].xyz), .12); vUv = vec2((uv.x * .98 + .01 + kind) * .5, uv.y);
        vK = smoothstep(.06, .14, o.r) * (1. - smoothstep(.12, .4, o.b)) * (1. - smoothstep(18., 30., distance(cameraPosition, w.xyz)));
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform float uThaw; varying vec2 vUv; varying float vK;
      void main(){ float a = texture2D(map, vUv).a, lip = texture2D(map, vUv + vec2(.012, .03)).a;
        float d = clamp(a - .016, 0., 1.) * vK * (1. - .5 * uThaw);
        gl_FragColor = vec4(mix(vec3(1.), vec3(.50, .49, .74), d) * (1. + .10 * max(0., lip - a) * vK), 1.); }`,
  }), T.length);
  T.forEach(([k, x, z, a], i) => { const s = k ? 0.075 : 0.26; dec.setMatrixAt(i, m.makeRotationY(a + Math.PI).scale(new THREE.Vector3(s, 1, k ? s : s * 1.3)).setPosition(x, groundHeight(x, z), z)); });
  dec.computeBoundingSphere(); dec.name = 'env:tracks'; dec.renderOrder = 1; g.add(dec);
  return g;
}
