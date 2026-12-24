import type { Under } from '../core/ground';
import { LOOKS } from '../beast/looks';
import type { Collider } from '../world/kit';

/** The dressing room as numbers: a round floor on the sea, a standing water, and the cloths around it. */
const { sin, cos, PI } = Math;
export const FLOOR = { r: 6.6, y: 0.9 };
/** The low stone on which one is looked at. */
export const STAND = { r: 1.05, y: 1.02 };
/** Where the standing water is, seen from the middle; the morning sun rises to the right behind it. */
export const FACING = 0.66;
export const MIRROR = { r: 4.7, high: 1.62, wide: 1.28 };
const at = (a: number, r: number) => ({ x: sin(FACING + a) * r, z: cos(FACING + a) * r, a: FACING + a });
export const mirror = at(0, MIRROR.r);
/** One length of cloth for every dye. */
export const CLOTHS = LOOKS.dye.map((dye, i) => ({ dye, ...at(0.98 + (i * (2 * PI - 1.96)) / (LOOKS.dye.length - 1), 5.75) }));
/** The lantern that leads home, between two of them. */
export const HOME = at(PI - 0.36, 5.3);
/** Where the visitor arrives, with a gap between the cloths behind them for the eyes, and where they stand while the dog is looked at. */
export const START = { ...at(PI + 0.36, 3.5), heading: FACING + 0.25 };
export const ASIDE = at(-2.35, 1.95);
/** Where the dog sits while the visitor is looked at. */
export const BESIDE = at(1.22, 1.5);

/** Half the width of a cloth's frame. */
export const FRAME = 0.86;
export const floors: Under[] = [
  { kind: 'disc', x: 0, z: 0, r0: 0, r1: FLOOR.r - 0.3, y: FLOOR.y },
  { kind: 'disc', x: 0, z: 0, r0: 0, r1: STAND.r, y: STAND.y },
];
export const colliders: Collider[] = [
  ...CLOTHS.flatMap(({ x, z, a }) => [-1, -0.33, 0.33, 1].map((k) => ({ kind: 'cyl' as const, x: x + cos(a) * FRAME * k, z: z - sin(a) * FRAME * k, r: 0.22, y0: 0, y1: 4 }))),
  ...[-1, -0.5, 0, 0.5, 1].map((k) => ({ kind: 'cyl' as const, x: mirror.x + cos(FACING) * 1.5 * k, z: mirror.z - sin(FACING) * 1.5 * k, r: 0.34, y0: 0, y1: 4 })),
  { kind: 'cyl', x: HOME.x, z: HOME.z, r: 0.32, y0: 0, y1: 3 },
];
