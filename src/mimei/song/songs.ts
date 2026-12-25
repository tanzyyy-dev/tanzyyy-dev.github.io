/** The music of this museum, as it lies in the ring of stones. */
export interface Song {
  id: string;
  /** Recordings that sound together. */
  files: string[];
  /** Brings all of them to the same loudness. */
  gain: number;
  /** It has an end; the others go round. */
  once?: boolean;
  /** Seconds after which the next one may follow while somebody only listens. */
  turn: number;
  /** Where the night stands while it plays: 0 is the night, 1 the morning. */
  dawn: number;
  /** Colour of the light it throws on the sea. */
  hue: [number, number, number];
}

export const SONGS: Song[] = [
  { id: 'night', files: ['part1', 'part2', 'part3', 'part4', 'part5', 'part6'], gain: 0.47, turn: 128, dawn: 0, hue: [0.72, 0.84, 1.0] },
  { id: 'finale', files: ['finale'], gain: 0.63, once: true, turn: 114, dawn: 0.62, hue: [1.0, 0.74, 0.46] },
  { id: 'dawn', files: ['dawn'], gain: 0.84, turn: 128, dawn: 0.5, hue: [1.0, 0.80, 0.62] },
  { id: 'small', files: ['small'], gain: 0.75, once: true, turn: 39, dawn: 0.56, hue: [1.0, 0.86, 0.58] },
  { id: 'battle1', files: ['battle1'], gain: 0.74, turn: 93, dawn: 0.1, hue: [1.0, 0.42, 0.20] },
  { id: 'battle2', files: ['battle2'], gain: 0.74, turn: 113, dawn: 0.24, hue: [1.0, 0.56, 0.28] },
  { id: 'deep', files: ['deep'], gain: 0.84, turn: 144, dawn: 0, hue: [0.34, 0.86, 0.96] },
  { id: 'race', files: ['race'], gain: 0.84, turn: 122, dawn: 0.34, hue: [0.86, 0.78, 1.0] },
  { id: 'parade', files: ['parade'], gain: 0.75, once: true, turn: 144, dawn: 0.08, hue: [1.0, 0.68, 0.36] },
  { id: 'words', files: ['words'], gain: 0.84, turn: 145, dawn: 0.2, hue: [0.94, 0.90, 0.80] },
  { id: 'climb', files: ['climb'], gain: 0.84, turn: 133, dawn: 0.44, hue: [1.0, 0.78, 0.82] },
  { id: 'dream', files: ['dream'], gain: 0.74, turn: 96, dawn: 0.02, hue: [0.70, 0.80, 1.0] },
  { id: 'romp', files: ['romp'], gain: 0.94, turn: 96, dawn: 0.56, hue: [0.86, 1.0, 0.62] },
];
/** What sounds on the plaza in the morning as long as nobody wishes for something else. */
export const USUAL = 'dawn';
export const song = (id?: string) => SONGS.find((s) => s.id === id) ?? SONGS.find((s) => s.id === USUAL)!;

/** The ring: floor, stones, and what lies between them. South, where one arrives, is angle 0. */
export const RING = { r: 10.4, y: 0.9, stones: 8.4, lamps: 3.1, start: 6.35 };
/** The lantern that leads home. */
export const GATE = { x: 0.95, z: 8.65 };
export const stoneAt = (i: number) => {
  const a = -((i + 0.5) / SONGS.length) * Math.PI * 2;
  return { x: Math.sin(a) * RING.stones, z: Math.cos(a) * RING.stones, a };
};
/** The six small lamps of the first song. */
export const lampAt = (i: number) => {
  const a = Math.PI - ((i + 0.5) / 6) * Math.PI * 2;
  return { x: Math.sin(a) * RING.lamps, z: Math.cos(a) * RING.lamps };
};
