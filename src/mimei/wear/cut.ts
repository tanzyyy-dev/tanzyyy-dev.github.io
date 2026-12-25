import { BufferAttribute, BufferGeometry } from 'three';
import { clamp } from '../core/director';
import { block, egg, facing, limb, open, smin, surface, type Field, type P } from '../world/carve';
import type { Looks } from './me';

/**
 * Clothes for the visitor, cut around nobody: metres above the ground, x is
 * the left hand, z the way one looks. Every garment reaches the ground, so
 * there are no legs, and the arms are pieces of their own.
 */
const { abs, atan2, cos, hypot, max, min, sin } = Math;
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bell = (x: number, w: number) => Math.exp((-x * x) / (w * w));

/** What a piece is made of. */
export const STUFF = { cloth: 0, second: 1, band: 2, skin: 3, cowl: 4, collar: 5 } as const;
interface Piece {
  f: Field;
  from: P;
  to: P;
  /** Width of a cell, as a multiple of the usual one. */
  h?: number;
  stuff: keyof typeof STUFF;
  /** Cut for the left arm, and once more in the glass for the right one. */
  arm?: boolean;
  inner?: Field;
  /** It ends open where another piece covers it. */
  tucked?: boolean;
}

/** Rows of height, half width, half depth, middle. */
type Rows = [y: number, x: number, z: number, at: number][];
function outline(rows: Rows) {
  return (y: number) => {
    let i = 1;
    while (i < rows.length - 1 && rows[i][0] < y) i++;
    const [a, b] = [rows[i - 1], rows[i]];
    const t = clamp((y - a[0]) / (b[0] - a[0]));
    // Rounded through the neighbours, so that no row shows as an edge.
    const [p, q] = [rows[max(0, i - 2)], rows[min(rows.length - 1, i + 1)]];
    return [1, 2, 3].map((k) => {
      const m = ((b[k] - p[k]) / (b[0] - p[0] || 1)) * (b[0] - a[0]);
      const n = ((q[k] - a[k]) / (q[0] - a[0] || 1)) * (b[0] - a[0]);
      return a[k] + t * (m + t * (3 * (b[k] - a[k]) - 2 * m - n + t * (2 * (a[k] - b[k]) + m + n)));
    }) as P;
  };
}
/** Body from an outline; `fold` widens it by angle and height. */
function body(rows: Rows, fold: (a: number, y: number) => number = () => 0): Field {
  const at = outline(rows);
  let [last, row]: [number, P] = [NaN, [0, 0, 0]];
  return (x, y, z) => {
    if (y !== last) [last, row] = [y, at(y)];
    const [rx, rz, cz] = row;
    const d = z - cz;
    const k = hypot(x / rx, d / rz);
    return (k - 1 - fold(atan2(x / rx, d / rz), y)) * min(rx, rz) * (0.5 + 0.5 * min(1, k));
  };
}
/** Empty below the waist; inside it has no folds. */
const hollow = (f: Field, inner: Field, top: number): Field => (x, y, z) => max(f(x, y, z), -max(inner(x, y, z) + 0.026 + 0.045 * step(top, 0.2, y), y - top));
/** The end of the cloth, which is never quite level. */
const hem = (y: number, a: number) => 0.030 + 0.008 * sin(a * 2 + 1) + 0.005 * sin(a * 5) - y;

const SHOULDERS: Rows = [[1.20, 0.150, 0.107, -0.046], [1.27, 0.163, 0.100, -0.050], [1.315, 0.166, 0.085, -0.052], [1.345, 0.142, 0.073, -0.053], [1.366, 0.096, 0.062, -0.048], [1.385, 0.060, 0.055, -0.034], [1.45, 0.056, 0.053, -0.018]];

/* The left arm: shoulder, elbow, wrist. */
export const ARM: [P, P, P] = [[0.146, 1.284, -0.050], [0.212, 1.075, -0.062], [0.238, 0.880, 0.012]];
const [S, E, W] = ARM;
const between = (a: P, b: P, t: number): P => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t) as P;
const sleeve = (p: P, r: number, elbow: number, cuff: number, end = 1) => smin(limb(p, S, E, r, elbow), limb(p, E, between(E, W, end), elbow, cuff), 0.03);
/** How far down the forearm a point is: 1 at the wrist. */
const fore = (x: number, y: number, z: number) => {
  const d = [W[0] - E[0], W[1] - E[1], W[2] - E[2]];
  return ((x - E[0]) * d[0] + (y - E[1]) * d[1] + (z - E[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
};

/** Four fingers and a thumb, at rest; the palm looks at the thigh. */
const hand: Piece = {
  stuff: 'skin', tucked: true, arm: true, h: 0.33, from: [0.185, 0.675, -0.03], to: [0.285, 0.925, 0.095],
  f: (x, y, z) => {
    const p: P = [x, y, z];
    let d = limb(p, between(E, W, 0.86), W, 0.0225, 0.0195);
    d = smin(d, egg(p, [0.238, 0.832, 0.030], [0.0165, 0.050, 0.034], -0.30), 0.020);
    let fingers = 1;
    for (let i = 0; i < 4; i++) {
      const u = i - 1.5;
      const long = [0.034, 0.041, 0.038, 0.029][i];
      const a: P = [0.240, 0.797 + 0.004 * abs(u), 0.041 - u * 0.0155];
      const b: P = [0.236, a[1] - long, a[2] + 0.009];
      const c: P = [0.226, b[1] - long * 0.80, b[2] + 0.002];
      fingers = min(fingers, smin(limb(p, a, b, 0.0088, 0.0080), limb(p, b, c, 0.0080, 0.0062), 0.004));
    }
    d = smin(d, fingers, 0.008);
    const thumb = smin(limb(p, [0.230, 0.850, 0.046], [0.221, 0.812, 0.070], 0.0125, 0.0100), limb(p, [0.221, 0.812, 0.070], [0.218, 0.782, 0.074], 0.0095, 0.0070), 0.006);
    return smin(d, thumb, 0.012);
  },
};

/** The shoulders of the cloak, under its short cape. */
const capeBody = body([[1.02, 0.285, 0.232, 0.022], [1.10, 0.272, 0.222, 0.022], [1.18, 0.250, 0.203, 0.016], [1.26, 0.212, 0.168, 0.002], [1.32, 0.160, 0.122, -0.018], [1.36, 0.110, 0.088, -0.030], [1.40, 0.080, 0.070, -0.028], [1.46, 0.078, 0.070, -0.022]],
  (a, y) => step(1.34, 1.08, y) * (0.030 * sin(a * 7 + 1.5 * sin(a * 2)) + 0.016 * sin(a * 13 + 2)));
const bag: Field = (x, y, z) => smin(egg([x, y, z], [0, 1.265, -0.170], [0.128, 0.118, 0.066], 0.42), egg([x, y, z], [0, 1.105, -0.232], [0.060, 0.115, 0.040], 0.14), 0.09);
/** What the hood is when nobody wears it: soft rolls round the neck, and a bag on the back. */
const cowl: Piece = {
  stuff: 'cowl', h: 0.9, from: [-0.33, 0.94, -0.34], to: [0.33, 1.47, 0.29],
  f: (x, y, z) => {
    const a = atan2(x, z + 0.03);
    const back = 0.5 - 0.5 * cos(a);
    // The rolls sink in front, and leave the throat open.
    const ring = (r: number, high: number, thick: number, k: number) => {
      const c = hypot(x / 1.08, z + 0.026) - r;
      return hypot(c, (y - high - 0.050 * back) * 0.85) - thick * (1 + 0.10 * sin(a * 3 + k) + 0.05 * sin(a * 7 + k + y * 26));
    };
    // Thicker inwards above the hem: on the shoulders a coarse net would tear holes into it.
    const more = 0.009 * step(1.09, 1.16, y);
    let d = max(abs(capeBody(x, y, z) + more) - 0.012 - more, y - 1.37, 1.055 - 0.05 * back + 0.010 * sin(a * 4 + 0.5) - y);
    d = smin(d, smin(ring(0.092, 1.338, 0.030, 1.2), ring(0.122, 1.300, 0.036, 3.1), 0.012), 0.030);
    const mouth = egg([x, y, z], [0, 1.385, -0.140], [0.098, 0.090, 0.040], 0.42);
    d = smin(d, max(bag(x, y, z) - 0.004 * sin(x * 46 + y * 18), -mouth), 0.028);
    // Room for the neck.
    return max(d, -(hypot(x / 1.05, z + 0.022 + 0.25 * max(0, 1.37 - y)) - 0.056 - 0.05 * step(1.38, 1.44, y)));
  },
};

/* ------------------------------------------------------------- 長衣 */

const ROBE: Rows = [[0.0, 0.330, 0.285, -0.012], [0.30, 0.282, 0.244, -0.020], [0.60, 0.228, 0.192, -0.030], [0.86, 0.180, 0.146, -0.038], [1.02, 0.148, 0.116, -0.040], [1.12, 0.146, 0.111, -0.042], ...SHOULDERS];
const robeBody = body(ROBE,
  (a, y) => {
    const low = step(1.02, 0.1, y);
    const w = a + 0.18 * sin(a * 2 + 0.6);
    return low * (0.075 * sin(w * 9 + 0.6 * sin(y * 4)) + 0.035 * sin(w * 16 + 2)) * (1 - 0.8 * bell(a, 0.42)) - 0.012 * low;
  });
const robeIn = body(ROBE);
const robe: Piece[] = [
  {
    stuff: 'cloth', h: 1.2, from: [-0.38, 0.0, -0.34], to: [0.38, 1.46, 0.31],
    inner: (x, y, z) => robeIn(x, y, z) + 0.022 + 0.035 * step(0.95, 0.2, y),
    f: (x, y, z) => {
      let d = max(hollow(robeBody, robeIn, 0.95)(x, y, z), hem(y, atan2(x, z)), y - 1.356);
      // One side lies over the other, down to the ground.
      return smin(d, max(robeBody(x, y, z) - 0.007, abs(x - 0.030) - 0.030, y - 1.300, 0.045 - y, -z), 0.008);
    },
  },
  {
    // A standing collar, open at the throat.
    stuff: 'cloth', h: 0.55, from: [-0.15, 1.31, -0.14], to: [0.15, 1.43, 0.08],
    f: (x, y, z) => {
      const flare = 1.02 + 13 * max(0, 1.383 - y);
      const c = hypot(x / flare, z + 0.024 - 0.10 * (y - 1.36));
      return max(abs(c - 0.066 - 0.25 * max(0, 1.36 - y)) - 0.0075, y - 1.416 + 0.25 * max(0, z), 1.346 - y, z < 0 ? -1 : 0.6 * (0.006 + 0.8 * max(0, y - 1.352) - abs(x)));
    },
  },
  {
    stuff: 'cloth', arm: true, h: 0.8, from: [0.09, 0.78, -0.16], to: [0.34, 1.40, 0.10],
    inner: (x, y, z) => max(limb([x, y, z], E, between(E, W, 1.4), 0.0375, 0.0415), 0.62 - fore(x, y, z)),
    f: (x, y, z) => {
      const t = fore(x, y, z);
      const d = sleeve([x, y, z], 0.055, 0.046, 0.053, 1.06) - 0.0035 * sin(t * 24 + x * 30) * step(0.30, -0.10, abs(t));
      return max(d, t - 0.97, -max(limb([x, y, z], E, between(E, W, 1.4), 0.036, 0.040), 0.55 - t));
    },
  },
  hand,
];

/* ----------------------------------------------------------- 羽織と袴 */

const pleat = (a: number, y: number) => {
  // Few deep pleats in front, laid towards the middle; the back is nearly plain.
  const front = bell(a, 1.25);
  const saw = (abs(a) * 3.1) % 1;
  const q = saw < 0.76 ? saw / 0.76 : (1 - saw) / 0.24;
  return step(1.02, 0.55, y) * (0.13 * front * (q - 0.5) + 0.05 * (1 - front) * sin(a * 9)) - 0.09 * step(0.8, 0.1, y) * bell(a, 0.16);
};
const HAKAMA: Rows = [[0.0, 0.300, 0.255, -0.010], [0.35, 0.270, 0.226, -0.018], [0.70, 0.212, 0.170, -0.032], [0.92, 0.158, 0.122, -0.040], [1.03, 0.136, 0.105, -0.042], [1.08, 0.137, 0.106, -0.042], ...SHOULDERS.map(([y, x, z, c]) => [y, x - 0.010, z - 0.006, c] as Rows[number])];
const hakamaBody = body(HAKAMA, pleat);
const hakamaIn = body(HAKAMA);
const haoriBody = body([[0.40, 0.262, 0.222, -0.040], [0.60, 0.246, 0.200, -0.040], [0.90, 0.200, 0.152, -0.042], [1.08, 0.172, 0.128, -0.046], ...SHOULDERS.map(([y, x, z, c]) => [y, x + 0.010, z + 0.010, c] as Rows[number])],
  (a, y) => step(1.1, 0.5, y) * (0.030 * sin(a * 7 + 1) + 0.018 * sin(a * 12 + 2 * y)));
/** The line of the crossed collars: how far to the side of it a point in front lies. */
const cross = (x: number, y: number) => x - 0.50 * (y - 1.245);
/** It is open in front from the neck to the hem. */
const parted = (y: number) => 0.058 + 0.085 * step(1.0, 0.45, y) - 0.012 * step(1.05, 1.25, y) + 0.010 * step(1.28, 1.36, y);
const haoriHem = (x: number, y: number, z: number) => 0.455 + 0.012 * sin(atan2(x, z) * 3) - y;
/** The pocket of a wide sleeve, and what is empty in it. */
const pocket = (x: number, y: number, z: number): P => [x - 0.228 - 0.05 * (0.95 - y) - 0.006 * sin(z * 40 + 5 * y) * step(1.0, 0.7, y), y, z];
const empty = (q: P) => min(block(q, [0, 0.845, 0.060], [0.0135, 0.120, 0.085], 0.012), block(q, [0, 0.800, -0.052], [0.0135, 0.215, 0.112], 0.012));
const haori: Piece[] = [
  {
    stuff: 'second', h: 1.1, from: [-0.35, 0.0, -0.31], to: [0.35, 1.12, 0.29],
    inner: (x, y, z) => hakamaIn(x, y, z) + 0.022 + 0.035 * step(0.92, 0.2, y),
    f: (x, y, z) => max(hollow(hakamaBody, hakamaIn, 0.92)(x, y, z), hem(y, atan2(x, z)), y - 1.075),
  },
  {
    stuff: 'band', h: 0.75, from: [-0.17, 1.00, -0.18], to: [0.17, 1.10, 0.13],
    f: (x, y, z) => {
      const knot = min(block([abs(x), y, z], [0.030, 1.050, 0.076], [0.030, 0.014, 0.010], 0.009), block([x, y, z], [0, 1.050, 0.080], [0.011, 0.022, 0.012], 0.008));
      return min(max(hakamaBody(x, y, z) - 0.009, abs(y - 1.052) - 0.026), knot);
    },
  },
  {
    // The kimono, seen in the opening only.
    stuff: 'band', tucked: true, h: 0.9, from: [-0.16, 1.05, -0.02], to: [0.16, 1.38, 0.08],
    f: (x, y, z) => max(hakamaBody(x, y, z) + 0.002, min(cross(x, y), cross(-x, y)) * 0.8, y - 1.35),
  },
  {
    // Its two edges cross on the breast, the left one on top.
    stuff: 'collar', tucked: true, h: 0.55, from: [-0.13, 1.05, -0.13], to: [0.13, 1.42, 0.09],
    f: (x, y, z) => {
      const d = hakamaBody(x, y, z);
      const left = max(d - 0.013, abs(cross(x, y)) - 0.017, -z - 0.045);
      const right = max(d - 0.007, abs(cross(-x, y)) - 0.017, -z - 0.045);
      const nape = max(abs(hypot(x, z + 0.030) - 0.074) - 0.009, y - 1.395 - 0.25 * z, 1.32 - y, z + 0.030);
      return min(max(min(left, right), y - 1.385), nape);
    },
  },
  {
    stuff: 'cloth', h: 1.1, from: [-0.32, 0.38, -0.31], to: [0.32, 1.44, 0.22],
    inner: (x, y, z) => haoriBody(x, y, z) + 0.013,
    f: (x, y, z) => {
      const d = haoriBody(x, y, z);
      const front = z > -0.030 ? parted(y) + 0.012 - abs(x) : -1;
      return max(abs(d + 0.006) - 0.0125, haoriHem(x, y, z), front, y - 1.362 - 0.6 * max(0, abs(x) - 0.080));
    },
  },
  {
    // The doubled band along its edges and round the nape.
    stuff: 'cloth', h: 0.7, from: [-0.18, 0.42, -0.14], to: [0.18, 1.41, 0.21],
    f: (x, y, z) => {
      const lapel = max(abs(haoriBody(x, y, z) - 0.001) - 0.0125, haoriHem(x, y, z), abs(abs(x) - parted(y) - 0.015) - 0.018, -z - 0.03, y - 1.375);
      const nape = max(abs(hypot(x, z + 0.030) - 0.092) - 0.011, y - 1.392, 1.315 - y, z + 0.022);
      return smin(lapel, nape, 0.008);
    },
  },
  {
    // Two cords, tied before the breast.
    stuff: 'band', h: 0.45, from: [-0.085, 0.98, 0.04], to: [0.085, 1.19, 0.13],
    f: (x, y, z) => {
      const p: P = [abs(x), y, z];
      const front = 0.090;
      return min(limb(p, [0.066, 1.165, front - 0.006], [0.0, 1.148, front + 0.004], 0.0045), egg([x, y, z], [0, 1.146, front + 0.005], [0.013, 0.012, 0.010]), limb(p, [0.003, 1.142, front + 0.004], [0.010, 1.055, front + 0.001], 0.0042), egg(p, [0.011, 1.035, front + 0.001], [0.0085, 0.024, 0.0085]));
    },
  },
  {
    stuff: 'cloth', arm: true, from: [0.08, 0.52, -0.25], to: [0.35, 1.42, 0.13],
    inner: (x, y, z) => empty(pocket(x, y, z)) - 0.005,
    f: (x, y, z) => {
      const p: P = [x, y, z];
      const q = pocket(x, y, z);
      const bag = block(q, [0, 0.810, -0.052], [0.030, 0.245, 0.125], 0.028);
      return max(smin(sleeve(p, 0.066, 0.060, 0.050, 0.6), bag, 0.055), -empty(q));
    },
  },
  hand,
];

/* ----------------------------------------------------------- ドレス */

const DRESS: Rows = [[0.0, 0.390, 0.345, -0.010], [0.25, 0.338, 0.297, -0.016], [0.55, 0.262, 0.224, -0.026], [0.80, 0.194, 0.158, -0.036], [0.95, 0.142, 0.110, -0.040], [1.03, 0.122, 0.096, -0.041], [1.10, 0.131, 0.101, -0.042], ...SHOULDERS.map(([y, x, z, c]) => [y, x - 0.004, z, c] as Rows[number])];
const dressIn = body(DRESS);
const dressBody = body(DRESS,
  (a, y) => {
    const low = step(1.0, 0.15, y);
    const w = a + 0.12 * sin(a * 3 + 1);
    return low * (0.085 * (1 - 2 * abs(sin(w * 6.5 + 0.35 * sin(y * 5)))) + 0.030 * sin(w * 21));
  });
const neckline = (x: number, z: number) => 1.338 + 0.10 * max(0, abs(x) - 0.085) - 0.022 * bell(x, 0.07) * step(-0.05, 0.02, z) + 0.014 * step(-0.06, -0.11, z);
const flower = (x: number, y: number, z: number, thin: number) => {
  const w = 0.036 + 0.050 * step(0.30, 1.45, fore(x, y, z)) * (1 + 0.16 * sin(atan2(x - 0.238, z) * 6 + 1)) - thin;
  return limb([x, y, z], between(E, W, 0.25), between(E, W, 2), w, w);
};
const dress: Piece[] = [
  {
    stuff: 'cloth', h: 1.2, from: [-0.45, 0.0, -0.40], to: [0.45, 1.38, 0.38],
    inner: (x, y, z) => dressIn(x, y, z) + 0.022 + 0.035 * step(0.90, 0.2, y),
    f: (x, y, z) => {
      const d = max(hollow(dressBody, dressIn, 0.90)(x, y, z), hem(y, atan2(x, z)));
      // From shoulder to shoulder just above the collar bones.
      const line = neckline(x, z);
      return max(d, y - line);
    },
  },
  {
    // A fine edge round the neck.
    stuff: 'cloth', h: 0.5, from: [-0.20, 1.29, -0.16], to: [0.20, 1.40, 0.06],
    f: (x, y, z) => hypot(dressBody(x, y, z) + 0.002, y - neckline(x, z)) - 0.0075,
  },
  {
    // A sash with a bow at the back, its ends nearly on the ground.
    stuff: 'band', h: 0.72, from: [-0.19, 0.28, -0.38], to: [0.19, 1.11, 0.08],
    f: (x, y, z) => {
      const p: P = [abs(x), y, z];
      const sash = max(dressBody(x, y, z) - 0.008 - 0.0025 * sin(y * 210), abs(y - 1.030) - 0.032);
      const loop = max(abs(egg(p, [0.066, 1.052, -0.168], [0.064, 0.040, 0.024], 0, -0.25)) - 0.0085, -0.004 - p[0]);
      const knot = egg(p, [0, 1.036, -0.166], [0.021, 0.026, 0.021]);
      const s = clamp((1.03 - y) / 0.68);
      const mid = 0.022 + 0.070 * s;
      const wide = 0.020 + 0.022 * s;
      const back = -0.164 - 0.165 * s ** 0.9;
      const ends = max(abs(z - back - 0.007 * sin(p[0] * 90 + y * 9)) - 0.0085, abs(p[0] - mid) - wide, y - 1.03, 0.36 + 0.5 * abs(p[0] - mid) - y);
      return min(sash, smin(min(loop, ends), knot, 0.012));
    },
  },
  {
    stuff: 'cloth', arm: true, h: 0.66, from: [0.09, 0.64, -0.18], to: [0.36, 1.39, 0.15],
    inner: (x, y, z) => flower(x, y, z, 0.013),
    f: (x, y, z) => {
      const p: P = [x, y, z];
      const t = fore(x, y, z);
      // Close to the elbow, then wide like a flower.
      const upper = sleeve(p, 0.050, 0.037, 0.036, 0.35);
      const lower = max(flower(x, y, z, 0), t - 1.40 - 0.10 * step(0.05, -0.05, z), 0.2 - t);
      return max(smin(upper, lower, 0.020), -max(flower(x, y, z, 0.019), 0.62 - t));
    },
  },
  hand,
];

/** Skirts without their folds, by height: half width, half depth, middle. */
export const SKIRTS = { robe: outline(ROBE), haori: outline(HAKAMA), dress: outline(DRESS) };

/** What keeps the hair off, without anything hollow. */
const ruff = (r: number, top: number): Field => (x, y, z) => max(hypot(x, z + 0.028) - r, y - top);
/** The rolls of the lowered hood, as a slope: on a flat top hair would lie still and then fall through the rim. */
const rolls: Field = (x, y, z) => hypot(x, z + 0.028) - 0.045 - 0.128 * step(1.435, 1.355, y - 0.045 * step(0.02, -0.14, z));
export const SOLID: Record<Looks['wear'], Field> = {
  cloak: () => 1,
  down: (x, y, z) => smin(min(capeBody(x, y, z) - 0.014, rolls(x, y, z)), bag(x, y, z) - 0.020, 0.03),
  robe: (x, y, z) => min(robeIn(x, y, z) - 0.004, ruff(0.080, 1.42)(x, y, z)),
  haori: (x, y, z) => min(haoriBody(x, y, z) - 0.012, ruff(0.106, 1.40)(x, y, z)),
  dress: (x, y, z) => min(dressIn(x, y, z) - 0.006, egg([x, y, z], [0, 1.045, -0.168], [0.135, 0.050, 0.036])),
};

export const PATTERNS: Record<Exclude<Looks['wear'], 'cloak'>, Piece[]> = { down: [cowl], robe, haori, dress };

/** Cut and sew. */
export async function sew(wear: Exclude<Looks['wear'], 'cloak'>, cell: number, wait: () => Promise<unknown>) {
  const [at, normal, cloth, arm, index]: number[][] = [[], [], [], [], []];
  let since = performance.now();
  for (const { f, from, to, h = 1, stuff, arm: left, inner } of PATTERNS[wear]) {
    const fine = cell * h;
    const { pos, idx } = await surface(f, from, to, fine, wait);
    const first = at.length / 3;
    const count = pos.length / 3;
    for (let v = 0; v < count; v++) {
      const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
      const n = facing(f, x, y, z, fine * 0.7);
      at.push(x, y, z);
      normal.push(...(hypot(...n) > 0.5 ? n : [0, 1, 0]));
      cloth.push(0.22 + 0.78 * open(f, x, y, z, n, stuff === 'skin' ? [0.006, 0.02] : [0.03, 0.08, 0.18]), inner && inner(x, y, z) < 0 ? 1 : 0, STUFF[stuff]);
      // What hangs below the forearm is slack.
      arm.push(left ? 1 : 0, left ? step(E[1] + 0.05, E[1] - 0.05, y) : 0, left && stuff !== 'skin' ? step(0.05, 0.28, hypot(x - W[0], y - min(E[1], max(W[1], y)))) : 0);
      if ((v & 63) === 0 && performance.now() - since > 7) {
        await wait();
        since = performance.now();
      }
    }
    for (const i of idx) index.push(first + i);
    if (!left) continue;
    const other = at.length / 3;
    for (let v = first; v < other; v++) {
      at.push(-at[v * 3], at[v * 3 + 1], at[v * 3 + 2]);
      normal.push(-normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]);
      cloth.push(cloth[v * 3], cloth[v * 3 + 1], cloth[v * 3 + 2]);
      arm.push(-1, arm[v * 3 + 1], arm[v * 3 + 2]);
    }
    for (let i = 0; i < idx.length; i += 3) index.push(other + idx[i], other + idx[i + 2], other + idx[i + 1]);
  }
  const g = new BufferGeometry();
  const put = (name: string, a: number[]) => g.setAttribute(name, new BufferAttribute(new Float32Array(a), 3));
  put('position', at);
  put('normal', normal);
  put('aCloth', cloth);
  put('aArm', arm);
  g.setIndex(index);
  return g;
}
