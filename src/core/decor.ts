/** Decoration catalogue. `model` = node name in public/models/decor.glb. */
export type DecorSlot = 'hat' | 'nose' | 'eye' | 'mouth' | 'button' | 'arm' | 'glove' | 'neck' | 'feet' | 'extra';
export interface DecorDef {
  id: string; name: string; slot: DecorSlot; model: string;
  mass: number;          // kg
  points: number;        // base style points
  maxUse: number;        // how many the bag can hold
  insulation: number;    // 0..1 how much it protects covered snow from melting
  heat: number;          // 0..1 dark things soak up sun and melt their socket faster
  shade: number;         // m, radius of shade it casts downward (hat brim, umbrella)
  reach: number;         // m, how far mass hangs off the surface (leverage on the stack)
  embed: number;         // m, how deep it is pushed into the snow
  /** where it is found: [x, z][]; 'crate' items start in the decoration crate */
  found: 'crate' | [number, number][];
  blurb: string;
}
const D = (id: string, name: string, slot: DecorSlot, mass: number, points: number, maxUse: number,
  p: Partial<DecorDef>, blurb: string): DecorDef => ({
  id, name, slot, model: id, mass, points, maxUse,
  insulation: 0, heat: 0, shade: 0, reach: 0.03, embed: 0.03, found: 'crate', blurb, ...p,
});

export const DECOR: DecorDef[] = [
  D('carrot', 'Carrot', 'nose', 0.08, 300, 1, { reach: 0.1, embed: 0.07 }, 'The classic. Point it forward.'),
  D('coal', 'Coal Lump', 'eye', 0.05, 60, 12, { heat: 0.8, embed: 0.02 }, 'Looks sharp. Soaks up sun.'),
  D('button', 'Big Button', 'button', 0.02, 70, 8, { heat: 0.2, embed: 0.01 }, 'Fancy. Barely weighs a thing.'),
  D('pebble', 'Pebble', 'mouth', 0.04, 45, 12, { heat: 0.4, embed: 0.02, found: [[16.3, 1], [16.2, 3.2], [16.4, 4.4]] }, 'Makes a great grin.'),
  D('stick', 'Twiggy Arm', 'arm', 0.25, 220, 4, { reach: 0.45, embed: 0.14, found: [[6.6, 3.4], [8.6, 5.6], [-3.4, 14], [-17, -6]] }, 'Long arms tug on the snow.'),
  D('mitten', 'Red Mitten', 'glove', 0.06, 160, 2, { insulation: 0.3, found: [[-10.2, -13.6], [-11.6, -13.8]] }, 'Slide it onto a stick.'),
  D('scarf', 'Stripy Scarf', 'neck', 0.3, 350, 1, { insulation: 0.75, found: [[-12.4, -14]] }, 'Keeps a neck cold. Really!'),
  D('tophat', 'Top Hat', 'hat', 0.35, 400, 1, { insulation: 0.6, heat: 0.15, shade: 0.24, found: [[12.6, -11.9]] }, 'Tall, dapper, shady.'),
  D('beanie', 'Pom-Pom Beanie', 'hat', 0.12, 320, 1, { insulation: 0.8, shade: 0.05 }, 'Cosy. Keeps the cold in.'),
  D('earmuffs', 'Earmuffs', 'hat', 0.15, 280, 1, { insulation: 0.3 }, 'Hears no melting.'),
  D('bucket', 'Beach Bucket', 'hat', 0.4, 380, 1, { insulation: 0.4, shade: 0.12, found: [[13, 6.3]] }, 'Summer called. Ignore it.'),
  D('sunglasses', 'Sunglasses', 'eye', 0.05, 350, 1, { insulation: 0.05 }, 'Deal with it.'),
  D('pipe', 'Bubble Pipe', 'mouth', 0.06, 240, 1, { reach: 0.08, embed: 0.04, found: [[4.8, 12]] }, 'Blows bubbles. Very wise.'),
  D('pinecone', 'Pinecone', 'extra', 0.05, 80, 8, { heat: 0.3, found: [[-6.6, 14.2], [-1.8, 16], [1.2, 15.6], [-16, 9]] }, 'Eyebrows? Buttons? Yes.'),
  D('broom', 'Old Broom', 'arm', 0.8, 300, 1, { reach: 0.35, embed: 0.12, found: [[15.4, -11.8]] }, 'Heavy, but what a look.'),
  D('umbrella', 'Umbrella', 'extra', 0.6, 450, 1, { shade: 0.7, reach: 0.4, embed: 0.2, found: [[-2.6, -14.4]] }, 'Portable shade. Genius.'),
  D('bowtie', 'Bow Tie', 'neck', 0.04, 260, 1, {}, 'For formal occasions.'),
  D('lights', 'Fairy Lights', 'extra', 0.25, 420, 1, { heat: 0.35, insulation: 0.1 }, 'Twinkly. A tiny bit toasty.'),
  D('boots', 'Rubber Boots', 'feet', 0.9, 260, 1, { insulation: 0.1, found: [[1.6, -14.4]] }, 'Not going anywhere.'),
  D('birdie', 'Cardinal', 'extra', 0.05, 380, 1, { found: [[-3.6, 9.6]] }, 'Landed here all by itself.'),
];
export const decorById = (id: string) => DECOR.find((d) => d.id === id)!;
