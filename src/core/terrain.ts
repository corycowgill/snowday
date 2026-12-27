/** Shared, analytic ground truth. Render, sim, world dressing and camera must all use this. Metres, Y up. */
export const FIELD_SIZE = 48;          // snow field covers x,z in [-24, 24]
export const FIELD_RES = 512;          // cells per side
export const FIELD_CELL = FIELD_SIZE / FIELD_RES;
export const PLAY_HALF = 21;           // player / balls stay within +-PLAY_HALF

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const POND = { x: 12.5, z: 11, rx: 6, rz: 4.5 };

/** Bare ground height (no snow). Snow depth from the field sits on top of this. */
export function groundHeight(x: number, z: number): number {
  let h = 0.1 * Math.sin(x * 0.31 + 1.3) * Math.cos(z * 0.27) + 0.05 * Math.sin(x * 0.7 - z * 0.53);
  h *= smooth(3, 9, Math.hypot(x, z));                       // flat build area around the origin
  h += 2.3 * smooth(-9, -19, x) * (0.75 + 0.25 * Math.sin(z * 0.16 + 0.6)); // sledding hill, west
  const p = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
  h = h * smooth(0.95, 1.5, p) - 0.28 * (1 - smooth(0.8, 1.15, p));          // pond bowl, south-east
  const r = Math.max(Math.abs(x), Math.abs(z));
  h += 5 * Math.pow(smooth(26, 90, r), 1.3) * (0.8 + 0.35 * Math.sin(x * 0.05) * Math.cos(z * 0.043)); // far hills
  return h;
}

export function groundNormal(x: number, z: number, out = { x: 0, y: 1, z: 0 }) {
  const e = 0.1;
  const dx = (groundHeight(x + e, z) - groundHeight(x - e, z)) / (2 * e);
  const dz = (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e);
  const l = 1 / Math.hypot(dx, 1, dz);
  out.x = -dx * l; out.y = l; out.z = -dz * l;
  return out;
}
export const onPond = (x: number, z: number) =>
  Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz) < 0.92;
