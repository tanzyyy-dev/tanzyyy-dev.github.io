import { PLAZA } from '../world/plan';

/** The way of the procession and its hours, without any pictures. */
const { sin, cos, hypot, atan2, floor, max, min, PI } = Math;

/** Everything that is carried, in order. The last one is the sun. */
export const PAPERS = ['moon', 'bell', 'lotus', 'glass', 'koi', 'crane', 'tree', 'whale', 'dog', 'sun'] as const;
export type Paper = (typeof PAPERS)[number];

/** Radius of the round on the plaza. */
export const ROUND = 20.2;
const STEP = 0.25;

/** In from the sea, along the last of the causeway, and round the plaza. */
const way = (() => {
  const raw: [number, number][] = [];
  const bend = 30;
  const join = 48;
  for (let d = 120; d > 0; d -= STEP) raw.push([bend + d, join + bend]);
  for (let a = PI / 2; a > 0; a -= STEP / bend) raw.push([bend - cos(a) * bend, join + sin(a) * bend]);
  for (let z = join; z > ROUND; z -= STEP) raw.push([0, z]);
  for (let a = 0; a < PI * 2 + 0.6; a += STEP / ROUND) raw.push([sin(a) * ROUND, cos(a) * ROUND]);
  // Corners are worn round.
  let p = raw;
  for (let n = 0; n < 3; n++) p = p.map((_, i) => {
    const near = p.slice(max(0, i - 8), i + 9);
    return near.reduce((a, q) => [a[0] + q[0] / near.length, a[1] + q[1] / near.length], [0, 0]) as [number, number];
  });
  const out = [p[0]];
  let [x, z] = p[0];
  for (const [qx, qz] of p) {
    let d = hypot(qx - x, qz - z);
    while (d >= STEP) {
      x += ((qx - x) * STEP) / d;
      z += ((qz - z) * STEP) / d;
      out.push([x, z]);
      d = hypot(qx - x, qz - z);
    }
  }
  return out;
})();
/** Metre at which it is on the round, seven metres past the last step. */
const enter = way.findIndex(([x, z]) => hypot(x, z) < ROUND + 0.3) * STEP;
/** Everybody the same distance from the next, so that in the end the line closes into a ring. */
export const APART = (PI * 2 * ROUND) / (PAPERS.length - 1);

export function spot(s: number, u = 0) {
  const q = min(max(0, s / STEP), way.length - 2.001);
  const i = floor(q);
  const [a, b] = [way[i], way[i + 1]];
  const [x, z] = [a[0] + (b[0] - a[0]) * (q - i), a[1] + (b[1] - a[1]) * (q - i)];
  const c = way[min(way.length - 1, i + 4)];
  const d = way[max(0, i - 3)];
  const heading = atan2(c[0] - d[0], c[1] - d[1]);
  const r = hypot(x, z);
  const up = min(1, max(0, (32 - r) / 4.2));
  return { x: x - cos(heading) * u, z: z + sin(heading) * u, y: 0.55 + (PLAZA.y - 0.55) * up, heading };
}

/** Seconds, all of them heard in the music: it starts, the ring is closed, the sun has come to the middle, the sun has left, and all is over. */
export const HOURS = { start: 2, closed: 98, middle: 108, risen: 125, end: 132 };
/** Metre of the first one when the ring is closed: exactly once round. */
const LAST = enter + APART * (PAPERS.length - 1);
const FIRST = enter - 22;
export const SPEED = (LAST - FIRST) / (HOURS.closed - HOURS.start);
/** Metre of the first one at a moment. It slows down softly and then stands. */
export function head(t: number) {
  const soft = 5;
  if (t < HOURS.start) return FIRST;
  // From full speed to rest within twice `soft` seconds around the moment at which it would have arrived.
  const q = min(1, max(0, (t - HOURS.closed + soft) / (2 * soft)));
  return LAST + SPEED * (min(t, HOURS.closed - soft) - HOURS.closed + 2 * soft * (q - (q * q) / 2));
}
export const where = (i: number, t: number) => spot(head(t) - i * APART);
/** Metre of the first one when it comes to the plaza. */
export const ENTER = enter;
