/** The score as data. Original tune in F major ("Snow Big Deal"), with a D minor cousin for the timelapse. */

/** bass: midi root; third/fifth: bass intervals; pad: mid-register voicing */
export interface Chord { bass: number; third: number; fifth: number; pad: number[] }
const c = (bass: number, pad: number[], third = 4, fifth = 7): Chord => ({ bass, third, fifth, pad });
export const CH: Record<string, Chord> = {
  F: c(41, [57, 60, 65, 67]), 'F/A': c(33, [57, 60, 65], 3, 8), 'F/C': c(36, [57, 60, 65], 5, 9), Am7: c(33, [55, 60, 64], 3),
  Bb: c(34, [57, 62, 65]), Bbm6: c(34, [58, 61, 67], 3), Bdim: c(35, [56, 62, 65], 3, 6), C: c(36, [55, 60, 64]), C7: c(36, [58, 60, 64]),
  Csus: c(36, [58, 60, 65], 5), Dm7: c(38, [57, 60, 65], 3), Dm: c(38, [57, 62, 65], 3), Dm9: c(38, [57, 60, 64], 3), Gm7: c(31, [58, 62, 65], 3),
  'G7/B': c(35, [59, 62, 65], 3, 8), A7: c(33, [55, 61, 64]),
};

/** [beat, length, midi] */
export type Note = [number, number, number];
export interface Section { chords: string[]; melody: Note[] }
/** "beat:len:midi beat:len:midi | next bar" keeps the tune readable */
const mel = (s: string): Note[] => s.split('|').flatMap((bar, i) => bar.trim().split(/\s+/).filter(Boolean).map((x): Note => {
  const [b, l, m] = x.split(':').map(Number);
  return [i * 4 + b, l, m];
}));

// The hook: a scamper up to a held step, then a falling answer; bar 3 repeats it over a warmer chord.
const HOOK = '0:.5:72 .5:.5:74 1:1:77 2:.5:81 2.5:1:79 3.5:.5:77 | 0:1.4:76 1.5:1.3:72 3.5:.5:69 | '
  + '0:.5:70 .5:.5:74 1:1:77 2:.5:81 2.5:1:79 3.5:.5:77 | 0:1.4:79 1.5:.5:76 2:1.2:72';
const S = {
  A: { chords: ['F', 'Am7', 'Bb', 'C', 'Dm7', 'Am7', 'Gm7 C7', 'F'],
    melody: mel(`${HOOK} | 0:.5:74 .5:.5:77 1:1:81 2:.5:84 2.5:1:81 3.5:.5:79 | 0:1:77 1:.5:76 1.5:1.4:72 3:.5:72 3.5:.5:74
      | 0:.5:70 .5:.5:74 1:.9:77 2:.5:76 2.5:1:79 3.5:.5:76 | 0:2.2:77`) },
  A2: { chords: ['F', 'Am7', 'Bb', 'C', 'Dm7', 'F/A', 'Bb Bbm6', 'F'],
    melody: mel(`${HOOK} | 0:.5:74 .5:.5:77 1:1:81 2:.5:84 2.5:1:81 3.5:.5:79 | 0:1.4:77 1.5:.5:79 2:1.6:81
      | 0:.9:74 1:.9:77 2:1:73 3:.5:77 3.5:.5:79 | 0:2.6:77`) },
  B: { chords: ['Bb', 'C', 'Am7', 'Dm7', 'Bb', 'Bdim', 'F/C', 'Csus C7'],
    melody: mel(`0:1.4:86 1.5:.5:84 2:.9:81 3:.9:77 | 0:1.4:79 1.5:.5:81 2:.9:79 3:.9:76 | 0:1.4:84 1.5:.5:81 2:.9:76 3:.9:79 | 0:2.8:81
      | 0:1.4:86 1.5:.5:84 2:.9:81 3:.9:77 | 0:1.4:86 1.5:.5:83 2:.9:80 3:.9:77 | 0:.9:84 1:.5:81 1.5:.5:79 2:.9:77 3:.9:81 | 0:2.4:79`) },
  C: { chords: ['Dm9', 'G7/B', 'Gm7', 'C7', 'Dm9', 'G7/B', 'Bb Bbm6', 'Csus'],
    melody: mel(`1:.5:69 1.5:.5:74 2:1.8:76 | 0:.9:77 1:.5:74 1.5:2:71 | 1:.5:70 1.5:.5:74 2:1.8:77 | 0:.9:76 1:.5:74 1.5:2:72
      | 1:.5:69 1.5:.5:74 2:1.8:81 | 0:.9:79 1:.5:77 1.5:2:74 | 0:.9:74 1:.9:77 2:.9:73 3:.9:77 | 0:2.4:79`) },
  // timelapse
  S: { chords: ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'Gm7', 'A7'],
    melody: mel(`0:.5:69 .5:.5:72 1:1:74 2:.5:77 2.5:1:76 3.5:.5:74 | 0:1.4:77 1.5:1.3:74 3.5:.5:70
      | 0:.5:69 .5:.5:72 1:1:77 2:.5:81 2.5:1:79 3.5:.5:77 | 0:1.4:79 1.5:1.6:76
      | 0:.5:74 .5:.5:77 1:1:81 2:.5:84 2.5:1:82 3.5:.5:81 | 0:1.4:82 1.5:.5:81 2:1.5:77
      | 0:.9:79 1:.9:82 2:.5:81 2.5:1:79 3.5:.5:77 | 0:1.4:76 1.5:2:73`) },
  S2: { chords: ['Bb', 'C', 'Dm', 'F/A', 'Bb', 'C', 'A7', 'A7'],
    melody: mel(`0:2.8:74 3:.9:77 | 0:2.8:76 3:.9:79 | 0:1.9:77 2:1.9:81 | 0:2.8:84 3:.9:81
      | 0:1.4:86 1.5:.5:84 2:1.8:82 | 0:1.4:84 1.5:.5:82 2:1.8:79 | 0:2.8:81 3:.9:79 | 0:1.9:76 2:1.4:73`) },
};
export type SectionName = keyof typeof S;
export const SONG: Record<SectionName, Section> = S;

/** chord for a beat inside a bar; two chords in one bar split it in half */
export function chordAt(section: Section, bar: number, beat: number): Chord {
  const names = section.chords[bar].split(' ');
  return CH[names[names.length > 1 && beat >= 2 ? 1 : 0]];
}

export type Lead = 'clarinet' | 'accordion' | 'kalimba' | 'glock' | 'horn' | 'none';
export interface Part { name: SectionName; lead: Lead; double?: Lead }
/** The long form: 18 eight-bar sections with changing soloists, over five minutes before it comes round again. */
export const BUILD_FORM: Part[] = [
  { name: 'A', lead: 'clarinet' }, { name: 'A2', lead: 'clarinet', double: 'glock' }, { name: 'B', lead: 'accordion' },
  { name: 'A2', lead: 'kalimba', double: 'glock' }, { name: 'C', lead: 'none' }, { name: 'B', lead: 'clarinet' },
  { name: 'A', lead: 'kalimba' }, { name: 'A2', lead: 'accordion' }, { name: 'B', lead: 'clarinet', double: 'glock' },
  { name: 'C', lead: 'clarinet' }, { name: 'A', lead: 'none' }, { name: 'A2', lead: 'accordion', double: 'glock' },
  { name: 'B', lead: 'none' }, { name: 'C', lead: 'accordion' }, { name: 'A', lead: 'glock' },
  { name: 'A2', lead: 'clarinet' }, { name: 'B', lead: 'accordion', double: 'glock' }, { name: 'A2', lead: 'clarinet', double: 'accordion' },
];
export const TITLE_FORM: Part[] = [
  { name: 'A', lead: 'glock' }, { name: 'A2', lead: 'clarinet' }, { name: 'B', lead: 'clarinet', double: 'glock' },
  { name: 'C', lead: 'kalimba' }, { name: 'B', lead: 'accordion' }, { name: 'A2', lead: 'clarinet', double: 'glock' },
];
export const SURVIVAL_FORM: Part[] = [
  { name: 'S', lead: 'clarinet', double: 'accordion' }, { name: 'S2', lead: 'horn' },
  { name: 'S', lead: 'horn', double: 'clarinet' }, { name: 'S2', lead: 'clarinet', double: 'glock' },
];
