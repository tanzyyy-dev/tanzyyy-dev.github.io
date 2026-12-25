import { DYED, DYES, MIXED, cooled, dyed, meant, pigment, seen, type Tone } from '../beast/looks';

export { MIXED, meant, seen };

/** What the visitor can wear. Nothing here draws. */
export const LOOKS = {
  wear: ['cloak', 'down', 'robe', 'haori', 'dress'],
  dye: ['night', ...DYED, MIXED],
  hair: ['own', 'bob', 'short', 'up', 'braid', 'fringe', 'wisp', 'swept', 'wave', 'tail'],
  tint: ['black', 'chestnut', 'flax', 'ash', 'indigo', MIXED],
  base: ['bare', 'even', 'dewy', 'porcelain', 'petal', 'honey', 'amber', 'umber', MIXED],
  lips: ['bare', 'cherry', 'red', 'grape', 'beetle', 'coral', 'rose', 'nude', MIXED],
  eyes: ['bare', 'wisteria', 'vermilion', 'gold', 'ink', 'petal', 'smoke', 'celadon', MIXED],
  cheeks: ['bare', 'peach', 'evening', 'freckles', 'tipsy', 'glow', MIXED],
  mark: ['none', 'blossom', 'moon', 'ring', 'stars', 'waves', 'mole'],
  mood: ['calm', 'smile', 'laugh', 'wink', 'wonder', 'wistful', 'sulk', 'drowsy'],
} as const;
type Chosen = { [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number] };
export type Trait = keyof Chosen;
export const HUED = ['dye', 'tint', 'base', 'lips', 'eyes', 'cheeks'] as const;
export type Hued = (typeof HUED)[number];
export const hued = (t: Trait): t is Hued => (HUED as readonly Trait[]).includes(t);
/** `mix`: the colours the visitor has made, as #rrggbb. They are kept while something else is chosen. */
export type Looks = Chosen & { mix?: Partial<Record<Hued, string>> };
export const TRAITS = Object.keys(LOOKS) as Trait[];
/** What is chosen together: things to wear, and things to paint. */
export const WORN = ['wear', 'dye', 'hair', 'tint'] as const;
export const PAINTED = ['base', 'lips', 'eyes', 'cheeks', 'mark'] as const;
/** How she likes to look at people. */
export const FELT = ['mood'] as const;
/** What is drawn on the skin, in the order of the shader. */
const DRAWN = ['lips', 'eyes', 'cheeks', 'mark'] as const;

/** As one came through the night. */
export const FIRST: Looks = { wear: 'cloak', dye: 'night', hair: 'own', tint: 'black', base: 'bare', lips: 'bare', eyes: 'bare', cheeks: 'bare', mark: 'none', mood: 'calm' };
export const BARE = { base: 'bare', lips: 'bare', eyes: 'bare', cheeks: 'bare', mark: 'none' } as const;

/** Whatever was remembered, with everything unknown put right. */
export function looksOf(raw: unknown): Looks {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  const own = (typeof r.mix === 'object' && r.mix ? r.mix : {}) as Record<string, unknown>;
  const mix = Object.fromEntries(HUED.filter((t) => /^#[0-9a-f]{6}$/.test(String(own[t]))).map((t) => [t, own[t]]));
  const known = (t: Trait) => (LOOKS[t] as readonly unknown[]).includes(r[t]) && (r[t] !== MIXED || t in mix);
  const looks = Object.fromEntries(TRAITS.map((t) => [t, known(t) ? r[t] : FIRST[t]])) as Looks;
  return Object.keys(mix).length ? { ...looks, mix } : looks;
}
export const alike = (a: Looks, b: Looks, by: readonly Trait[] = TRAITS) => by.every((t) => a[t] === b[t] && (a[t] !== MIXED || !hued(t) || a.mix?.[t] === b.mix?.[t]));
/** Under the hood there is no hair to be seen: whoever wants another one takes the hood down first. */
export function changed(now: Looks, trait: Trait, to: string): Looks {
  // Mixing begins with the colour there is.
  const mix = to === MIXED && hued(trait) ? { ...now.mix, [trait]: now.mix?.[trait] ?? seen(HUES[trait]?.[now[trait]] ?? PLAIN[trait]) } : now.mix;
  const next = looksOf({ ...now, mix, [trait]: to });
  return (trait === 'hair' || trait === 'tint') && next.wear === 'cloak' ? { ...next, wear: 'down' } : next;
}

/** Places in the lists above, for the shader. */
export const painted = (l: Looks) => DRAWN.map((t) => (LOOKS[t] as readonly string[]).indexOf(l[t]));

/** What lies on the whole skin: how it changes its colour, how well it covers moles and blotches, how much it shines. */
export const BASES: Record<Exclude<Looks['base'], typeof MIXED>, { tone: Tone; cover: number; dew: number }> = {
  bare: { tone: [1, 1, 1], cover: 0, dew: 0 },
  even: { tone: [1.05, 1.05, 1.04], cover: 1, dew: 0 },
  dewy: { tone: [1.07, 1.06, 1.04], cover: 0.9, dew: 1 },
  porcelain: { tone: [1.26, 1.44, 1.56], cover: 1, dew: 0.15 },
  petal: { tone: [1.24, 1.20, 1.28], cover: 1, dew: 0.2 },
  honey: { tone: [0.94, 0.84, 0.68], cover: 1, dew: 0.25 },
  amber: { tone: [0.66, 0.53, 0.40], cover: 1, dew: 0.35 },
  umber: { tone: [0.35, 0.265, 0.205], cover: 1, dew: 0.45 },
};
/** What makes up a look on her face: amounts of the movements in `moods.bin`, how far each lid is shut (less than 0: opened wide), and where head and eyes go. */
export interface Mien { smile: number; joy?: number; raise?: number; worry?: number; down?: number; pout?: number; gape?: number; lids?: [her_left: number, her_right: number]; cast?: number; heavy?: number; nod?: number; look?: number }
export const MIENS: Record<Looks['mood'], Mien | null> = {
  calm: null,
  smile: { smile: 0.85, joy: 0.30, raise: 0.15, lids: [0.05, 0.05] },
  laugh: { smile: 1, joy: 1, raise: 0.45, lids: [0.24, 0.24], nod: 0.03 },
  wink: { smile: 0.85, joy: 0.35, raise: 0.25, lids: [1, 0], nod: 0.02 },
  wonder: { smile: 0, raise: 1.2, gape: 0.70, lids: [-0.10, -0.10] },
  wistful: { smile: 0.10, worry: 0.80, down: 0.35, lids: [0.16, 0.16], cast: -0.20, nod: -0.07 },
  sulk: { smile: 0, pout: 1, worry: -0.45, down: 0.35, lids: [0.12, 0.12], nod: -0.03 },
  drowsy: { smile: 0.40, raise: 0.25, lids: [0.52, 0.52], cast: -0.22, heavy: 1, nod: -0.07 },
};
export const CLOTH: Record<Exclude<Looks['dye'], typeof MIXED>, [cloth: Tone, line: Tone]> = { night: [[0.102, 0.105, 0.131], [0.42, 0.085, 0.045]], ...DYES };
export const TINTS: Record<Exclude<Looks['tint'], typeof MIXED>, Tone> = {
  black: [0.0100, 0.0068, 0.0054],
  chestnut: [0.085, 0.034, 0.017],
  flax: [0.36, 0.215, 0.105],
  ash: [0.24, 0.235, 0.235],
  indigo: [0.020, 0.036, 0.095],
};

/** Her own skin, as an average. */
const SKIN: Tone = [0.47, 0.292, 0.222];
/** Colours for the buttons; what is not here has no colour of its own. */
export const HUES: Partial<Record<Trait, Record<string, Tone>>> = {
  base: Object.fromEntries(Object.entries(BASES).map(([b, { tone }]) => [b, tone.map((v, i) => v * SKIN[i]) as Tone])),
  dye: Object.fromEntries(Object.entries(CLOTH).map(([d, [cloth]]) => [d, cloth])),
  tint: TINTS,
  lips: { cherry: [0.55, 0.19, 0.20], red: [0.42, 0.022, 0.024], grape: [0.15, 0.018, 0.055], beetle: [0.10, 0.20, 0.07], coral: [0.60, 0.17, 0.10], rose: [0.36, 0.125, 0.135], nude: [0.45, 0.235, 0.175] },
  eyes: { wisteria: [0.30, 0.19, 0.42], vermilion: [0.50, 0.040, 0.022], gold: [0.58, 0.36, 0.13], ink: [0.012, 0.010, 0.011], petal: [0.62, 0.27, 0.27], smoke: [0.12, 0.10, 0.105], celadon: [0.17, 0.36, 0.33] },
};
/** Where mixing begins if nothing with a colour has been chosen. */
const PLAIN: Record<Hued, Tone> = { dye: CLOTH.night[0], tint: TINTS.black, base: SKIN, lips: [0.50, 0.150, 0.155], eyes: [0.30, 0.19, 0.42], cheeks: [0.62, 0.20, 0.17] };

/** A mixed colour, or none. */
export function mixed(l: Looks, t: Hued): Tone | null {
  const hex = l[t] === MIXED ? l.mix?.[t] : undefined;
  return hex ? pigment(hex) : null;
}
/** The cloth and what is drawn on it. */
export function clothOf(l: Looks): [cloth: Tone, line: Tone] {
  const own = mixed(l, 'dye');
  return own ? dyed(own) : (CLOTH[l.dye as keyof typeof CLOTH] ?? CLOTH.night);
}
/** Hair lets less light back than cloth: the palest is white hair and not paper. */
export function tintOf(l: Looks): Tone {
  const own = mixed(l, 'tint');
  return own ? (cooled(own, 1.1).map((v) => v * (1 - 0.10 * v)) as Tone) : (TINTS[l.tint as keyof typeof TINTS] ?? TINTS.black);
}
/** Skin darker than this would leave nothing of a face but its eyes. */
const DEEP: Tone = [0.115, 0.068, 0.046];
export function baseOf(l: Looks) {
  const c = mixed(l, 'base');
  return c ? { tone: c.map((v, i) => Math.hypot(v, DEEP[i]) / SKIN[i]) as Tone, cover: 1, dew: 0.25 } : (BASES[l.base as keyof typeof BASES] ?? BASES.bare);
}
