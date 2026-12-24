import { mulberry, type Collider } from '../world/kit';
import type { Under } from '../core/ground';

/**
 * The floor of the sea, without a picture: where its ground lies, what stands on
 * it, and where the halls are. The tests walk and swim through the same plan.
 */
export const TOP = 30;
/** As far as one gets; the ground rises before that. */
export const EDGE = 58;
/** Halls of the three gatherings: jellyfish, shoal, meadow. */
export const HALLS = [0, 1, 2].map((i) => {
  const a = Math.PI + (i * Math.PI * 2) / 3;
  return { a, x: Math.sin(a) * 37, z: Math.cos(a) * 37, r: 11.5 };
});
/** The light that falls in through the pool: a ring around the pillar that carries the table above. */
export const WELL = { r0: 4.4, r1: 13 };
export const PILLAR = 3.1;

const { hypot, sin, cos, max, min } = Math;
const smooth = (a: number, b: number, v: number) => {
  const t = min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height of the sand. */
export function bed(x: number, z: number) {
  const r = hypot(x, z);
  let wild = 0.85 * sin(x * 0.11 + 1) * cos(z * 0.13 - 0.4) + 0.42 * sin(x * 0.27 + z * 0.19) + 0.16 * sin(x * 0.61 - z * 0.43 + 2);
  wild *= smooth(9, 20, r);
  for (const h of HALLS) wild *= 0.18 + 0.82 * smooth(h.r - 2, h.r + 5, hypot(x - h.x, z - h.z));
  return 3 + wild + 11 * smooth(47, 76, r) ** 1.4;
}

export type Shape = 'column' | 'broken' | 'arch' | 'fallen' | 'rock' | 'post';
export interface Stand {
  shape: Shape;
  x: number;
  y: number;
  z: number;
  turn: number;
  size: number;
}

/** Everything that stands on the ground, always the same. */
export function stands(): Stand[] {
  const rnd = mulberry(4711);
  const out: Stand[] = [];
  const put = (shape: Shape, x: number, z: number, turn: number, size = 1, sink = 0.15) => out.push({ shape, x, z, y: bed(x, z) - sink * size, turn, size });
  for (const [n, h] of HALLS.entries()) {
    // A gate that looks towards the light, and a ring of columns that time has been at.
    put('arch', h.x - sin(h.a) * h.r, h.z - cos(h.a) * h.r, h.a, 1);
    for (let i = 1; i < 9; i++) {
      const a = h.a + Math.PI + (i * Math.PI * 2) / 9;
      const kind = rnd() < 0.42 ? 'broken' : 'column';
      put(kind, h.x + sin(a) * h.r, h.z + cos(a) * h.r, rnd() * 6, 0.92 + rnd() * 0.16);
    }
    put('fallen', h.x + sin(h.a + 1.1 + n) * (h.r + 5), h.z + cos(h.a + 1.1 + n) * (h.r + 5), rnd() * 6, 1, 0.3);
    // Posts with a small light lead there from the middle.
    for (const q of [14, 18.5, 23]) for (const s of [-1, 1]) put('post', sin(h.a) * q + cos(h.a) * 1.9 * s, cos(h.a) * q - sin(h.a) * 1.9 * s, h.a);
  }
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 15 + rnd() * 48;
    const [x, z] = [sin(a) * r, cos(a) * r];
    const size = 0.5 + rnd() ** 2 * 2.4;
    if (HALLS.some((h) => hypot(x - h.x, z - h.z) < h.r + 3 + size)) continue;
    // The ways between the posts stay free.
    if (r < 28 && HALLS.some((h) => cos(a - h.a) > 0 && Math.abs(sin(a - h.a)) * r < 4 + size)) continue;
    put('rock', x, z, rnd() * 6, size, 0.3);
  }
  return out;
}

export function floors(): Under[] {
  return [{ kind: 'field', r: EDGE + 6, at: bed }];
}
export function walls(list: Stand[]): Collider[] {
  const out: Collider[] = [{ kind: 'cyl', x: 0, z: 0, r: PILLAR, y0: -5, y1: TOP + 9 }];
  const cyl = (x: number, y: number, z: number, r: number, h: number) => out.push({ kind: 'cyl', x, z, r, y0: y - 1, y1: y + h });
  for (const { shape, x, y, z, turn, size: s } of list) {
    if (shape === 'column') cyl(x, y, z, 0.86 * s, 7.4 * s);
    else if (shape === 'broken') cyl(x, y, z, 0.86 * s, 3 * s);
    else if (shape === 'rock') cyl(x, y, z, 0.8 * s, 0.75 * s);
    else if (shape === 'post') cyl(x, y, z, 0.2, 1.3);
    else if (shape === 'arch') for (const q of [-1, 1]) cyl(x + cos(turn) * 2.2 * q, y, z - sin(turn) * 2.2 * q, 0.72, 6.4);
    else for (let i = -3; i <= 3; i++) cyl(x + sin(turn) * i * 0.95, y, z + cos(turn) * i * 0.95, 0.72, 1.2);
  }
  return out;
}

/** The way of the whale: around the pillar, now high above the halls, now so low that one can reach it. */
export const WHALE = { r: 20.5, round: 74 };
export function course(t: number): { x: number; y: number; z: number; heading: number; pitch: number } {
  const w = (Math.PI * 2) / WHALE.round;
  const a = t * w;
  const y = (q: number) => 13.5 + 4 * sin(q * w * 1 + 0.6);
  const e = 0.5;
  return { x: sin(a) * WHALE.r, y: y(t), z: cos(a) * WHALE.r, heading: a + Math.PI / 2, pitch: Math.atan2(y(t + e) - y(t - e), 2 * e * w * WHALE.r) };
}
