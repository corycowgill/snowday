/** Two small tiling 3D textures (rgb = gradient, a = value) that drive all snow micro-relief. */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { FIELD_GLSL, fieldUniforms } from '@/render/fieldTexture';
import { detailTextures } from '@/render/noiseTex';
import { snowGlobals } from '@/render/snowShading';

const N = 64, N3 = N * N * N;
export interface SnowNoise { fbm: THREE.Data3DTexture; grain: THREE.Data3DTexture; fbmG: number; grainG: number; sample(which: 0 | 1, x: number, y: number, z: number): number }
let cached: SnowNoise | null = null;

const hash = (x: number, y: number, z: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul(s, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

function perlin(out: Float32Array, period: number, amp: number, seed: number) {
  const P3 = period ** 3, gx = new Float32Array(P3), gy = new Float32Array(P3), gz = new Float32Array(P3);
  for (let z = 0, i = 0; z < period; z++) for (let y = 0; y < period; y++) for (let x = 0; x < period; x++, i++) {
    const t = hash(x, y, z, seed) * Math.PI * 2, c = hash(x, y, z, seed + 1) * 2 - 1, s = Math.sqrt(1 - c * c);
    gx[i] = Math.cos(t) * s; gy[i] = Math.sin(t) * s; gz[i] = c;
  }
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), st = period / N;
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const px = x * st, py = y * st, pz = z * st, x0 = px | 0, y0 = py | 0, z0 = pz | 0;
    const fx = px - x0, fy = py - y0, fz = pz - z0, u = f(fx), v = f(fy), w = f(fz);
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const a = k & 1, b = (k >> 1) & 1, c = k >> 2;
      const g = ((z0 + c) % period) * period * period + ((y0 + b) % period) * period + ((x0 + a) % period);
      sum += (gx[g] * (fx - a) + gy[g] * (fy - b) + gz[g] * (fz - c)) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
    }
    out[i] += sum * amp;
  }
}

function worley(out: Float32Array, cells: number) {
  const st = cells / N;
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const px = x * st, py = y * st, pz = z * st, cx = px | 0, cy = py | 0, cz = pz | 0;
    let acc = 0;
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ix = cx + a, iy = cy + b, iz = cz + c;
      const wx = (ix + cells) % cells, wy = (iy + cells) % cells, wz = (iz + cells) % cells;
      const dx = ix + hash(wx, wy, wz, 5) - px, dy = iy + hash(wx, wy, wz, 6) - py, dz = iz + hash(wx, wy, wz, 7) - pz;
      acc += Math.exp(-9 * (dx * dx + dy * dy + dz * dz));   // soft-min keeps granules rounded
    }
    out[i] = Math.sqrt(Math.max(0, -Math.log(acc + 1e-6) / 9 + 0.18));
  }
  for (let i = 0; i < N3; i++) out[i] = -out[i];
}

function pack(v: Float32Array): { tex: THREE.Data3DTexture; g: number } {
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < N3; i++) { lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); }
  const g = new Float32Array(N3 * 3), M = N - 1, inv = 1 / (hi - lo);
  let mx = 0;
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const at = (a: number, b: number, c: number) => v[((c & M) * N + (b & M)) * N + (a & M)];
    g[i * 3] = (at(x + 1, y, z) - at(x - 1, y, z)) * inv * N / 2;
    g[i * 3 + 1] = (at(x, y + 1, z) - at(x, y - 1, z)) * inv * N / 2;
    g[i * 3 + 2] = (at(x, y, z + 1) - at(x, y, z - 1)) * inv * N / 2;
    mx = Math.max(mx, Math.abs(g[i * 3]), Math.abs(g[i * 3 + 1]), Math.abs(g[i * 3 + 2]));
  }
  const d = new Uint8Array(N3 * 4);
  for (let i = 0; i < N3; i++) {
    for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round((g[i * 3 + k] / mx * 0.5 + 0.5) * 254);
    d[i * 4 + 3] = Math.round((v[i] - lo) * inv * 255);
  }
  const tex = new THREE.Data3DTexture(d, N, N, N);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return { tex, g: mx };
}

export function snowNoise(): SnowNoise {
  if (cached) return cached;
  const a = new Float32Array(N3), b = new Float32Array(N3);
  perlin(a, 4, 1, 11); perlin(a, 8, 0.45, 23); worley(b, 10);
  const pa = pack(a), pb = pack(b);
  const da = pa.tex.image.data as Uint8Array, db = pb.tex.image.data as Uint8Array, M = N - 1;
  // same trilinear value the GPU sees, so props can sit exactly on the rendered relief
  const sample = (which: 0 | 1, x: number, y: number, z: number) => {
    const d = which ? db : da, px = x * N - 0.5, py = y * N - 0.5, pz = z * N - 0.5;
    const x0 = Math.floor(px), y0 = Math.floor(py), z0 = Math.floor(pz), fx = px - x0, fy = py - y0, fz = pz - z0;
    let s = 0;
    for (let k = 0; k < 8; k++) {
      const a = k & 1, b = (k >> 1) & 1, c = k >> 2;
      s += d[((((z0 + c) & M) * N + ((y0 + b) & M)) * N + ((x0 + a) & M)) * 4 + 3]
        * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz);
    }
    return s / 255;
  };
  return (cached = { fbm: pa.tex, grain: pb.tex, fbmG: pa.g, grainG: pb.g, sample });
}

export const NOISE_GLSL = /* glsl */ `
uniform sampler3D uNFbm, uNGrain; uniform vec2 uNG;
vec4 nFbm(vec3 p){ vec4 t=texture(uNFbm,p); return vec4((t.rgb*255./254.*2.-1.)*uNG.x,t.a); }
vec4 nGrain(vec3 p){ vec4 t=texture(uNGrain,p); return vec4((t.rgb*255./254.*2.-1.)*uNG.y,t.a); }
`;
export const noiseUniforms = () => {
  const n = snowNoise();
  return { uNFbm: { value: n.fbm }, uNGrain: { value: n.grain }, uNG: { value: new THREE.Vector2(n.fbmG, n.grainG) } };
};

/** Snow depth as the ground material draws it (render/fieldTexture.ts re-steepens trail walls), so our edges meet the visible snow. */
export const DEPTH_GLSL = FIELD_GLSL.slice(0, FIELD_GLSL.indexOf('float sm(')) + 'float snowDepth(vec2 p){ return snowField(p).x; }\n';
export const depthUniforms = (r: RenderApi) => {
  if (!snowGlobals.uSnowSoft.value) snowGlobals.uSnowSoft.value = detailTextures().soft;
  return { ...fieldUniforms, uFieldTex: r.uniforms.uFieldTex, uSnowSoftF: snowGlobals.uSnowSoft };
};
/** CPU twin; ref = undisturbed depth nearby */
export function depthSeen(d: number, ref: number) {
  const r = Math.min(1.3, d / Math.max(ref, 0.02)), t = Math.min(1, Math.max(0, (r - 0.14) / 0.72)), s = t * t * (3 - 2 * t);
  return Math.max(ref, 0.02) * (r + Math.max(s, r - 0.86)) * 0.5;
}
