/** The last choice in a row of colours: one the visitor has mixed. */
export const MIXED = 'mixed';
export const DYED = ['indigo', 'madder', 'turmeric', 'pine', 'wisteria', 'ink', 'plain'] as const;
/** What the small dog can look like. Nothing here draws. */
export const LOOKS = {
  ears: ['fold', 'prick', 'drop'],
  cut: ['plain', 'show', 'teddy', 'summer', 'long'],
  coat: ['pepper', 'black', 'silver', 'white'],
  wear: ['none', 'scarf', 'cape', 'hanten', 'rain'],
  dye: [...DYED, MIXED],
} as const;
type Chosen = { [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number] };
export type Trait = keyof Chosen;
/** `mix`: the dye the visitor has made, as #rrggbb. It is kept while another one is chosen. */
export type Looks = Chosen & { mix?: string };
export const TRAITS = Object.keys(LOOKS) as Trait[];

/** The dog as it came out of the beast. */
export const BORN: Looks = { ears: 'fold', cut: 'plain', coat: 'pepper', wear: 'none', dye: 'indigo' };

/** Whatever was remembered, with everything unknown put right. */
export function looksOf(raw: unknown): Looks {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  const mix = /^#[0-9a-f]{6}$/.test(String(r.mix)) ? String(r.mix) : undefined;
  const looks = Object.fromEntries(TRAITS.map((t) => [t, (LOOKS[t] as readonly unknown[]).includes(r[t]) && (r[t] !== MIXED || mix) ? r[t] : BORN[t]])) as Looks;
  return mix ? { ...looks, mix } : looks;
}
/** Mixing begins with the colour there is. */
export function changed(now: Looks, trait: Trait, to: string): Looks {
  const start = now.mix ?? seen(DYES[now.dye as keyof typeof DYES][0]);
  return looksOf({ ...now, [trait]: to, mix: to === MIXED ? start : now.mix });
}
export const alike = (a: Looks, b: Looks, traits: readonly Trait[] = TRAITS) => traits.every((t) => a[t] === b[t] && (a[t] !== MIXED || a.mix === b.mix));

export type Tone = [number, number, number];
/** Reflectance of the hairs: dark ones at the root, their pale band, the blackest ones (ears), the pale ones. */
export const COATS: Record<Looks['coat'], [dark: Tone, band: Tone, black: Tone, pale: Tone]> = {
  pepper: [[0.030, 0.029, 0.031], [0.30, 0.295, 0.285], [0.022, 0.021, 0.023], [0.50, 0.483, 0.452]],
  black: [[0.017, 0.016, 0.017], [0.036, 0.034, 0.034], [0.013, 0.012, 0.013], [0.043, 0.040, 0.039]],
  silver: [[0.016, 0.015, 0.017], [0.030, 0.029, 0.030], [0.013, 0.012, 0.014], [0.56, 0.552, 0.535]],
  white: [[0.47, 0.452, 0.42], [0.62, 0.60, 0.565], [0.45, 0.43, 0.395], [0.62, 0.602, 0.57]],
};
/** How far dark and pale hairs mix where the two meet: black and silver keep to themselves. */
export const BLENDS: Record<Looks['coat'], number> = { pepper: 1, black: 1, silver: 0.5, white: 1 };
/** Dyes for cloth: the cloth itself, and what is drawn or lined with. */
export const DYES: Record<(typeof DYED)[number], [cloth: Tone, line: Tone]> = {
  indigo: [[0.036, 0.060, 0.118], [0.56, 0.55, 0.51]],
  madder: [[0.205, 0.032, 0.026], [0.58, 0.52, 0.44]],
  turmeric: [[0.560, 0.300, 0.045], [0.10, 0.060, 0.030]],
  pine: [[0.050, 0.115, 0.070], [0.56, 0.54, 0.44]],
  wisteria: [[0.250, 0.185, 0.385], [0.60, 0.57, 0.60]],
  ink: [[0.028, 0.028, 0.031], [0.42, 0.055, 0.040]],
  plain: [[0.500, 0.470, 0.400], [0.055, 0.075, 0.140]],
};

/** How a reflectance looks on a button, and which one is meant by a colour on the screen. */
export const seen = (c: readonly number[]) => `#${c.map((v) => Math.round(255 * Math.min(1, 1.25 * v) ** (1 / 2.2)).toString(16).padStart(2, '0')).join('')}`;
export const meant = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2 / 1.25) as Tone;
const luma = ([r, g, b]: Tone) => 0.3 * r + 0.59 * g + 0.11 * b;
/** Nothing in this world is darker than soot. */
export const pigment = (hex: string) => meant(hex).map((v) => Math.max(v, 0.006)) as Tone;
/** The light of the morning is warm. Half of that is taken back, or a grey one has mixed would turn brown. */
export const cooled = (c: Tone, bright: number) => c.map((v, i) => v * [0.84, 1, 1.24][i] * bright) as Tone;
/** Cloth of a mixed colour. What is drawn on it is light or dark, whichever can be seen. */
export function dyed(own: Tone, sunny = true): [cloth: Tone, line: Tone] {
  const c = sunny ? cooled(own, 0.78) : (own.map((v) => 0.8 * v) as Tone);
  return [c, luma(c) < 0.22 ? [0.56, 0.54, 0.48] : (c.map((v) => 0.035 + 0.09 * v) as Tone)];
}
/** The side of the dog that is seen in the dressing room lies in the light of the sky, not of the sun. */
export const clothOf = (l: Looks) => (l.dye === MIXED ? dyed(pigment(l.mix ?? '#808080'), false) : DYES[l.dye]);
