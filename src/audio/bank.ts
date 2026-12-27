import manifest from './bank.json';

export interface Clip { t: number; d: number; m?: number }
export type BankName = 'sfx' | 'music';
export type SfxName = keyof typeof manifest.sfx;
export type InstName = keyof typeof manifest.music;
export const SFX = manifest.sfx as Record<SfxName, Clip[]>;
export const INST = manifest.music as Record<InstName, Clip[]>;
export const RATE = manifest.rate;

export interface Bank { sfx: AudioBuffer; music: AudioBuffer }

/** Decodes through an offline context, so nothing touches the real one before the first gesture. */
export async function loadBank(): Promise<Bank> {
  const get = async (name: BankName) => {
    // older Safari cannot open Ogg
    const ogg = !!new Audio().canPlayType('audio/ogg; codecs=opus'); let why: unknown;
    for (const ext of ogg ? ['ogg', 'm4a'] : ['m4a', 'ogg']) {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}audio/${name}.${ext}`);
        if (!res.ok) throw new Error(`audio/${name}.${ext}: ${res.status}`);
        return await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await res.arrayBuffer());
      } catch (e) { why = e; }
    }
    throw why;
  };
  const [sfx, music] = await Promise.all([get('sfx'), get('music')]);
  return { sfx, music };
}

/** Nearest multisample and the playback rate that tunes it to `midi`. */
export function pickNote(name: InstName, midi: number): { clip: Clip; rate: number } {
  const clips = INST[name];
  let best = clips[0];
  for (const c of clips) if (Math.abs(c.m! - midi) < Math.abs(best.m! - midi)) best = c;
  return { clip: best, rate: 2 ** ((midi - best.m!) / 12) };
}
