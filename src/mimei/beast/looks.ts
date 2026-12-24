/** What the small dog can look like. Nothing here draws. */
export const LOOKS = {
  ears: ['fold', 'prick', 'drop'],
  cut: ['plain', 'show', 'teddy', 'summer', 'long'],
  coat: ['pepper', 'black', 'silver', 'white'],
  wear: ['none', 'scarf', 'cape', 'hanten', 'rain'],
  dye: ['indigo', 'madder', 'turmeric', 'pine', 'wisteria', 'ink', 'plain'],
} as const;
export type Looks = { [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number] };
export type Trait = keyof Looks;
export const TRAITS = Object.keys(LOOKS) as Trait[];

/** The dog as it came out of the beast. */
export const BORN: Looks = { ears: 'fold', cut: 'plain', coat: 'pepper', wear: 'none', dye: 'indigo' };

/** Whatever was remembered, with everything unknown put right. */
export function looksOf(raw: unknown): Looks {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(TRAITS.map((t) => [t, (LOOKS[t] as readonly unknown[]).includes(r[t]) ? r[t] : BORN[t]])) as Looks;
}
export const alike = (a: Looks, b: Looks, traits: readonly Trait[] = TRAITS) => traits.every((t) => a[t] === b[t]);

type Tone = [number, number, number];
/** Reflectance of the hairs: dark ones at the root, their pale band, the blackest ones (ears), the pale ones. */
export const COATS: Record<Looks['coat'], [dark: Tone, band: Tone, black: Tone, pale: Tone]> = {
  pepper: [[0.030, 0.029, 0.031], [0.30, 0.295, 0.285], [0.022, 0.021, 0.023], [0.50, 0.483, 0.452]],
  black: [[0.017, 0.016, 0.017], [0.036, 0.034, 0.034], [0.013, 0.012, 0.013], [0.043, 0.040, 0.039]],
  silver: [[0.016, 0.015, 0.017], [0.030, 0.029, 0.030], [0.013, 0.012, 0.014], [0.56, 0.552, 0.535]],
  white: [[0.47, 0.452, 0.42], [0.62, 0.60, 0.565], [0.45, 0.43, 0.395], [0.62, 0.602, 0.57]],
};
/** How far dark and pale hairs mix where the two meet: black and silver keep to themselves. */
export const MIXED: Record<Looks['coat'], number> = { pepper: 1, black: 1, silver: 0.5, white: 1 };
/** Dyes for cloth: the cloth itself, and what is drawn or lined with. */
export const DYES: Record<Looks['dye'], [cloth: Tone, line: Tone]> = {
  indigo: [[0.036, 0.060, 0.118], [0.56, 0.55, 0.51]],
  madder: [[0.205, 0.032, 0.026], [0.58, 0.52, 0.44]],
  turmeric: [[0.560, 0.300, 0.045], [0.10, 0.060, 0.030]],
  pine: [[0.050, 0.115, 0.070], [0.56, 0.54, 0.44]],
  wisteria: [[0.250, 0.185, 0.385], [0.60, 0.57, 0.60]],
  ink: [[0.028, 0.028, 0.031], [0.42, 0.055, 0.040]],
  plain: [[0.500, 0.470, 0.400], [0.055, 0.075, 0.140]],
};
