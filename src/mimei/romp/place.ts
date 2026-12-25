import { clamp, mix } from '../core/director';
import type { Under } from '../core/ground';
import type { Collider } from '../world/kit';

/** The meadow as numbers: an island of grass in the morning sea, with a pond, a hill, and a few old stones to play on. */
const { sin, cos, atan2, hypot, exp, max } = Math;
/** One can wade as far as `r`. */
export const LAND = { r: 17.4, wade: -0.07 };
export const POND = { x: 6.3, z: 2.2, r: 3.3 };
export const TREE = { x: -6.4, z: 6.2, r: 0.42 };
/** A flat stone that the sun warms. */
export const SLAB = { x: -1.3, z: 0.6, r: 1.05, high: 0.3 };
/** Fallen columns, low enough to leap over; `a` is the way they lie. */
export const LOGS = [
  { x: 2.2, z: 7.9, a: 1.15, long: 1.5, r: 0.24 },
  { x: -7.6, z: -3.4, a: -0.55, long: 1.35, r: 0.22 },
];
/** Two pillars and a lintel; `a` is the way through. */
export const ARCH = { x: 7.6, z: -6.2, a: -0.75, half: 1.0, r: 0.3 };
export const PILLARS = [-1, 1].map((k) => ({ x: ARCH.x + cos(ARCH.a) * ARCH.half * k, z: ARCH.z - sin(ARCH.a) * ARCH.half * k, r: ARCH.r }));
/** The lantern that leads home, and the place where one arrives, looking into the sun. */
export const HOME = { x: 3.1, z: -11.4, a: -0.3 };
export const START = { x: -0.6, z: -9.6, heading: 0.12 };
/** Where the grass is soft enough to roll in, and where there is shade. */
export const SOFT = [{ x: -3.6, z: -4.6 }, { x: 1.4, z: 3.9 }, { x: -9.6, z: 1.8 }, { x: 3.6, z: -4.4 }];
export const SHADE = { x: -4.6, z: 4.6 };

const soft = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const shore = (a: number) => 14.7 + 0.7 * sin(a * 3 + 1) + 0.45 * sin(a * 5 + 0.4);
/** Metres of land between here and the sea; less than nothing out there. */
export const inland = (x: number, z: number) => shore(atan2(x, z)) - hypot(x, z);
/** Where there is sand to dig in: a few steps from the water. */
export const SAND = [-2.1, 0.75, 2.75].map((a) => ({ x: sin(a) * (shore(a) - 1.5), z: cos(a) * (shore(a) - 1.5) }));
/** Height of the ground, also where it lies under water. */
export function land(x: number, z: number) {
  const t = inland(x, z);
  const beach = t < 0 ? max(-0.6, t * 0.16) : 0.95 * (1 - exp(-t * 0.27));
  const hill = 1.05 * exp(-((x - TREE.x) ** 2 + (z - TREE.z) ** 2) / 21);
  const swell = 0.15 * sin(x * 0.36 + 1) * cos(z * 0.31) + 0.05 * sin(x * 0.83 + z * 0.55);
  const h = beach + (hill + swell) * soft(0, 5, t);
  const d = hypot(x - POND.x, (z - POND.z) * 1.12) + 0.25 * sin(3 * atan2(x - POND.x, z - POND.z));
  return mix(h, -0.24, soft(POND.r + 1.9, POND.r - 1.3, d));
}
/** What feet stand on. */
export const under = (x: number, z: number) => max(land(x, z), LAND.wade);
export const wet = (x: number, z: number) => land(x, z) < -0.005;
export const slab = land(SLAB.x, SLAB.z) + SLAB.high;

/** Round things that everybody goes around. */
export const ROUND = [TREE, ...PILLARS, { x: HOME.x, z: HOME.z, r: 0.32 }];
export const floors: Under[] = [
  { kind: 'field', r: LAND.r, at: under, wet },
  { kind: 'disc', x: SLAB.x, z: SLAB.z, r0: 0, r1: SLAB.r, y: slab },
];
export const colliders: Collider[] = [
  ...ROUND.map(({ x, z, r }) => ({ kind: 'cyl' as const, x, z, r, y0: -1, y1: 5 })),
  ...LOGS.map((l) => ({ kind: 'box' as const, x: l.x, z: l.z, hx: l.r, hz: l.long, c: cos(l.a), s: sin(l.a), y0: -1, y1: land(l.x, l.z) + l.r * 2 - 0.05 })),
];
