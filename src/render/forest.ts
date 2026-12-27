/** Snow-laden conifers on the hills outside the yard: two LODs, instanced, hazed into the sky gradient. */
import * as THREE from 'three';
import { groundHeight } from '@/core/terrain';
import { SKY_GLSL, skyUniforms } from './sky';

function conifer(tiers: number, sides: number): THREE.BufferGeometry {
  const pos: number[] = [], snow: number[] = [], idx: number[] = [];
  let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers, y0 = 0.10 + f * 0.80, y1 = y0 + 0.36 * (1 - f * 0.42), rad = 0.235 * Math.pow(1 - f, 0.8) + 0.028, o = pos.length / 3, tw = r() * 6;
    pos.push(0, Math.min(1, y1), 0); snow.push(1);
    for (let ring = 1; ring <= 2; ring++) for (let s = 0; s < sides; s++) {
      const a = (s / sides) * 6.2832 + tw, tip = s % 2 ? 1 : 0.70, j = 0.88 + r() * 0.24;
      const q = ring === 1 ? 0.55 : 1, rr = rad * q * (ring === 2 ? tip : 0.94) * j;
      pos.push(Math.cos(a) * rr, y1 + (y0 - y1) * (ring === 1 ? 0.62 : 1) - (ring === 2 && s % 2 ? 0.018 : 0), Math.sin(a) * rr);
      snow.push(ring === 1 ? 0.95 : s % 2 ? 0.55 : 0.1);
    }
    for (let s = 0; s < sides; s++) {
      const n = (s + 1) % sides, a = o + 1 + s, b = o + 1 + n, c = a + sides, d = b + sides;
      idx.push(o, b, a, a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSnow', new THREE.Float32BufferAttribute(snow, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function createForest(uniforms: { uSkyColor: THREE.IUniform; uGroundBounce: THREE.IUniform }) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...skyUniforms, uAmb: uniforms.uSkyColor, uBounce: uniforms.uGroundBounce },
    vertexShader: /* glsl */`attribute float aSnow; varying float vSnow; varying vec3 vN, vW; varying float vR;
      void main(){ vSnow = aSnow; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; vR = fract(instanceMatrix[3].x * 3.71 + instanceMatrix[3].z * 1.93);
        vN = normalize(mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`varying float vSnow, vR; varying vec3 vN, vW; uniform vec3 uAmb, uBounce; ${SKY_GLSL}
      float h1(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float n3d(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        vec3 n = normalize(vN); float dist = distance(vW, cameraPosition);
        float br = n3d(vW * vec3(2.2, 5., 2.2)) * .6 + n3d(vW * vec3(5., 9., 5.)) * .4;
        br = mix(.5, br, 1. - smoothstep(60., 160., dist));
        float sn = smoothstep(.50, .74, vSnow * .78 + (br - .5) * .55 + n.y * .06);
        vec3 needle = mix(vec3(.010, .040, .036), vec3(.030, .075, .050), vR) * (.55 + br);
        vec3 alb = mix(needle, vec3(.86, .85, .84), sn);
        n = normalize(n + (vec3(br, 0., -br) - vec3(.5, 0., -.5)) * .7);
        float ndl = dot(n, uSkySun);
        vec3 amb = mix(uBounce * .30, uAmb, n.y * .5 + .5) * mix(.45, 1., vSnow);
        vec3 c = alb * (uSkySunColor * max(ndl * .85 + .12, 0.) + amb * 3.1416 * .55) / 3.1416;
        gl_FragColor = vec4(aerial(c, vW, cameraPosition), 1.);
      }`,
  });
  const near: THREE.Matrix4[] = [], far: THREE.Matrix4[] = [];
  let s = 1234567; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const clump = (x: number, z: number) => Math.sin(x * 0.055 + 1.7) * Math.cos(z * 0.049 - 0.6) + 0.55 * Math.sin(x * 0.13 - z * 0.11 + 0.4);
  for (let i = 0; i < 9000 && near.length + far.length < 2300; i++) {
    const a = r() * 6.2832, d = 34 + Math.pow(r(), 0.75) * 135, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.max(Math.abs(x), Math.abs(z)) < 31) continue;
    if (clump(x, z) < 0.42 - d * 0.0052 + (r() - 0.5) * 0.35) continue;
    const h = (5.2 + r() * 5.5) * (0.75 + 0.25 * r()), w = h * (0.88 + r() * 0.35);
    q.setFromAxisAngle(up, r() * 6.28);
    const m = new THREE.Matrix4().compose(v.set(x, groundHeight(x, z) - 0.25, z), q, sc.set(w, h, w));
    (d < 72 ? near : far).push(m);
  }
  const group = new THREE.Group(); group.name = 'forest';
  for (const [list, geo] of [[near, conifer(7, 14)], [far, conifer(4, 8)]] as const) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.frustumCulled = false; group.add(im);
  }
  return group;
}
