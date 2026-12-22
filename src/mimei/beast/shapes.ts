import type { BufferGeometry } from 'three';
import { clamp } from '../core/director';
import { block, carve, egg, geometry, hew, limb, open, smin, type Field, type P } from '../world/carve';

/**
 * The stones a schnauzer is made of. Each one is described around the joint it
 * hangs from, in metres of the giant: +y up, +z forwards, legs hang along -y.
 */
export const STONES = ['chest', 'hips', 'plate', 'neck', 'skull', 'jaw', 'ear', 'arm', 'fore', 'paw', 'thigh', 'shank', 'foot', 'tail'] as const;
export type StoneName = (typeof STONES)[number];

interface Stone {
  f: Field;
  from: P;
  to: P;
  /** How much of the fire inside falls on this place, 0 to 1. */
  heat: Field;
  /** Flat faces struck off, and how deep. */
  faces?: [n: number, depth: number];
  /** Finer than the rest where the likeness depends on it. */
  fine?: number;
}

const { abs, hypot, sin, max, min, atan2 } = Math;
const near = (x: number, y: number, z: number, c: P, r: number) => Math.exp(-((hypot(x - c[0], y - c[1], z - c[2]) / r) ** 2));

export const shapes: Record<StoneName, Stone> = {
  chest: {
    f(x, y, z) {
      const s: P = [abs(x), y, z];
      const p: P = [x, y, z];
      let d = egg(p, [0, 0.05, 0], [1.36, 1.62, 1.85]);
      d = smin(d, egg(p, [0, -0.5, 1.0], [0.95, 1.15, 1.0]), 0.7);
      d = smin(d, egg(s, [0.95, 0, 0.55], [0.52, 1.2, 0.88]), 0.4);
      d = smin(d, egg(p, [0, 1.05, 0.4], [0.8, 0.72, 1.25]), 0.5);
      // Long hair hangs from the breast.
      const low = clamp((-0.8 - y) / 0.6);
      d = smin(d, block(p, [0, -1.5, 0.45], [0.7, 0.55, 1.05], 0.3), 0.4);
      d += 0.055 * low * sin(z * 8.5 + x * 5 + 1.6 * sin(y * 3));
      return max(d, -(z + 1.2) - 0.14 * sin(y * 2.1 + x * 1.3) - 0.05 * sin(y * 7 - x * 5));
    },
    heat: (x, y, z) => clamp((-0.55 - z) / 0.6) + 0.8 * near(abs(x), y, z, [1.0, -0.75, 0.75], 0.6) + 0.9 * near(x, y, z, [0, 1.35, 1.25], 0.75),
    from: [-1.7, -2.3, -1.5], to: [1.7, 2, 2.3], faces: [16, 0.12],
  },
  hips: {
    f(x, y, z) {
      const s: P = [abs(x), y, z];
      const p: P = [x, y, z];
      let d = egg(p, [0, 0.1, -0.1], [1.18, 1.36, 1.6]);
      d = smin(d, egg(s, [0.82, -0.35, -0.45], [0.58, 1.12, 0.95]), 0.5);
      d = smin(d, egg(p, [0, 0.5, -1.0], [0.78, 0.8, 0.7]), 0.4);
      d += 0.04 * clamp((-0.6 - y) / 0.4) * sin(z * 9 + x * 5);
      return max(d, z - 1.05 - 0.14 * sin(y * 2.3 + x * 1.7) - 0.05 * sin(y * 6 + x * 6));
    },
    heat: (x, y, z) => clamp((z - 0.45) / 0.6) + 0.8 * near(abs(x), y, z, [0.95, -0.65, -0.45], 0.6) + 0.7 * near(x, y, z, [0, 1.0, -1.35], 0.5),
    from: [-1.55, -1.8, -2.1], to: [1.55, 1.8, 1.3], faces: [14, 0.12],
  },
  plate: {
    f: (x, y, z) => smin(block([x, y, z], [0, 0, 0], [0.62, 0.17, 0.5], 0.1), egg([x, y, z], [0, 0.12, 0], [0.42, 0.22, 0.56]), 0.12) + 0.02 * sin(z * 11 + x * 3),
    heat: (_x, y) => clamp((0.05 - y) / 0.2),
    from: [-0.8, -0.4, -0.75], to: [0.8, 0.5, 0.75], faces: [9, 0.07],
  },
  neck: {
    // Short, thick and arched, with the hair of the nape standing up.
    f(x, y, z) {
      const p: P = [x, y, z];
      let d = limb(p, [0, 0.2, 0.05], [0, 1.25, 0.02], 1.06, 0.84);
      d = smin(d, egg(p, [0, 0.7, -0.5], [0.62, 1.0, 0.62]), 0.4);
      d = smin(d, egg(p, [0, 0.35, 0.55], [0.72, 0.8, 0.6]), 0.4);
      return d + 0.045 * sin(y * 8 + 2 * sin(x * 3)) * clamp((0.2 - z) / 0.5);
    },
    heat: (_x, y) => clamp((-0.05 - y) / 0.5) + clamp((y - 1.35) / 0.4),
    from: [-1.3, -1.05, -1.35], to: [1.3, 2.3, 1.35], faces: [12, 0.09],
  },
  skull: {
    f(x, y, z) {
      const s: P = [abs(x), y, z];
      const p: P = [x, y, z];
      // A long rectangle: flat skull, short stop, square muzzle.
      let d = block(p, [0, 0.45, 0.88], [0.74, 0.60, 0.95], 0.26);
      d = smin(d, egg(s, [0.58, 0.05, 1.05], [0.34, 0.60, 0.75]), 0.25);
      d = smin(d, block(p, [0, 0.10, 2.35], [0.48, 0.40, 0.98], 0.16), 0.2);
      // The moustache: a brush as wide as the skull, wider still at its lower edge.
      const flare = 0.44 * clamp((0.05 - y) / 0.8, 0, 1.2);
      let hair = block([abs(x) - flare * 0.5, y, z], [0.30, -0.30, 2.42], [0.34, 0.50, 0.86], 0.18);
      hair += 0.045 * sin(abs(x) * 13 + z * 6 + y * 6 + 0.7 * sin(z * 5)) + 0.07 * clamp((-0.55 - y) / 0.2) * sin(z * 9);
      d = smin(d, hair, 0.06);
      // Brows: bristles that hang forwards over the eyes like a roof.
      let brow = egg(s, [0.40, 1.00, 1.98], [0.36, 0.17, 0.56], 0.30, -0.22);
      brow = smin(brow, egg(s, [0.46, 0.84, 2.36], [0.26, 0.14, 0.32], 0.75, -0.25), 0.12);
      brow += 0.03 * sin(abs(x) * 20 + z * 7);
      d = smin(d, brow, 0.05);
      d = smin(d, egg(p, [0, 0.62, 1.95], [0.15, 0.34, 0.34], 0.2), 0.12);
      d = smin(d, egg(p, [0, 0.40, 3.32], [0.27, 0.21, 0.18]), 0.04);
      // Hollows for the eyes, and room for the lower jaw.
      d = max(d, 0.23 - hypot(abs(x) - 0.43, y - 0.63, z - 2.02));
      d = max(d, -block(p, [0, -0.95, 2.2], [0.40, 0.55, 1.5], 0.12));
      return max(d, -(z + 0.12) - 0.06 * sin(y * 5 + x * 3));
    },
    heat: (x, y, z) => clamp((0.3 - z) / 0.4) + 1.2 * clamp((-0.25 - y) / 0.25) * clamp((0.52 - abs(x)) / 0.16) + 1.0 * near(abs(x), y, z, [0.43, 0.62, 1.86], 0.27),
    from: [-1.3, -1.15, -0.25], to: [1.3, 1.4, 3.65], faces: [7, 0.045], fine: 0.72,
  },
  jaw: {
    f(x, y, z) {
      const s: P = [abs(x), y, z];
      const p: P = [x, y, z];
      // The beard is cut square, hangs in locks and thins out downwards.
      const wide = 1 + 0.22 * clamp((-0.5 - y) / 1.2);
      let d = block(p, [0, -0.1, 1.2], [0.36, 0.14, 1.2], 0.08);
      d = smin(d, egg(p, [0, -0.26, 0.62], [0.46, 0.40, 0.72]), 0.2);
      const lock = 0.16 * sin(abs(x) * 9 + 0.8) * sin(z * 6.5 + 0.4);
      let beard = block([x * wide, y + lock * clamp((-0.8 - y) / 0.5), z + 0.12 * y], [0, -0.80, 1.86], [0.56, 0.84, 0.60], 0.16);
      beard = smin(beard, egg(s, [0.44, -0.42, 1.15], [0.22, 0.48, 0.60], 0.25, 0.1), 0.2);
      beard += 0.05 * sin(abs(x) * 15 + z * 7 + 0.8 * sin(y * 4)) * clamp((-0.1 - y) / 0.4);
      return smin(d, beard, 0.1);
    },
    heat: (x, y, z) => clamp((y + 0.12) / 0.18) * clamp((0.42 - abs(x)) / 0.2) * clamp((2.5 - z) / 0.4) + clamp((0.05 - z) / 0.4),
    from: [-0.95, -1.95, -0.25], to: [0.95, 0.2, 2.9], faces: [4, 0.04], fine: 0.8,
  },
  ear: {
    // Rises from the skull, then folds and falls forwards to a point; +x is outwards.
    f(x, y, z) {
      const p: P = [x, y, z];
      let d = egg(p, [0, 0.10, 0.02], [0.33, 0.46, 0.26], 0.2);
      d = smin(d, egg(p, [0.03, 0.40, 0.20], [0.35, 0.13, 0.34], 0.25, -0.15), 0.12);
      const t = clamp((0.45 - y) / 0.95);
      d = smin(d, block([(x - 0.10) / (1 - 0.7 * t), y, z - 0.36 - 0.05 * t], [0, 0.02, 0], [0.32, 0.46, 0.13], 0.08), 0.14);
      return d;
    },
    heat: (_x, y) => clamp((-0.16 - y) / 0.2) * 0.8,
    from: [-0.55, -0.6, -0.4], to: [0.65, 0.7, 0.8], faces: [4, 0.03], fine: 0.6,
  },
  arm: {
    f: (x, y, z) => smin(limb([x, y, z], [0, 0.1, 0], [0, -1.6, 0], 0.66, 0.56), egg([x, y, z], [0, -0.45, 0.08], [0.70, 1.0, 0.86]), 0.3),
    heat: (_x, y) => clamp((-1.55 - y) / 0.5) + clamp((y - 0.05) / 0.4),
    from: [-0.95, -2.4, -1.0], to: [0.95, 0.85, 1.2], faces: [10, 0.08],
  },
  fore: {
    // Straight as a column, and wide with hair towards the foot.
    f(x, y, z) {
      const t = clamp(-y / 2.0);
      let d = hypot(x, z * 0.94) - (0.52 + 0.26 * t ** 1.2);
      d = smin(d, egg([x, y, z], [0, -1.55, -0.18], [0.72, 0.75, 0.82]), 0.3);
      d = max(d, abs(y + 1.02) - 0.98);
      return d + 0.055 * sin(atan2(x, z) * 10 + y * 1.4 + 1.2 * sin(y * 2.2)) * (0.3 + 0.7 * t);
    },
    heat: (_x, y) => clamp((-1.68 - y) / 0.32) + clamp((y + 0.28) / 0.28),
    from: [-1.0, -2.2, -1.2], to: [1.0, 0.2, 1.05], faces: [7, 0.05],
  },
  paw: {
    f(x, y, z) {
      const s: P = [abs(x), y, z];
      let d = egg([x, y, z], [0, -0.12, 0.18], [0.78, 0.46, 0.88]);
      d = smin(d, egg(s, [0.22, -0.22, 0.98], [0.23, 0.26, 0.34]), 0.1);
      d = smin(d, egg(s, [0.58, -0.24, 0.72], [0.20, 0.24, 0.34]), 0.1);
      return max(d, -y - 0.5);
    },
    heat: (_x, y, z) => clamp((y - 0.06) / 0.2) * clamp((0.35 - z) / 0.3),
    from: [-1.0, -0.65, -0.9], to: [1.0, 0.5, 1.5], faces: [5, 0.05],
  },
  thigh: {
    f: (x, y, z) => smin(egg([x, y, z], [0, -0.6, -0.04], [0.68, 1.3, 1.08]), limb([x, y, z], [0, -0.6, 0.1], [0, -1.6, 0.02], 0.62, 0.52), 0.3),
    heat: (_x, y) => clamp((-1.5 - y) / 0.5) + clamp((y - 0.1) / 0.4),
    from: [-0.9, -2.3, -1.3], to: [0.9, 0.9, 1.25], faces: [11, 0.09],
  },
  shank: {
    f: (x, y, z) => smin(limb([x, y, z], [0, -0.3, 0], [0, -1.55, 0], 0.56, 0.46), egg([x, y, z], [0, -0.9, -0.2], [0.52, 0.9, 0.62]), 0.2) + 0.045 * sin(y * 7 + z * 3) * clamp(-z / 0.3),
    heat: (_x, y) => clamp((-1.45 - y) / 0.4) + clamp((y + 0.2) / 0.35),
    from: [-0.85, -2.2, -1.0], to: [0.85, 0.4, 0.8], faces: [8, 0.06],
  },
  foot: {
    // From the hock to the ground: a furry post and the hind paw.
    f(x, y, z) {
      const s: P = [abs(x), y, z];
      const t = clamp(-y / 1.2);
      let post = max(hypot(x, z * 0.95) - (0.46 + 0.2 * t), abs(y + 0.6) - 0.62);
      post += 0.05 * sin(atan2(x, z) * 9 + y * 1.6) * (0.3 + 0.7 * t);
      let d = smin(post, egg([x, y, z], [0, -1.18, 0.34], [0.70, 0.40, 0.80]), 0.2);
      d = smin(d, egg(s, [0.20, -1.28, 1.04], [0.21, 0.24, 0.32]), 0.1);
      d = smin(d, egg(s, [0.52, -1.30, 0.80], [0.19, 0.23, 0.32]), 0.1);
      return max(d, -y - 1.55);
    },
    heat: (_x, y) => clamp((y + 0.25) / 0.3),
    from: [-0.95, -1.7, -0.9], to: [0.95, 0.2, 1.55], faces: [6, 0.05],
  },
  tail: {
    f: (x, y, z) => limb([x, y, z], [0, 0.1, 0], [0, 1.45, -0.12], 0.34, 0.17) + 0.035 * sin(y * 12 + atan2(x, z) * 3),
    heat: (_x, y) => clamp((0.1 - y) / 0.35),
    from: [-0.5, -0.4, -0.6], to: [0.5, 1.8, 0.5], faces: [6, 0.04],
  },
};

/**
 * Carve one stone. `h` is the size of a cell in metres. Attributes: aInfo =
 * open sky, heat, and how much of the surface lies in a joint.
 */
export function carveStone(name: StoneName, h: number): BufferGeometry {
  const s = shapes[name];
  const seed = STONES.indexOf(name) + 41;
  const f = s.faces ? hew(s.f, s.from, s.to, s.faces[0], s.faces[1], seed) : s.f;
  const cell = h * (s.fine ?? 1);
  const { pos, idx } = carve(f, s.from, s.to, cell);
  return geometry(pos, idx, {
    uv: { size: 2, of: (x, y, z) => [x * 0.8 + z + seed * 3.7, y + x * 0.55 + seed * 1.3] },
    aInfo: { size: 2, of: (x, y, z, n) => [0.15 + 0.85 * open(f, x, y, z, n, [0.12, 0.35, 0.8]), min(1.4, s.heat(x, y, z))] },
  }, f, cell * 0.45);
}
