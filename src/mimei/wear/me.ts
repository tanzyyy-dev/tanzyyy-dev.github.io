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
  brows: ['own', 'straight', 'arch', 'thick', 'thin', 'droop', 'sharp', 'court'],
  lashes: ['own', 'long', 'full', 'cat', 'tuft', 'doll', 'snow'],
  cheeks: ['bare', 'peach', 'evening', 'freckles', 'tipsy', 'glow', MIXED],
  mark: ['none', 'blossom', 'moon', 'ring', 'stars', 'waves', 'mole'],
  mood: ['calm', 'smile', 'laugh', 'wink', 'wonder', 'wistful', 'sulk', 'drowsy'],
  lens: ['own', 'large', 'hazel', 'chestnut', 'mist', 'moss', 'water', 'violet', 'gold', 'dawn', MIXED],
  specs: ['none', 'round', 'large', 'square', 'half', 'cat', 'drop', 'single'],
  rim: ['gold', 'silver', 'black', 'shell', 'red', 'ivory', MIXED],
  glass: ['clear', 'smoke', 'umber', 'rose', 'sea', 'dusk', MIXED],
  ring: ['none', 'pearl', 'stone', 'hoop', 'drop', 'moon', 'bell', 'tassel'],
  pin: ['none', 'blossom', 'stars', 'comb', 'ribbon', 'band'],
  gem: ['pearl', 'gold', 'silver', 'coral', 'jade', 'lapis', MIXED],
} as const;
type Chosen = { [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number] };
export type Trait = keyof Chosen;
export const HUED = ['dye', 'tint', 'base', 'lips', 'eyes', 'cheeks', 'lens', 'rim', 'glass', 'gem'] as const;
export type Hued = (typeof HUED)[number];
export const hued = (t: Trait): t is Hued => (HUED as readonly Trait[]).includes(t);
/** `mix`: the colours the visitor has made, as #rrggbb. They are kept while something else is chosen. */
export type Looks = Chosen & { mix?: Partial<Record<Hued, string>>; form?: Form };
/** What can be changed in the shape of her face, each from -100 to 100; 0, or nothing at all, is the face she came back with. */
export const MEASURES = {
  outline: ['wide', 'long', 'cheek', 'cheekY', 'jaw', 'jawY', 'point', 'chin'],
  brow: ['browX', 'browY', 'browLong', 'browThick', 'browArch', 'browTilt'],
  eye: ['eyeX', 'eyeY', 'eyeWide', 'eyeOpen', 'eyeSize', 'eyeTilt'],
  nose: ['noseX', 'noseLong', 'noseWide', 'noseTall', 'noseZ', 'bridge', 'noseUp'],
  mouth: ['mouthX', 'mouthY', 'mouthWide', 'lips', 'lipTop', 'corner', 'mouthZ'],
} as const;
/** What is changed across and upwards at once, with one finger on a square; `turned` measures grow to the left or downwards. The others have a slider each. */
export const PADS = {
  outline: [['whole', 'wide', 'long'], ['cheek', 'cheek', 'cheekY'], ['jaw', 'jaw', 'jawY'], ['chin', 'point', 'chin']],
  brow: [['place', 'browX', 'browY'], ['size', 'browLong', 'browThick']],
  eye: [['place', 'eyeX', 'eyeY'], ['size', 'eyeWide', 'eyeOpen']],
  nose: [['place', 'noseX', 'noseLong'], ['size', 'noseWide', 'noseTall']],
  mouth: [['place', 'mouthX', 'mouthY'], ['size', 'mouthWide', 'lips']],
} as const satisfies Record<keyof typeof MEASURES, readonly (readonly [string, string, string])[]>;
export type Pad = (typeof PADS)[Part][number][0];
export const turned: readonly Measure[] = ['point', 'noseLong'];
export type Part = keyof typeof MEASURES;
export type Measure = (typeof MEASURES)[Part][number];
export type Form = Partial<Record<Measure, number>>;
export const PARTS = Object.keys(MEASURES) as Part[];
const ALL = Object.values(MEASURES).flat() as Measure[];
/** Whatever was given, within its limits and without what is 0. */
export function formOf(raw: unknown): Form | undefined {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  const own = ALL.map((k) => [k, typeof r[k] === 'number' && Number.isFinite(r[k]) ? Math.round(Math.min(100, Math.max(-100, r[k] as number))) : 0] as const).filter(([, v]) => v);
  return own.length ? Object.fromEntries(own) : undefined;
}
/** Another face, not too far from hers, and with nose and mouth in the middle. */
export const anyForm = (random = Math.random) => formOf(Object.fromEntries(ALL.map((k) => [k, k === 'noseX' || k === 'mouthX' ? 0 : (random() + random() - 1) * 70])));
/** The same face with one part of it as it was at first. */
export const without = (form: Form | undefined, part: Part) => formOf(Object.fromEntries(Object.entries(form ?? {}).filter(([k]) => !(MEASURES[part] as readonly string[]).includes(k))));
export const TRAITS = Object.keys(LOOKS) as Trait[];
/** What is chosen together: things to wear, and things to paint. */
export const WORN = ['wear', 'dye', 'hair', 'tint'] as const;
export const PAINTED = ['base', 'lips', 'eyes', 'lens', 'brows', 'lashes', 'cheeks', 'mark'] as const;
/** What is put on last: before the eyes, at the ears, in the hair. */
export const DECKED = ['specs', 'rim', 'glass', 'ring', 'pin', 'gem'] as const;
/** How she likes to look at people. */
export const FELT = ['mood'] as const;
/** What is drawn on the skin, in the order of the shader. */
const DRAWN = ['lips', 'eyes', 'cheeks', 'mark'] as const;

/** As one came through the night. */
export const FIRST: Looks = { wear: 'cloak', dye: 'night', hair: 'own', tint: 'black', base: 'bare', lips: 'bare', eyes: 'bare', brows: 'own', lashes: 'own', cheeks: 'bare', mark: 'none', mood: 'calm', lens: 'own', specs: 'none', rim: 'gold', glass: 'clear', ring: 'none', pin: 'none', gem: 'pearl' };
export const BARE = { base: 'bare', lips: 'bare', eyes: 'bare', brows: 'own', lashes: 'own', cheeks: 'bare', mark: 'none', lens: 'own' } as const;
export const PLAINLY = { specs: 'none', ring: 'none', pin: 'none' } as const;

/** Whatever was remembered, with everything unknown put right. */
export function looksOf(raw: unknown): Looks {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  const own = (typeof r.mix === 'object' && r.mix ? r.mix : {}) as Record<string, unknown>;
  const mix = Object.fromEntries(HUED.filter((t) => /^#[0-9a-f]{6}$/.test(String(own[t]))).map((t) => [t, own[t]]));
  const known = (t: Trait) => (LOOKS[t] as readonly unknown[]).includes(r[t]) && (r[t] !== MIXED || t in mix);
  const looks = Object.fromEntries(TRAITS.map((t) => [t, known(t) ? r[t] : FIRST[t]])) as Looks;
  const form = formOf(r.form);
  return { ...looks, ...(Object.keys(mix).length ? { mix } : {}), ...(form ? { form } : {}) };
}
export const alike = (a: Looks, b: Looks, by: readonly Trait[] = TRAITS) => by.every((t) => a[t] === b[t] && (a[t] !== MIXED || !hued(t) || a.mix?.[t] === b.mix?.[t]));
/** Under the hood there is no hair to be seen: whoever wants another one takes the hood down first. */
export function changed(now: Looks, trait: Trait, to: string): Looks {
  // Mixing begins with the colour there is.
  const mix = to === MIXED && hued(trait) ? { ...now.mix, [trait]: now.mix?.[trait] ?? seen(HUES[trait]?.[now[trait]] ?? PLAIN[trait]) } : now.mix;
  const next: { -readonly [K in keyof Looks]: Looks[K] } = looksOf({ ...now, mix, [trait]: to });
  // Who chooses the colour of something wants to see it.
  if (trait === 'rim' && next.specs === 'none') next.specs = 'round';
  if (trait === 'glass' && next.specs === 'none') next.specs = 'drop';
  if (trait === 'gem' && next.ring === 'none' && next.pin === 'none') next.ring = 'drop';
  const hidden = trait === 'hair' || trait === 'tint' || trait === 'gem' || ((trait === 'ring' || trait === 'pin') && to !== 'none');
  return hidden && next.wear === 'cloak' ? { ...next, wear: 'down' } : next;
}

/** With the hood down, if there is something under it that is to be seen. */
export const shown = (l: Looks): Looks => (l.wear === 'cloak' && (l.ring !== 'none' || l.pin !== 'none') ? { ...l, wear: 'down' } : l);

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
/**
 * Brows, in 1024ths of the skin picture: where they begin and end, counted from the middle of the face; the height of
 * their beginning, their highest point and their end; how far along that point is; half their thickness; 1: hairs, 2: only colour.
 * The face falls away to the side: what is to look level has to rise there.
 */
export const BROWS: Record<Exclude<Looks['brows'], 'own'>, [from: number, to: number, begins: number, peaks: number, ends: number, at: number, half: number, kind: 1 | 2]> = {
  straight: [35, 166, 287, 269, 260, 0.70, 9.5, 1],
  arch: [38, 172, 286, 248, 268, 0.62, 8.5, 1],
  thick: [32, 170, 288, 262, 263, 0.66, 14, 1],
  thin: [40, 176, 284, 252, 268, 0.58, 5.2, 1],
  droop: [40, 166, 266, 262, 279, 0.30, 8.5, 1],
  sharp: [36, 178, 294, 249, 246, 0.86, 9.5, 1],
  court: [54, 124, 231, 221, 219, 0.5, 15, 2],
};
/** How her lashes differ from those she was born with. */
export interface Fringe {
  /** Length above and below, as multiples; how much more of it in the middle and at the temple. */
  long: number; under: number; middle?: number; temple?: number;
  /** How far they are curled up, how closely they stick together in tufts, how thick they are. */
  curl?: number; tuft?: number; thick: number;
  tone?: Tone;
}
export const LASHES: Record<Looks['lashes'], Fringe | null> = {
  own: null,
  long: { long: 1.55, under: 1.15, curl: 0.35, thick: 1.15 },
  full: { long: 1.25, under: 1.25, curl: 0.20, thick: 2.1 },
  cat: { long: 0.95, under: 1, temple: 0.95, curl: 0.25, thick: 1.5 },
  tuft: { long: 1.25, under: 1.5, curl: 0.20, tuft: 0.72, thick: 1.5 },
  doll: { long: 1.05, under: 2.1, middle: 0.75, curl: 0.55, thick: 1.6 },
  snow: { long: 1.25, under: 1.2, curl: 0.30, thick: 1.35, tone: [0.62, 0.64, 0.68] },
};
/** Contact lenses: the colour round the pupil and at the rim, how much of her own iris they hide, how much larger they are. */
export const LENSES: Record<Exclude<Looks['lens'], typeof MIXED>, { inner: Tone; outer: Tone; cover: number; size: number }> = {
  own: { inner: [0, 0, 0], outer: [0, 0, 0], cover: 0, size: 1 },
  large: { inner: [0.030, 0.014, 0.009], outer: [0.010, 0.006, 0.005], cover: 0.8, size: 1.13 },
  hazel: { inner: [0.230, 0.110, 0.034], outer: [0.085, 0.066, 0.026], cover: 0.92, size: 1.03 },
  chestnut: { inner: [0.170, 0.066, 0.025], outer: [0.100, 0.036, 0.015], cover: 0.92, size: 1.05 },
  mist: { inner: [0.250, 0.235, 0.225], outer: [0.150, 0.155, 0.170], cover: 0.94, size: 1.04 },
  moss: { inner: [0.200, 0.180, 0.060], outer: [0.060, 0.125, 0.068], cover: 0.94, size: 1.03 },
  water: { inner: [0.150, 0.250, 0.320], outer: [0.050, 0.120, 0.250], cover: 0.95, size: 1.03 },
  violet: { inner: [0.250, 0.150, 0.330], outer: [0.120, 0.060, 0.230], cover: 0.95, size: 1.04 },
  gold: { inner: [0.520, 0.310, 0.070], outer: [0.290, 0.140, 0.026], cover: 0.96, size: 1.03 },
  dawn: { inner: [0.480, 0.210, 0.085], outer: [0.120, 0.070, 0.250], cover: 0.96, size: 1.04 },
};
export function lensOf(l: Looks) {
  const own = mixed(l, 'lens');
  return own ? { inner: own.map((v) => v * 0.62 + 0.004) as Tone, outer: own.map((v) => v * 0.36 + 0.002) as Tone, cover: 0.95, size: 1.04 } : (LENSES[l.lens as keyof typeof LENSES] ?? LENSES.own);
}
/** Frames and ornaments: their colour, and whether they are metal (1), polished (0) or shine from within like pearl (-1). */
type Finish = [tone: Tone, metal: number];
export const RIMS: Record<Exclude<Looks['rim'], typeof MIXED>, Finish> = {
  gold: [[0.720, 0.470, 0.170], 1], silver: [[0.640, 0.650, 0.670], 1], black: [[0.014, 0.013, 0.015], 0], shell: [[0.220, 0.092, 0.026], 0], red: [[0.280, 0.022, 0.018], 0], ivory: [[0.620, 0.560, 0.450], 0],
};
export const GEMS: Record<Exclude<Looks['gem'], typeof MIXED>, Finish> = {
  pearl: [[0.700, 0.660, 0.620], -1], gold: [[0.720, 0.470, 0.170], 1], silver: [[0.640, 0.650, 0.670], 1], coral: [[0.560, 0.120, 0.080], 0], jade: [[0.130, 0.330, 0.200], 0], lapis: [[0.030, 0.070, 0.300], 0],
};
/** Colour of the glass, and how much it keeps back. */
export const GLASSES: Record<Exclude<Looks['glass'], typeof MIXED>, [tone: Tone, dense: number]> = {
  clear: [[0.90, 0.93, 0.93], 0], smoke: [[0.016, 0.017, 0.020], 0.92], umber: [[0.075, 0.034, 0.014], 0.78], rose: [[0.420, 0.120, 0.130], 0.46], sea: [[0.050, 0.150, 0.230], 0.56], dusk: [[0.130, 0.060, 0.210], 0.60],
};
export function deckOf(l: Looks) {
  const [rim, glass, gem] = [mixed(l, 'rim'), mixed(l, 'glass'), mixed(l, 'gem')];
  return {
    rim: rim ? ([rim, 0] as Finish) : (RIMS[l.rim as keyof typeof RIMS] ?? RIMS.gold), shell: l.rim === 'shell' ? 1 : 0,
    glass: glass ? ([glass.map((v) => v * 0.5) as Tone, 0.62] as const) : (GLASSES[l.glass as keyof typeof GLASSES] ?? GLASSES.clear),
    gem: gem ? ([gem, 0] as Finish) : (GEMS[l.gem as keyof typeof GEMS] ?? GEMS.pearl),
  };
}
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
  lens: Object.fromEntries(Object.entries(LENSES).filter(([k]) => k !== 'own').map(([k, { inner }]) => [k, inner])),
  rim: Object.fromEntries(Object.entries(RIMS).map(([k, [tone]]) => [k, tone])),
  glass: Object.fromEntries(Object.entries(GLASSES).map(([k, [tone]]) => [k, tone])),
  gem: Object.fromEntries(Object.entries(GEMS).map(([k, [tone]]) => [k, tone])),
};
/** Where mixing begins if nothing with a colour has been chosen. */
const PLAIN: Record<Hued, Tone> = { dye: CLOTH.night[0], tint: TINTS.black, base: SKIN, lips: [0.50, 0.150, 0.155], eyes: [0.30, 0.19, 0.42], cheeks: [0.62, 0.20, 0.17], lens: LENSES.water.inner, rim: RIMS.gold[0], glass: GLASSES.sea[0], gem: GEMS.coral[0] };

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
const light = ([r, g, b]: Tone) => 0.3 * r + 0.59 * g + 0.11 * b;
/** Brows have the colour of the hair, a little softer than black and always to be told from the skin. */
export function browOf(l: Looks): Tone {
  const hair = tintOf(l);
  const skin = light(baseOf(l).tone.map((v, i) => v * SKIN[i]) as Tone);
  // Like the skin it would be lost on it: such hair is darkened there, dark and white hair stays what it is.
  const near = light(hair) / skin;
  const own = near < 1 ? Math.max(0, 1 - near / 0.55) : Math.min(1, (near - 1) / 0.7);
  return hair.map((v, i) => v * (0.5 + 0.45 * own) + [0.021, 0.014, 0.011][i]) as Tone;
}
/** Shape and colour for the shader. Her own brows under her own hair are left as they are. */
export function browsOf(l: Looks) {
  const shape = l.brows === 'own' ? null : BROWS[l.brows];
  return { shape: shape ?? [0, 0, 0, 0, 0, 0, 0, 0], tone: browOf(l), on: shape || l.tint !== 'black' ? 1 : 0 };
}
