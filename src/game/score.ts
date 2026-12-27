import type { Ball, DecorInstance, SimApi, V3 } from '../core/contracts';
import { decorById, type DecorSlot } from '../core/decor';
import { clamp, wrapPi } from './util';

export interface Bonus { label: string; points: number }
export interface Score {
  size: number; build: number; style: number; total: number;
  height: number; mass: number;
  parts: { roundness: number; packing: number; stability: number; proportions: number };
  bonuses: Bonus[]; placed: number;
}
export interface Look { balls: Ball[]; items: DecorInstance[]; has: (id: string) => number }

/** The snowman's balls bottom to top, whatever is stuck on them. */
export function lookAt(sim: SimApi, stackId: number): Look | null {
  const st = sim.stacks.get(stackId);
  if (!st) return null;
  const balls = st.balls.map((b) => sim.balls.get(b)).filter((b): b is Ball => !!b);
  if (!balls.length) return null;
  const ids = new Set(st.balls), items = [...sim.decor.values()].filter((d) => ids.has(d.ball));
  const n = new Map<string, number>();
  for (const i of items) n.set(i.def, (n.get(i.def) ?? 0) + 1);
  return { balls, items, has: (id) => n.get(id) ?? 0 };
}

const FACE: DecorSlot[] = ['nose', 'eye', 'mouth'];
/** Which way it faces: the nose decides, then the rest of the face, then buttons. Yaw as (sin, cos), or null. */
export function facing(sim: SimApi, look: Look): number | null {
  for (const slots of [['nose'], FACE, ['button', 'neck']] as DecorSlot[][]) {
    let x = 0, z = 0;
    for (const i of look.items) {
      if (!slots.includes(decorById(i.def).slot)) continue;
      const b = sim.balls.get(i.ball); if (!b) continue;
      const dx = i.pos.x - b.pos.x, dz = i.pos.z - b.pos.z, l = Math.hypot(dx, dz) || 1;
      x += dx / l; z += dz / l;
    }
    if (Math.hypot(x, z) > 0.2) return Math.atan2(x, z);
  }
  return null;
}

/** How sensible one item's spot is: 0.35 silly .. 1 spot on. Silly still earns, this is a snowman. */
export function placement(slot: DecorSlot, ballIndex: number, ballCount: number, dir: V3, off: number | null): number {
  const head = ballIndex === ballCount - 1, up = dir.y, front = off === null ? 1 : clamp(1.35 - Math.abs(off) / 1.3);
  let k = 1;
  switch (slot) {
    case 'nose': k = head ? 0.4 + 0.6 * clamp(1.3 - Math.abs(up - 0.05) * 1.8) : 0.35; break;
    case 'eye': k = head ? 0.35 + 0.65 * clamp(1.3 - Math.abs(up - 0.35) * 1.9) * front : 0.5; break; // coal also makes buttons
    case 'mouth': k = head ? 0.35 + 0.65 * clamp(1.3 - Math.abs(up + 0.3) * 1.7) * front : 0.5; break;
    case 'button': k = (!head || ballCount === 1 ? 1 : 0.5) * (0.4 + 0.6 * front); break;
    case 'hat': k = head ? 0.35 + 0.65 * clamp((up - 0.45) * 2.6) : 0.4; break;
    case 'neck': k = head ? (up < 0.15 ? 1 : 0.6) : up > 0.35 && ballIndex === ballCount - 2 ? 1 : 0.55; break;
    case 'arm': k = head && ballCount > 1 ? 0.45 : clamp(1.25 - Math.abs(up - 0.15)) * (off === null ? 1 : 0.6 + 0.4 * Math.abs(Math.sin(off))); break;
    case 'feet': k = ballIndex === 0 && up < 0.1 ? 1 : 0.5; break;
    case 'glove': case 'extra': k = 1; break;
  }
  return clamp(k, 0.35, 1);
}

const REPEAT: Partial<Record<DecorSlot, number>> = { eye: 2, mouth: 7, button: 4, arm: 2, glove: 2, extra: 4 };

function styleOf(sim: SimApi, look: Look) {
  const face = facing(sim, look), used = new Map<DecorSlot, number>(), bonuses: Bonus[] = [];
  let sum = 0;
  const eyes: { side: number; up: number }[] = [], arms: number[] = [];
  const list = look.items.map((i) => {
    const def = decorById(i.def), idx = look.balls.findIndex((b) => b.id === i.ball), b = look.balls[idx];
    const dx = i.pos.x - b.pos.x, dy = i.pos.y - b.pos.y, dz = i.pos.z - b.pos.z, l = Math.hypot(dx, dy, dz) || 1;
    const off = face === null ? null : wrapPi(Math.atan2(dx, dz) - face), dir = { x: dx / l, y: dy / l, z: dz / l };
    return { def, idx, dir, off, k: placement(def.slot, idx, look.balls.length, dir, off) };
  }).sort((a, b) => b.def.points * b.k - a.def.points * a.k);
  for (const i of list) {
    const n = used.get(i.def.slot) ?? 0; used.set(i.def.slot, n + 1);
    const cap = REPEAT[i.def.slot] ?? 1;
    sum += i.def.points * i.k * (n < cap ? 1 : 0.3 / (n - cap + 1)); // the twentieth lump of coal is not twenty times the charm
    if (i.idx === look.balls.length - 1 && i.def.id === 'coal' && i.off !== null && Math.abs(i.off) < 1.3) eyes.push({ side: i.off, up: i.dir.y });
    if (i.def.slot === 'arm' && i.off !== null) arms.push(i.off);
  }
  if (eyes.length >= 2) {
    let best = 9;
    for (let a = 0; a < eyes.length; a++) for (let b = a + 1; b < eyes.length; b++)
      best = Math.min(best, Math.abs(eyes[a].side + eyes[b].side) + Math.abs(eyes[a].up - eyes[b].up) * 2 + (Math.abs(eyes[a].side - eyes[b].side) < 0.25 ? 1 : 0));
    if (best < 0.45) bonuses.push({ label: 'Eyes actually level', points: 150 });
  }
  if (arms.length >= 2 && arms.some((a) => a > 0.5) && arms.some((a) => a < -0.5)) bonuses.push({ label: 'One arm per side', points: 150 });
  const kinds = new Set(look.items.map((i) => i.def)).size;
  if (kinds >= 4) bonuses.push({ label: `${kinds} different things`, points: Math.min(8, kinds - 3) * 60 });
  const h = look.has, face3 = (h('coal') >= 2 || h('sunglasses') > 0) && h('carrot') > 0;
  const sets: [boolean, string, number][] = [
    [face3 && (h('pebble') >= 3 || h('pipe') > 0 || h('coal') >= 5), 'A whole face', 200],
    [face3 && h('stick') >= 2 && (h('button') >= 2 || h('coal') >= 4) && h('scarf') > 0, 'By the Book', 300],
    [h('tophat') > 0 && (h('bowtie') > 0 || h('pipe') > 0), 'Old Money', 300],
    [h('sunglasses') > 0 && (h('bucket') > 0 || h('umbrella') > 0), 'Wrong Season', 300],
    [h('scarf') > 0 && h('mitten') >= 2 && (h('beanie') > 0 || h('earmuffs') > 0), 'Dressed by Gran', 350],
    [h('broom') > 0 && (h('bucket') > 0 || h('boots') > 0), 'Night Shift', 250],
    [h('lights') > 0 && (h('bowtie') > 0 || h('sunglasses') > 0), 'Life of the Party', 250],
    [h('birdie') > 0 && h('pinecone') >= 2, 'Local Wildlife', 200],
    [h('coal') >= 10, 'Hail Damage', 120],
  ];
  for (const [ok, label, points] of sets) if (ok) bonuses.push({ label, points });
  return { style: sum * 0.85 + bonuses.reduce((a, b) => a + b.points, 0), bonuses };
}

/** 3:2:1-ish: each ball 0.55-0.85 of the one below. */
export function proportions(radii: number[]): number {
  if (radii.length < 2) return 0.1;
  let k = 0;
  for (let i = 1; i < radii.length; i++) {
    const q = radii[i] / radii[i - 1];
    k += clamp(q < 0.55 ? 1 - (0.55 - q) * 2.8 : 1 - (q - 0.85) * 2.4);
  }
  k /= radii.length - 1;
  return k * (radii.length === 2 ? 0.7 : 1);
}

export function scoreStack(sim: SimApi, stackId: number): Score {
  const none: Score = { size: 0, build: 0, style: 0, total: 0, height: 0, mass: 0, parts: { roundness: 0, packing: 0, stability: 0, proportions: 0 }, bonuses: [], placed: 0 };
  const look = lookAt(sim, stackId), st = sim.stacks.get(stackId);
  if (!look || !st) return none;
  const m = look.balls.reduce((a, b) => a + b.mass, 0) || 1;
  const avg = (f: (b: Ball) => number) => look.balls.reduce((a, b) => a + f(b) * b.mass, 0) / m;
  const many = clamp((look.balls.length - 1) / 2); // one lonely ball is not craftsmanship
  const parts = {
    roundness: clamp((avg((b) => b.roundness) - 0.35) / 0.6), packing: clamp(avg((b) => b.packing) / 0.85),
    stability: clamp(st.stability / 0.8), proportions: proportions(look.balls.map((b) => b.radius)),
  };
  const size = 420 * Math.pow(Math.max(0, st.height), 1.6) + 5 * Math.pow(st.mass, 0.8);
  const build = (300 * parts.roundness + 400 * parts.packing + 500 * parts.stability + 300 * parts.proportions) * (0.25 + 0.75 * many);
  const { style, bonuses } = styleOf(sim, look);
  const r10 = (v: number) => Math.round(v / 10) * 10;
  const s = { size: r10(size), build: r10(build), style: r10(style) };
  return { ...s, total: s.size + s.build + s.style, height: st.height, mass: st.mass, parts, bonuses, placed: look.items.length };
}

/** Falling over at noon 0.7x, still standing at 20:00 1.5x. */
export const survivalFactor = (hour: number) => 0.7 + 0.8 * clamp((hour - 12) / 8);
export function starsFor(total: number, goals: readonly number[]): 0 | 1 | 2 | 3 {
  return (total >= goals[2] ? 3 : total >= goals[1] ? 2 : total >= goals[0] ? 1 : 0);
}

/** A name from how it looks. Same snowman, same name. */
export function nameFor(sim: SimApi, stackId: number): string {
  const look = lookAt(sim, stackId), st = sim.stacks.get(stackId);
  if (!look || !st) return 'Puddle Junior';
  const h = look.has, seed = Math.abs(Math.sin(st.mass * 12.9898 + st.height * 78.233 + look.items.length * 3.7)) % 1;
  const p = (...a: string[]) => a[Math.min(a.length - 1, Math.floor(seed * a.length))];
  if (look.items.length === 0) return look.balls.length === 1 ? p('Just A Ball', 'Boulder Dave') : p('Plain Jane', 'The Blank Stare', 'No-Face Norman');
  if (h('tophat') && h('pipe')) return p('Professor Drip', 'Lord Thawsby', 'Baron von Puddle');
  if (h('tophat')) return p('Sir Meltsalot', 'Mister Frostworth', 'Count Slushula');
  if (h('sunglasses') && h('bucket')) return p('Beach Bum Bob', 'Sandy Claws', 'Captain Sunburn');
  if (h('umbrella')) return p('Mary Droppins', 'Shady McShade');
  if (h('broom')) return p('Sweepy Pete', 'The Night Janitor', 'Dustin Snow');
  if (h('lights')) return p('Disco Drift', 'Sparky McFrost', 'Watts Melting');
  if (h('sunglasses')) return p('Ice Cool Carl', 'Chill Murray', 'Too Cool To Thaw');
  if (h('bucket')) return p('Buckethead Ben', 'Pail Face');
  if (h('beanie')) return p('Snowbody Special', 'Beanie Bergeron', 'Cosy Rosie');
  if (h('earmuffs')) return p('Pardon Watt', 'Muffy Frost');
  if (h('birdie')) return p('Perch Sampson', 'Birdbrain Bill');
  if (h('bowtie')) return p('Formal Norman', 'Mister Dapper Drift');
  if (h('coal') >= 8) return p('Freckles', 'Spotty Scott');
  if (st.height > 2) return p('Big Deal', 'The Abominable Showman', 'Tall Paul');
  if (st.height < 0.9) return p('Pocket Pete', 'Snow Biggie', 'Half-Pint');
  if (look.balls.length >= 4) return p('Sir Stacks', 'Quad Father');
  if (h('scarf')) return p('Scarf Ace', 'Woolly Wilson');
  if (h('carrot')) return p('Frosty Nose Best', 'Carrot Top', 'Olive Drizzle');
  return p('Slushy Sue', 'Melton John', 'Snow Way José');
}
