import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { FIELD_GLSL, RELIEF_GLSL, SOCKET_GLSL } from './glslField';
import { MICRO_GLSL, SURF_GLSL } from './glslSurface';
import { depthUniforms, NOISE_GLSL, noiseUniforms } from './noise3d';
import { snowMaterial } from './snowLight';

export const MAX_SOCK = 20;
const v4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
export type BallUniforms = ReturnType<typeof makeUniforms>;
export const shared = { uFlow: { value: 0 }, uDetail: { value: 1 } };

function makeUniforms(r: RenderApi) {
  const t = () => ({ value: null as THREE.Texture | null });
  return {
    ...noiseUniforms(), ...shared, uTime: r.uniforms.uTime,
    uSurf0: t(), uSurf1: t(), uSurf2: t(),
    uCen: { value: v4s(3) }, uShp: { value: v4s(3) }, uPlane: { value: v4s(3) }, uK: { value: [0, 0, 0] },
    uRot: { value: [new THREE.Matrix3(), new THREE.Matrix3(), new THREE.Matrix3()] },
    uGround: { value: new THREE.Vector4() }, ...depthUniforms(r), uMat: { value: v4s(3) }, uMat2: { value: v4s(3) },
    uOrigin: { value: new THREE.Vector3() }, uCrack: { value: 0 }, uCrackO: { value: v4s(3) },
    uSock: { value: v4s(MAX_SOCK) }, uSockP: { value: v4s(MAX_SOCK) }, uSockN: { value: 0 },
    uHi: { value: 0 },
  };
}

const VERT_PARS = NOISE_GLSL + FIELD_GLSL + RELIEF_GLSL + SOCKET_GLSL;
const VERT_SOLVE = /* glsl */ `
  vec3 bN, bW, bP = solveAny(position, bN, bW);
  { vec4 mc = macro(bP, bW, bN.y); vec3 sg = vec3(0); vec2 so = sockets(bP, bN, sg);
    float keep = 1.-bW.z*.7; bP += bN*(mc.w*keep + so.x*.8); }`;

export function createBallMaterial(r: RenderApi) {
  const u = makeUniforms(r);
  const mat = snowMaterial(r, {
    key: 'snowball', uniforms: u, vertexPars: 'varying vec3 vP;' + VERT_PARS,
    vertexNormal: VERT_SOLVE + '\nvec3 objectNormal = bN;', vertexPos: 'vec3 transformed = bP; vP = bP;',
    sparkP: 'uRot[0]*transformed', sparkN: 'uRot[0]*objectNormal',
    pars: 'varying vec3 vP; uniform float uHi;' + NOISE_GLSL + FIELD_GLSL + RELIEF_GLSL + SOCKET_GLSL + MICRO_GLSL + SURF_GLSL,
    surf: /* glsl */ `
      vec3 fN, fW; gGY = uGround.y>0. ? groundAt(vP.xz) : 0.; field(vP, fN, fW); fN = normalize(fN);
      vec3 toCam = cameraPosition-(vP+uOrigin); float fD = length(toCam); vec3 vV = toCam/fD;
      SnowSurf ss = shadeSnow(vP, fN, fW, vV, fD);
      if(uHi>.001) ss.emis += vec3(1.,.62,.22)*uHi*pow(1.-clamp(dot(fN,vV),0.,1.),2.2)*(.75+.25*sin(uTime*5.));`,
  });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking });
  depth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <clipping_planes_pars_vertex>', '#include <clipping_planes_pars_vertex>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_SOLVE + '\nvec3 transformed = bP;');
  };
  depth.customProgramCacheKey = () => 'snowballDepth';
  return { mat, depth, u };
}

let sphere: THREE.BufferGeometry | null = null;
/** unit cube-sphere, tan-warped so cells stay even; vertices are directions only */
export function cubeSphere(n = 64): THREE.BufferGeometry {
  if (sphere) return sphere;
  const pos: number[] = [], idx: number[] = [], w = (i: number) => Math.tan((i / n * 2 - 1) * Math.PI / 4);
  for (let f = 0; f < 6; f++) {
    const b = pos.length / 3;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const a = w(i), c = w(j);
      const v = [[1, c, -a], [-1, c, a], [a, 1, -c], [a, -1, c], [a, c, 1], [-a, c, -1]][f], l = 1 / Math.hypot(v[0], v[1], v[2]);
      pos.push(v[0] * l, v[1] * l, v[2] * l);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const p = b + j * (n + 1) + i;
      idx.push(p, p + 1, p + n + 2, p, p + n + 2, p + n + 1);
    }
  }
  // apron: polar rings tagged by a length of 2..3, see solveApron
  const A = 72, K = 16, b0 = pos.length / 3;
  for (let j = 0; j <= K; j++) for (let i = 0; i < A; i++) { const a = i / A * 2 * Math.PI, l = 2 + j / K; pos.push(Math.cos(a) * l, 0, Math.sin(a) * l); }
  for (let j = 0; j < K; j++) for (let i = 0; i < A; i++) { const p = b0 + j * A + i, q = b0 + j * A + (i + 1) % A; idx.push(p, q, q + A, p, q + A, p + A); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', g.getAttribute('position'));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  return (sphere = g);
}
