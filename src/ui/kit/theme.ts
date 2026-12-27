/** sRGB colours, 0..1 triples. The overlay is composited in display space. */
export type RGB = readonly [number, number, number];
export const hex = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const C = {
  snow: hex(0xfff6ec), snowShade: hex(0xb7b4e6), plum: hex(0x2b1b4a), plumLit: hex(0x4e3690), plumDeep: hex(0x1a0f30),
  tomato: hex(0xf2442e), tomatoDeep: hex(0xa8231c), marigold: hex(0xffb000), marigoldDeep: hex(0xc97400),
  spruce: hex(0x0f5c55), spruceLit: hex(0x1f8a7c), mint: hex(0xbdebe0), blush: hex(0xffc3a8), bark: hex(0x6b3f2e),
  cream: hex(0xfff1dc), wool: hex(0xf3e4cd), sky: hex(0x8fb8f0), ice: hex(0xa9c8ff), good: hex(0x4fc79a), steel: hex(0xb9c2d6),
  white: hex(0xffffff), black: hex(0x000000), grey: hex(0x8d86a3), lilac: hex(0xc9bfee),
} as const;
export const mixInto = (o: number[], a: RGB, b: RGB, t: number) => {
  o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t;
  return o as unknown as RGB;
};
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 0..1 -> overshooting ease */
export const backOut = (t: number, k = 1.70158) => { const u = clamp01(t) - 1; return 1 + (k + 1) * u * u * u + k * u * u; };
export const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;
