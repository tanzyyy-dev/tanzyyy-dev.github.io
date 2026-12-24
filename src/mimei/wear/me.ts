import { DYES, LOOKS as DOG, type Looks as DogLooks } from '../beast/looks';

/** What the visitor can wear. Nothing here draws. */
export const LOOKS = {
  wear: ['cloak', 'down', 'robe', 'haori', 'dress'],
  dye: ['night', ...DOG.dye],
  hair: ['own', 'bob', 'short', 'up', 'braid'],
  tint: ['black', 'chestnut', 'flax', 'ash', 'indigo'],
  lips: ['bare', 'cherry', 'red', 'grape', 'beetle'],
  eyes: ['bare', 'wisteria', 'vermilion', 'gold', 'ink'],
  cheeks: ['bare', 'peach', 'evening', 'freckles'],
  mark: ['none', 'blossom', 'moon', 'ring', 'stars', 'waves'],
} as const;
export type Looks = { [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number] };
export type Trait = keyof Looks;
export const TRAITS = Object.keys(LOOKS) as Trait[];
/** What is chosen together: things to wear, and things to paint. */
export const WORN = ['wear', 'dye', 'hair', 'tint'] as const;
export const PAINTED = ['lips', 'eyes', 'cheeks', 'mark'] as const;

/** As one came through the night. */
export const FIRST: Looks = { wear: 'cloak', dye: 'night', hair: 'own', tint: 'black', lips: 'bare', eyes: 'bare', cheeks: 'bare', mark: 'none' };

/** Whatever was remembered, with everything unknown put right. */
export function looksOf(raw: unknown): Looks {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(TRAITS.map((t) => [t, (LOOKS[t] as readonly unknown[]).includes(r[t]) ? r[t] : FIRST[t]])) as Looks;
}
export const alike = (a: Looks, b: Looks, by: readonly Trait[] = TRAITS) => by.every((t) => a[t] === b[t]);
/** Under the hood there is no hair to be seen: whoever wants another one takes the hood down first. */
export function changed(now: Looks, trait: Trait, to: string): Looks {
  const next = looksOf({ ...now, [trait]: to });
  return (trait === 'hair' || trait === 'tint') && next.wear === 'cloak' ? { ...next, wear: 'down' } : next;
}

/** Places in the lists above, for the shader. */
export const painted = (l: Looks) => PAINTED.map((t) => (LOOKS[t] as readonly string[]).indexOf(l[t]));

type Tone = [number, number, number];
export const CLOTH: Record<Looks['dye'], [cloth: Tone, line: Tone]> = { night: [[0.102, 0.105, 0.131], [0.42, 0.085, 0.045]], ...(DYES as Record<DogLooks['dye'], [Tone, Tone]>) };
export const TINTS: Record<Looks['tint'], Tone> = {
  black: [0.0100, 0.0068, 0.0054],
  chestnut: [0.085, 0.034, 0.017],
  flax: [0.36, 0.215, 0.105],
  ash: [0.24, 0.235, 0.235],
  indigo: [0.020, 0.036, 0.095],
};

/** Colours for the buttons; what is not here has no colour of its own. */
export const HUES: Partial<Record<Trait, Record<string, Tone>>> = {
  dye: Object.fromEntries(LOOKS.dye.map((d) => [d, CLOTH[d][0]])),
  tint: TINTS,
  lips: { cherry: [0.55, 0.19, 0.20], red: [0.42, 0.022, 0.024], grape: [0.15, 0.018, 0.055], beetle: [0.10, 0.20, 0.07] },
  eyes: { wisteria: [0.30, 0.19, 0.42], vermilion: [0.50, 0.040, 0.022], gold: [0.58, 0.36, 0.13], ink: [0.012, 0.010, 0.011] },
};
