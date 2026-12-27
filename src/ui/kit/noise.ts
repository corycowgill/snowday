/** One tileable RGBA noise texture: R soft fbm, G fine crinkle, B per-texel white, A wide blotches. */
import * as THREE from 'three';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export { rng };
export function makeNoise(size = 256): THREE.DataTexture {
  const r = rng(77), d = new Uint8Array(size * size * 4);
  const octave = (cells: number) => {
    const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r();
    return (x: number, y: number) => {
      const fx = (x / size) * cells, fy = (y / size) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = ix % cells, b = (ix + 1) % cells, c = (iy % cells) * cells, e = ((iy + 1) % cells) * cells;
      return (g[c + a] * (1 - tx) + g[c + b] * tx) * (1 - ty) + (g[e + a] * (1 - tx) + g[e + b] * tx) * ty;
    };
  };
  const o4 = octave(4), o8 = octave(8), o16 = octave(16), o32 = octave(32), o64 = octave(64), p3 = octave(3);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    d[i] = 255 * (o4(x, y) * 0.45 + o8(x, y) * 0.28 + o16(x, y) * 0.17 + o32(x, y) * 0.1);
    d[i + 1] = 255 * (o16(x, y) * 0.4 + o32(x, y) * 0.35 + o64(x, y) * 0.25);
    d[i + 2] = 255 * r(); d[i + 3] = 255 * p3(x, y);
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true; return t;
}
