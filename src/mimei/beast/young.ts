import { BufferAttribute, BufferGeometry, Color, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { clamp } from '../core/director';
import { GLSL, shared, uniforms } from '../core/shared';
import { block, carve, egg, facing, limb, open, smin, type Field, type P } from '../world/carve';
import { OPEN_AIR } from '../world/loose';
import { Clothes } from './clothes';
import { YOUNG } from './form';
import { BORN, COATS, MIXED, type Looks } from './looks';
import { shapes, type StoneName } from './shapes';

/**
 * The small dog that is left of the beast. It moves with the same joints, but
 * is made in one piece: every part is described around its own joint, all of
 * them are melted together in one standing pose, and each point of the skin
 * remembers which joints it follows. Its coat is pepper and salt, with the pale
 * brows, beard and legs of a miniature schnauzer, unless somebody has taken it
 * to the scissors (`trims`).
 */
const { abs, exp, max, min, sin, hypot, atan2 } = Math;

export interface Part {
  f: Field;
  /** Reach of the part around its joint, for leaving out whatever is far away. */
  r: number;
  c: P;
  /** Width of the seam towards its neighbours, and how far its hold on the skin fades. */
  seam: number;
  soft: number;
  /** Black (-0.15), pepper and salt (0) to pale hair (1), and the length of the hair in metres of the giant. */
  tone: Field;
  hair: Field;
}
const near = (x: number, y: number, z: number, c: P, r: number) => exp(-((hypot(x - c[0], y - c[1], z - c[2]) / r) ** 2));
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const flat = (v: number) => () => v;

const [ARM, FORE] = YOUNG.front;
const [THIGH, SHANK] = YOUNG.hind;
const HOCK = YOUNG.hock;

const chest: Part = {
  f(x, y, z) {
    const s: P = [abs(x), y, z];
    const p: P = [x, y, z];
    let d = egg(p, [0, 0.05, -0.25], [1.22, 1.36, 1.95]);
    d = smin(d, egg(p, [0, -0.30, 0.95], [0.92, 1.10, 0.90]), 0.6);
    d = smin(d, egg(s, [0.84, -0.15, 0.50], [0.48, 1.05, 0.80]), 0.4);
    return smin(d, block(p, [0, -1.22, 0.05], [0.42, 0.34, 1.15], 0.3), 0.5);
  },
  r: 2.7, c: [0, 0, -0.1], seam: 0.45, soft: 0.42,
  tone: (x, y, z) => max(0.9 * step(-0.45, -1.25, y), 0.75 * near(abs(x), y, z, [0.42, -0.35, 1.75], 0.62), 0.22 * step(0.9, -0.3, y)) - 0.06 * step(0.9, 1.3, y),
  hair: (_x, y) => 0.14 + 0.24 * step(-0.6, -1.3, y),
};
const hips: Part = {
  f(x, y, z) {
    const s: P = [abs(x), y, z];
    const p: P = [x, y, z];
    let d = egg(p, [0, 0.08, 0.25], [1.08, 1.18, 1.75]);
    d = smin(d, egg(s, [0.70, -0.25, -0.30], [0.52, 0.95, 0.86]), 0.5);
    return smin(d, egg(p, [0, 0.36, -0.85], [0.72, 0.72, 0.60]), 0.4);
  },
  r: 2.4, c: [0, 0, 0.1], seam: 0.45, soft: 0.42,
  tone: (_x, y, z) => max(0.6 * step(-0.5, -1.1, y), 0.4 * step(-1.05, -1.5, z), 0.22 * step(0.8, -0.3, y)) - 0.06 * step(0.8, 1.2, y),
  hair: flat(0.14),
};
const neck: Part = {
  f(x, y, z) {
    const p: P = [x, y, z];
    const d = limb(p, [0, -0.1, 0], [0, 1.15, 0], 0.94, 0.74);
    return smin(d, egg(p, [0, 0.4, 0.42], [0.62, 0.8, 0.52]), 0.4);
  },
  r: 2.2, c: [0, 0.5, 0], seam: 0.4, soft: 0.3,
  tone: (_x, _y, z) => 0.5 * step(0.1, 0.95, z) - 0.08 * step(-0.3, -0.7, z),
  hair: flat(0.17),
};
const skull: Part = {
  f(x, y, z) {
    const s: P = [abs(x), y, z];
    const p: P = [x, y, z];
    let d = block(p, [0, 0.45, 0.88], [0.74, 0.60, 0.95], 0.34);
    d = smin(d, egg(s, [0.58, 0.05, 1.05], [0.34, 0.60, 0.75]), 0.25);
    d = smin(d, block(p, [0, 0.06, 2.26], [0.45, 0.37, 0.98], 0.18), 0.22);
    // The moustache is as wide as the skull, and wider still at its lower edge.
    const flare = 0.40 * clamp((0.05 - y) / 0.8, 0, 1.2);
    d = smin(d, block([abs(x) - flare * 0.5, y, z], [0.30, -0.28, 2.34], [0.32, 0.44, 0.82], 0.2) + 0.04 * sin(abs(x) * 11 + z * 5 + y * 5), 0.08);
    let brow = egg(s, [0.40, 0.98, 1.90], [0.34, 0.15, 0.50], 0.30, -0.28);
    brow = smin(brow, egg(s, [0.47, 0.90, 2.20], [0.24, 0.12, 0.26], 0.6, -0.3), 0.12);
    d = smin(d, brow, 0.06);
    d = smin(d, egg(p, [0, 0.56, 1.90], [0.14, 0.30, 0.34], 0.2), 0.14);
    d = smin(d, egg(p, [0, 0.36, 3.22], [0.23, 0.17, 0.15]), 0.05);
    d = max(d, 0.05 - hypot(abs(x) - 0.10, y - 0.32, z - 3.36));
    d = max(d, 0.25 - hypot(abs(x) - 0.46, y - 0.62, z - 2.06));
    return max(d, -block(p, [0, -0.95, 2.2], [0.40, 0.55, 1.5], 0.12), -(z + 0.12));
  },
  r: 3.1, c: [0, 0.1, 1.7], seam: 0.35, soft: 0.16,
  tone: (x, y, z) => max(
    step(1.35, 1.75, z) * step(0.28, 0.02, y),
    1.15 * near(abs(x), y, z, [0.43, 0.94, 2.16], 0.44),
    0.5 * step(0.15, -0.3, y),
    0.34 * step(1.9, 2.4, z),
    0.14,
  ),
  hair: (x, y, z) => (hypot(x, y - 0.36, z - 3.26) < 0.27 ? 0 : max(0.09, 0.26 * step(0.1, -0.5, y) * step(1.2, 1.8, z), 0.20 * near(abs(x), y, z, [0.43, 0.98, 2.1], 0.4))),
};
const jaw: Part = {
  f(x, y, z) {
    const s: P = [abs(x), y, z];
    const p: P = [x, y, z];
    let d = block(p, [0, -0.12, 1.2], [0.34, 0.12, 1.15], 0.08);
    d = smin(d, egg(p, [0, -0.24, 0.62], [0.44, 0.36, 0.72]), 0.2);
    const lock = 0.12 * sin(abs(x) * 9 + 0.8) * sin(z * 6.5 + 0.4);
    let beard = block([x * (1 + 0.25 * clamp((-0.4 - y) / 0.9)), y + lock * clamp((-0.6 - y) / 0.4), z + 0.14 * y], [0, -0.66, 1.80], [0.50, 0.62, 0.54], 0.2);
    beard = smin(beard, egg(s, [0.40, -0.40, 1.12], [0.20, 0.40, 0.55], 0.25, 0.1), 0.2);
    return smin(d, beard, 0.1);
  },
  r: 2.3, c: [0, -0.5, 1.3], seam: 0.05, soft: 0.05,
  tone: flat(1), hair: (_x, y) => 0.09 + 0.24 * step(-0.2, -0.7, y),
};
/** They rise, fold and fall forwards to a point beside the eye. */
const fold = (side: number): Part => ({
  f(x, y, z) {
    const p: P = [x * side, y, z];
    let d = egg(p, [-0.06, 0.12, -0.04], [0.40, 0.50, 0.26], 0.15);
    d = smin(d, egg(p, [0.02, 0.52, 0.14], [0.44, 0.14, 0.38], 0.2, -0.12), 0.12);
    const t = clamp((0.55 - y) / 1.35);
    return smin(d, block([(p[0] - 0.08 - 0.12 * t) / (1 - 0.86 * t), y, z - 0.40 - 0.10 * t], [0, -0.12, 0], [0.43, 0.70, 0.10], 0.08), 0.14);
  },
  r: 1.4, c: [0, 0, 0.2], seam: 0.14, soft: 0.10, tone: flat(-0.15), hair: flat(0.08),
});
/** They stand, with a hollow in front. */
const prick = (side: number): Part => ({
  f(x, y, z) {
    const p: P = [x * side, y, z];
    const t = clamp((y + 0.1) / 1.65);
    let d = egg(p, [-0.04, 0.10, -0.02], [0.46, 0.42, 0.32], 0.1);
    d = smin(d, block([(p[0] + 0.02 - 0.10 * t) / (1 - 0.80 * t), y, z + 0.05 + 0.10 * t], [0, 0.72, 0], [0.45, 0.84, 0.14], 0.12), 0.16);
    const hollow = egg([p[0] - 0.02 - 0.06 * t, y, z], [0, 0.62, 0.17], [0.27 * (1 - 0.55 * t), 0.66, 0.15]);
    return max(d, -hollow);
  },
  r: 1.9, c: [0, 0.4, 0], seam: 0.16, soft: 0.10, tone: (_x, y, z) => 0.3 * step(0.02, 0.12, z) * step(1.2, 0.5, y) - 0.15, hair: (_x, _y, z) => (z > 0.06 ? 0.05 : 0.08),
});
/** They hang down beside the cheeks. */
const drop = (side: number): Part => ({
  f(x, y, z) {
    const p: P = [x * side, y, z];
    let d = egg(p, [0.0, 0.05, 0.0], [0.40, 0.34, 0.40]);
    const t = clamp((0.25 - y) / 1.9);
    // Out over the edge of the skull, and then straight down.
    const out = 0.34 + 0.20 * Math.sqrt(t) - 0.10 * t;
    const wide = 0.32 + 0.26 * sin(Math.PI * clamp(t * 0.95 + 0.05) ** 0.8);
    d = smin(d, egg(p, [0.22, 0.10, 0.02], [0.30, 0.20, 0.40]), 0.2);
    return smin(d, block([p[0] - out, y, (z - 0.06 - 0.08 * t) * (0.44 / wide)], [0, -0.72, 0], [0.11, 0.92, 0.44], 0.10), 0.16);
  },
  r: 2.1, c: [0.2 * side, -0.6, 0.1], seam: 0.13, soft: 0.10, tone: flat(-0.15), hair: (_x, y) => 0.10 + 0.10 * step(-0.6, -1.5, y),
});
const EAR = { fold, prick, drop };
const arm: Part = {
  f: (x, y, z) => limb([x, y, z], [0, 0.15, 0], [0, -ARM, 0], 0.55, 0.43),
  r: 1.7, c: [0, -ARM / 2, 0], seam: 0.35, soft: 0.3, tone: (_x, y) => step(-0.35, -1.0, y), hair: flat(0.16),
};
const fore: Part = {
  f: (x, y, z) => limb([x, y, z * 0.95], [0, 0.05, 0], [0, -FORE + 0.1, 0], 0.41, 0.55) + 0.035 * sin(atan2(x, z) * 8 + y * 2),
  r: 1.8, c: [0, -FORE / 2, 0], seam: 0.25, soft: 0.22, tone: flat(1), hair: (_x, y) => 0.16 + 0.12 * step(-0.4, -1.3, y),
};
const paw: Part = {
  f: (x, y, z) => shapes.paw.f(x * 1.12, y, z * 1.05 + 0.05),
  r: 1.6, c: [0, -0.15, 0.2], seam: 0.2, soft: 0.16, tone: flat(1), hair: flat(0.09),
};
const thigh: Part = {
  f: (x, y, z) => smin(egg([x, y, z], [0, -0.40, -0.02], [0.56, 1.02, 0.90]), limb([x, y, z], [0, -0.4, 0], [0, -THIGH, 0], 0.50, 0.42), 0.3),
  r: 1.8, c: [0, -0.6, 0], seam: 0.4, soft: 0.3, tone: (_x, y) => step(-0.7, -1.3, y), hair: flat(0.15),
};
const shank: Part = {
  f: (x, y, z) => limb([x, y, z], [0, 0, 0], [0, -SHANK, 0], 0.44, 0.38),
  r: 1.6, c: [0, -SHANK / 2, 0], seam: 0.25, soft: 0.22, tone: flat(0.95), hair: flat(0.2),
};
const foot: Part = {
  f(x, y, z) {
    const s: P = [abs(x), y, z];
    const p: P = [x, y, z];
    let d = limb(p, [0, 0, 0], [0, -HOCK + 0.42, 0], 0.40, 0.50) + 0.03 * sin(atan2(x, z) * 8 + y * 2);
    d = smin(d, egg(p, [0, -HOCK + 0.32, 0.34], [0.60, 0.36, 0.72]), 0.2);
    d = smin(d, egg(s, [0.18, -HOCK + 0.24, 0.94], [0.19, 0.23, 0.28]), 0.1);
    d = smin(d, egg(s, [0.46, -HOCK + 0.22, 0.72], [0.17, 0.21, 0.28]), 0.1);
    return max(d, -y - HOCK);
  },
  r: 1.7, c: [0, -0.6, 0.2], seam: 0.2, soft: 0.18, tone: flat(1), hair: flat(0.15),
};
const tail: Part = {
  f: (x, y, z) => limb([x, y, z], [0, -0.1, 0], [0, 1.35, -0.18], 0.32, 0.17),
  r: 1.4, c: [0, 0.6, 0], seam: 0.25, soft: 0.2, tone: (_x, _y, z) => 0.5 * step(-0.05, -0.35, z), hair: flat(0.17),
};

/* ------------------------------------------------------------- the scissors */

type Limbs = Partial<Record<StoneName, Part>>;
const natural: Limbs = { chest, hips, neck, skull, jaw, arm, fore, paw, thigh, shank, foot, tail };
/** The hair of a part, made `k` times as long and longer by `more`; bare places stay bare. */
const grown = (p: Part, k: number, more = 0): Field => (x, y, z) => {
  const h = p.hair(x, y, z);
  return h === 0 ? 0 : h * k + more;
};
const trims: Record<Looks['cut'], (p: Limbs) => Limbs> = {
  plain: (p) => p,

  /** For the ring: a tight back, a skirt under the belly, long brows and a long square beard, legs like columns. */
  show: () => ({
    ...natural,
    chest: {
      ...chest,
      f: (x, y, z) => smin(chest.f(x, y, z), block([x, y, z], [0, -1.42, 0.0], [0.46, 0.44, 1.25], 0.25), 0.3) + 0.05 * step(-0.2, 0.6, y),
      hair: (_x, y) => 0.09 + 0.34 * step(-0.5, -1.15, y),
    },
    hips: {
      ...hips,
      f: (x, y, z) => smin(hips.f(x, y, z), block([x, y, z], [0, -0.98, 0.85], [0.40, 0.40, 0.75], 0.25), 0.3) + 0.05 * step(-0.2, 0.6, y),
      hair: (_x, y, z) => 0.09 + 0.28 * step(-0.45, -1.0, y) * step(-0.4, 0.3, z),
    },
    neck: { ...neck, hair: flat(0.10) },
    skull: {
      ...skull,
      f(x, y, z) {
        const s: P = [abs(x), y, z];
        let d = skull.f(x, y, z);
        // Combed forwards over the eyes to two points.
        const t = clamp((z - 1.7) / 1.25);
        d = smin(d, block([s[0] - 0.42 + 0.10 * t, y - 1.02 + 0.40 * t * t, z], [0, 0, 2.28], [0.29 * (1 - 0.55 * t), 0.11, 0.60], 0.09), 0.08);
        const m = block([abs(x) - 0.12 * clamp((0.05 - y) / 0.8), y, z], [0.34, -0.42, 2.42], [0.34, 0.54, 0.86], 0.18) + 0.03 * sin(abs(x) * 11 + z * 5);
        d = smin(d, m, 0.08);
        d = max(d, 0.05 - hypot(abs(x) - 0.10, y - 0.32, z - 3.36), 0.23 - hypot(abs(x) - 0.50, y - 0.60, z - 2.04));
        return max(d, -block([x, y, z], [0, -0.95, 2.2], [0.40, 0.55, 1.5], 0.12));
      },
    },
    jaw: {
      ...jaw,
      f(x, y, z) {
        const lock = 0.12 * sin(abs(x) * 9 + 0.8) * sin(z * 6.5 + 0.4);
        return smin(jaw.f(x, y, z), block([x, y + lock * clamp((-0.8 - y) / 0.4), z + 0.10 * y], [0, -0.98, 1.92], [0.50, 0.82, 0.60], 0.2), 0.15);
      },
    },
    fore: { ...fore, f: (x, y, z) => smin(fore.f(x, y, z), limb([x, y, z * 0.95], [0, -0.35, 0], [0, -FORE + 0.05, 0], 0.50, 0.62), 0.2), hair: flat(0.25) },
    shank: { ...shank, f: (x, y, z) => shank.f(x, y, z) - 0.05 },
    foot: { ...foot, f: (x, y, z) => max(smin(foot.f(x, y, z), limb([x, y, z], [0, -0.1, 0.05], [0, -HOCK + 0.35, 0.1], 0.46, 0.60), 0.2), -y - HOCK), hair: flat(0.20) },
    tail: { ...tail, hair: flat(0.11) },
  }),

  /** Round everywhere, like something that is meant to be hugged. */
  teddy: () => ({
    chest: { ...chest, f: (x, y, z) => chest.f(x, y, z) - 0.05, hair: flat(0.27) },
    hips: { ...hips, f: (x, y, z) => hips.f(x, y, z) - 0.05, hair: flat(0.27) },
    neck: { ...neck, f: (x, y, z) => neck.f(x, y, z) - 0.04, hair: flat(0.27) },
    skull: {
      ...skull,
      f(x, y, z) {
        const s: P = [abs(x), y, z];
        const p: P = [x, y, z];
        let d = egg(p, [0, 0.42, 0.98], [0.98, 0.88, 1.14]);
        d = smin(d, egg(s, [0.60, -0.06, 1.18], [0.46, 0.60, 0.74]), 0.3);
        // A short muzzle like a ball of wool, in two halves.
        d = smin(d, egg(s, [0.24, 0.00, 2.36], [0.50, 0.46, 0.76]), 0.16);
        d = smin(d, egg(p, [0, 0.30, 2.40], [0.30, 0.24, 0.80]), 0.14);
        d = smin(d, egg(p, [0, 0.36, 3.22], [0.23, 0.17, 0.15]), 0.05);
        d = max(d, 0.05 - hypot(abs(x) - 0.10, y - 0.32, z - 3.36));
        d = max(d, 0.29 - hypot(abs(x) - 0.47, y - 0.62, z - 2.10));
        return max(d, -block(p, [0, -0.95, 2.2], [0.36, 0.55, 1.5], 0.12), -(z + 0.12));
      },
      tone: (x, y, z) => max(0.95 * step(1.55, 2.0, z) * step(0.45, 0.10, y), 0.75 * near(abs(x), y, z, [0.43, 0.98, 2.0], 0.36), 0.4 * step(0.15, -0.3, y), 0.16),
      hair: (x, y, z) => (hypot(x, y - 0.36, z - 3.26) < 0.27 ? 0 : 0.10 + 0.14 * step(0.30, 0.62, hypot(abs(x) - 0.47, y - 0.62, z - 2.05))),
    },
    jaw: {
      ...jaw,
      f(x, y, z) {
        const p: P = [x, y, z];
        const d = smin(block(p, [0, -0.12, 1.2], [0.34, 0.12, 1.15], 0.08), egg(p, [0, -0.24, 0.62], [0.44, 0.36, 0.72]), 0.2);
        return smin(d, egg(p, [0, -0.16, 1.42], [0.40, 0.32, 0.60]), 0.15);
      },
      hair: flat(0.17),
    },
    arm: { ...arm, f: (x, y, z) => arm.f(x, y, z) - 0.04, hair: flat(0.26) },
    fore: { ...fore, f: (x, y, z) => limb([x, y, z], [0, 0.05, 0], [0, -FORE + 0.1, 0], 0.46, 0.57), hair: flat(0.26) },
    paw: { ...paw, hair: flat(0.17) },
    thigh: { ...thigh, hair: flat(0.26) },
    shank: { ...shank, f: (x, y, z) => shank.f(x, y, z) - 0.07, hair: flat(0.26) },
    foot: { ...foot, f: (x, y, z) => max(smin(foot.f(x, y, z), limb([x, y, z], [0, 0, 0], [0, -HOCK + 0.4, 0], 0.50, 0.56), 0.2), -y - HOCK), hair: flat(0.22) },
    tail: { ...tail, f: (x, y, z) => smin(tail.f(x, y, z), egg([x, y, z], [0, 1.15, -0.15], [0.36, 0.42, 0.36]), 0.3), hair: flat(0.27) },
  }),

  /** Clipped short all over; brows and beard are only hinted at. */
  summer: () => ({
    chest: { ...chest, f: (x, y, z) => chest.f(x, y, z) + 0.07, hair: flat(0.055), tone: (x, y, z) => 0.9 * chest.tone(x, y, z) + 0.04 },
    hips: { ...hips, f: (x, y, z) => hips.f(x, y, z) + 0.07, hair: flat(0.055) },
    neck: { ...neck, f: (x, y, z) => neck.f(x, y, z) + 0.09, hair: flat(0.055) },
    skull: {
      ...skull,
      f(x, y, z) {
        const s: P = [abs(x), y, z];
        const p: P = [x, y, z];
        let d = block(p, [0, 0.45, 0.88], [0.72, 0.58, 0.94], 0.34);
        d = smin(d, egg(s, [0.55, 0.05, 1.05], [0.32, 0.56, 0.74]), 0.25);
        d = smin(d, block(p, [0, 0.02, 2.26], [0.44, 0.37, 0.98], 0.2), 0.24);
        d = smin(d, egg(s, [0.26, -0.20, 2.42], [0.32, 0.36, 0.74]), 0.12);
        d = smin(d, egg(s, [0.42, 0.95, 1.90], [0.27, 0.12, 0.34], 0.3, -0.28), 0.08);
        d = smin(d, egg(p, [0, 0.36, 3.22], [0.23, 0.17, 0.15]), 0.05);
        d = max(d, 0.05 - hypot(abs(x) - 0.10, y - 0.32, z - 3.36), 0.25 - hypot(abs(x) - 0.46, y - 0.62, z - 2.06));
        return max(d, -block(p, [0, -0.95, 2.2], [0.36, 0.55, 1.5], 0.12), -(z + 0.12));
      },
      hair: (x, y, z) => (hypot(x, y - 0.36, z - 3.26) < 0.27 ? 0 : 0.055 + 0.07 * step(0.0, -0.4, y) * step(1.4, 2.0, z) + 0.06 * near(abs(x), y, z, [0.43, 0.98, 2.0], 0.3)),
    },
    jaw: {
      ...jaw,
      f(x, y, z) {
        const p: P = [x, y, z];
        const d = smin(block(p, [0, -0.12, 1.2], [0.34, 0.12, 1.15], 0.08), egg(p, [0, -0.24, 0.62], [0.42, 0.34, 0.72]), 0.2);
        return smin(d, egg(p, [0, -0.22, 1.50], [0.34, 0.30, 0.56]), 0.12);
      },
      hair: flat(0.10),
    },
    arm: { ...arm, f: (x, y, z) => arm.f(x, y, z) + 0.06, hair: flat(0.06) },
    fore: { ...fore, f: (x, y, z) => limb([x, y, z * 0.95], [0, 0.05, 0], [0, -FORE + 0.1, 0], 0.35, 0.33), hair: flat(0.065) },
    thigh: { ...thigh, f: (x, y, z) => thigh.f(x, y, z) + 0.06, hair: flat(0.06) },
    shank: { ...shank, f: (x, y, z) => limb([x, y, z], [0, 0, 0], [0, -SHANK, 0], 0.38, 0.28), hair: flat(0.065) },
    foot: {
      ...foot,
      f(x, y, z) {
        const s: P = [abs(x), y, z];
        let d = limb([x, y, z], [0, 0, 0], [0, -HOCK + 0.42, 0], 0.30, 0.31);
        d = smin(d, egg([x, y, z], [0, -HOCK + 0.30, 0.32], [0.50, 0.32, 0.66]), 0.2);
        d = smin(d, egg(s, [0.18, -HOCK + 0.24, 0.90], [0.18, 0.22, 0.27]), 0.1);
        d = smin(d, egg(s, [0.42, -HOCK + 0.22, 0.70], [0.16, 0.20, 0.27]), 0.1);
        return max(d, -y - HOCK);
      },
      hair: flat(0.06),
    },
    paw: { ...paw, hair: flat(0.06) },
    tail: { ...tail, f: (x, y, z) => tail.f(x, y, z) + 0.07, hair: flat(0.06) },
  }),

  /** Nobody has cut anything for a year. */
  long: () => ({
    chest: {
      ...chest,
      f: (x, y, z) => smin(chest.f(x, y, z), block([x, y, z], [0, -1.35, 0.0], [0.62, 0.62, 1.35], 0.3), 0.5) + 0.04 * sin(z * 7 + 2 * sin(y * 2)) * step(0.4, -0.8, y),
      hair: (_x, y) => 0.32 + 0.24 * step(0.2, -1.2, y),
    },
    hips: {
      ...hips,
      f: (x, y, z) => smin(hips.f(x, y, z), block([x, y, z], [0, -1.05, 0.5], [0.60, 0.60, 1.15], 0.3), 0.5) + 0.04 * sin(z * 7 + 2 * sin(y * 2)) * step(0.4, -0.8, y),
      hair: (_x, y) => 0.32 + 0.24 * step(0.2, -1.0, y),
    },
    neck: { ...neck, f: (x, y, z) => neck.f(x, y, z) - 0.06, hair: flat(0.40) },
    skull: {
      ...skull,
      f(x, y, z) {
        const s: P = [abs(x), y, z];
        let d = skull.f(x, y, z);
        // The brows fall over the eyes, and nearly hide them.
        const t = clamp((z - 1.75) / 0.95);
        d = smin(d, block([s[0] - 0.46, y - 1.05 + 0.50 * t * t + 0.04 * sin(x * 16), z], [0, 0, 2.18], [0.36, 0.14, 0.46], 0.10), 0.12);
        d = smin(d, block([abs(x) - 0.30 * clamp((0.05 - y) / 0.9), y, z], [0.36, -0.52, 2.30], [0.34, 0.64, 0.86], 0.2) + 0.05 * sin(abs(x) * 9 + z * 6), 0.1);
        d = max(d, 0.05 - hypot(abs(x) - 0.10, y - 0.32, z - 3.36), 0.23 - hypot(abs(x) - 0.52, y - 0.56, z - 2.10));
        return max(d, -block([x, y, z], [0, -0.95, 2.2], [0.36, 0.55, 1.5], 0.12), -(z + 0.12));
      },
      hair: (x, y, z) => (hypot(x, y - 0.36, z - 3.26) < 0.27 ? 0 : max(0.22, grown(skull, 1.35)(x, y, z)) * mix2(0.35, 1, step(0.24, 0.5, hypot(abs(x) - 0.52, y - 0.52, z - 2.14)))),
    },
    jaw: {
      ...jaw,
      f(x, y, z) {
        const lock = 0.16 * sin(abs(x) * 8 + 0.8) * sin(z * 6 + 0.4);
        return smin(jaw.f(x, y, z), block([x, y + lock * clamp((-0.7 - y) / 0.5), z + 0.16 * y], [0, -1.05, 1.72], [0.62, 0.90, 0.64], 0.25), 0.2);
      },
      hair: grown(jaw, 1.25),
    },
    arm: { ...arm, f: (x, y, z) => arm.f(x, y, z) - 0.06, hair: flat(0.38) },
    fore: { ...fore, f: (x, y, z) => fore.f(x, y, z) - 0.05, hair: flat(0.36) },
    paw: { ...paw, hair: flat(0.2) },
    thigh: { ...thigh, hair: flat(0.38) },
    shank: { ...shank, f: (x, y, z) => shank.f(x, y, z) - 0.07, hair: flat(0.36) },
    foot: { ...foot, f: (x, y, z) => max(foot.f(x, y, z) - 0.05, -y - HOCK), hair: flat(0.30) },
    tail: { ...tail, hair: flat(0.42) },
  }),
};
const mix2 = (a: number, b: number, t: number) => a + (b - a) * t;
/** How much longer the hair of the ears is. */
const FRINGE: Record<Looks['cut'], number> = { plain: 1, show: 0.7, teddy: 2.1, summer: 0.6, long: 2.6 };
const cuts = new Map<Looks['cut'], Limbs>();

/** The part that hangs from each joint; the plates of the giant's back have none. */
export function partOf(name: StoneName, second: boolean, { cut, ears }: Pick<Looks, 'cut' | 'ears'> = BORN): Part | null {
  if (name === 'plate') return null;
  if (name === 'ear') {
    const one = EAR[ears](second ? -1 : 1);
    return cut === 'plain' ? one : { ...one, hair: grown(one, FRINGE[cut]) };
  }
  if (!cuts.has(cut)) cuts.set(cut, { ...natural, ...trims[cut](natural) });
  return cuts.get(cut)![name]!;
}

/** A joint in the pose in which the skin is made: from the joint into that pose, and how much larger it is drawn. */
export interface Joint {
  part: Part | null;
  at: Matrix4;
  scale: number;
}

/** Parts in the places of their joints: how far one is from all of them together, and which of them holds a point. */
export function melt(joints: Joint[]) {
  const parts = joints.flatMap(({ part, at, scale }, i) => {
    if (!part) return [];
    const e = at.clone().invert().elements;
    const m = at.elements;
    const [cx, cy, cz] = part.c;
    return [{ i, part, scale, e, middle: [m[0] * cx + m[4] * cy + m[8] * cz + m[12], m[1] * cx + m[5] * cy + m[9] * cz + m[13], m[2] * cx + m[6] * cy + m[10] * cz + m[14]] as P, reach: part.r * scale }];
  });
  const local = (e: number[], x: number, y: number, z: number): P => [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
  const f: Field = (x, y, z) => {
    let d = 9;
    for (const q of parts) {
      const far = hypot(x - q.middle[0], y - q.middle[1], z - q.middle[2]) - q.reach;
      // Far from a part its exact shape does not matter.
      const mine = far > 0.7 ? far : q.part.f(...local(q.e, x, y, z)) * q.scale;
      d = d > 8 ? mine : mine > d + q.part.seam ? d : smin(d, mine, q.part.seam);
    }
    return d;
  };
  /** Up to four joints that a point follows, with their weights. */
  const hold = (x: number, y: number, z: number) => {
    const all = parts.flatMap((q) => {
      if (hypot(x - q.middle[0], y - q.middle[1], z - q.middle[2]) > q.reach + 1.2) return [];
      const at = local(q.e, x, y, z);
      return [{ q, at, d: q.part.f(...at) * q.scale }];
    });
    const least = min(...all.map((a) => a.d));
    const held = all.map((a) => ({ ...a, w: exp(-(a.d - least) / a.q.part.soft) })).sort((a, b) => b.w - a.w).slice(0, 4);
    const sum = held.reduce((a, b) => a + b.w, 0);
    return held.map((a) => ({ ...a, w: a.w / sum }));
  };
  return { f, hold };
}

/** Find the surface of a field. Gives way to the picture between one slice and the next. */
export async function surface(f: Field, from: P, to: P, h: number, wait: () => Promise<unknown>) {
  // The grid is filled slice by slice; the surface is then found from what has been written down.
  const n = from.map((a, i) => Math.ceil((to[i] - a) / h) + 1);
  const grid = new Float32Array(n[0] * n[1] * n[2]);
  let since = performance.now();
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) grid[i + n[0] * (j + n[1] * k)] = f(from[0] + i * h, from[1] + j * h, from[2] + k * h);
    if (performance.now() - since > 7) {
      await wait();
      since = performance.now();
    }
  }
  const made = carve((x, y, z) => grid[Math.round((x - from[0]) / h) + n[0] * (Math.round((y - from[1]) / h) + n[1] * Math.round((z - from[2]) / h))], from, to, h);
  await wait();
  return made;
}

/** Melt the parts together to a skin. */
export async function skinOf(joints: Joint[], from: P, to: P, h: number, wait: () => Promise<unknown>) {
  const { f, hold: held4 } = melt(joints);
  const { pos, idx } = await surface(f, from, to, h, wait);
  const count = pos.length / 3;
  const normal = new Float32Array(count * 3);
  const bone = new Uint8Array(count * 4);
  const hold = new Float32Array(count * 4);
  const coat = new Float32Array(count * 3);
  let since = performance.now();
  for (let v = 0; v < count; v++) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const nn = facing(f, x, y, z, h * 0.6);
    normal.set(nn, v * 3);
    const held = held4(x, y, z);
    let [tone, hair] = [0, 0];
    held.forEach((a, k) => {
      const { w } = a;
      bone[v * 4 + k] = a.q.i;
      hold[v * 4 + k] = w;
      tone += w * a.q.part.tone(...a.at);
      hair += w * a.q.part.hair(...a.at) * a.q.scale;
    });
    // The nose is bare and black.
    const bare = held[0].q.part.hair(...held[0].at) === 0;
    coat.set([bare ? -1 : clamp(tone, -0.15, 1), bare ? 0 : hair, 0.2 + 0.8 * open(f, x, y, z, nn, [0.2, 0.5, 1])], v * 3);
    if ((v & 63) === 0 && performance.now() - since > 7) {
      await wait();
      since = performance.now();
    }
  }
  return { pos: new Float32Array(pos), idx, normal, bone, hold, coat };
}

/* -------------------------------------------------------------------- coat */

const SHELLS = 20;

/** Where the joints carry a point of the skin. */
export const bones = (count: number) => /* glsl */ `
  uniform mat4 uBones[${count}];
  in vec4 aBone; in vec4 aHold;
  mat4 held() {
    return uBones[int(aBone.x + 0.5)] * aHold.x + uBones[int(aBone.y + 0.5)] * aHold.y + uBones[int(aBone.z + 0.5)] * aHold.z + uBones[int(aBone.w + 0.5)] * aHold.w;
  }`;
const vertex = (count: number) => /* glsl */ `
  ${bones(count)}
  uniform float uFluff, uShells;
  in vec3 aCoat;
  #ifdef FUR
  in float aShell;
  #endif
  out vec3 vWorld; out vec3 vN; out vec3 vRest; out vec3 vWay; out vec3 vCoat; out float vHigh;
  void main() {
    mat4 m = held();
    vec4 w = m * vec4(position, 1.0);
    vec3 n = normalize(mat3(m) * normal);
    float size = length(m[1].xyz);
    vRest = position; vWay = normal; vCoat = aCoat; vHigh = 0.0;
    #ifdef FUR
    /* Every layer stands a little farther out, and hangs a little more. */
    vHigh = aShell / uShells;
    vec3 comb = mat3(m) * normalize(vec3(0.0, -0.75, position.z > 3.0 ? 0.45 : -0.65)) / size;
    comb -= n * dot(comb, n);
    float long1 = aCoat.y * mix(0.45, 1.0, uFluff) * size;
    w.xyz += n * vHigh * long1 * 0.62 + (comb * 0.95 + vec3(0.0, -0.35, 0.0)) * vHigh * vHigh * long1;
    #endif
    vWorld = w.xyz; vN = n;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const fragment = /* glsl */ `
  ${GLSL}
  ${OPEN_AIR}
  uniform float uFluff; uniform vec3 uDark, uBand, uBlack, uPale; uniform float uMixed;
  in vec3 vWorld; in vec3 vN; in vec3 vRest; in vec3 vWay; in vec3 vCoat; in float vHigh; out vec4 outColor;
  void main() {
    if (cameraPosition.y < uPlane && vWorld.y < uPlane) discard;
    vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld);
    bool nose = vCoat.x < -0.2;
    float wet = 1.0 - uFluff;
    /* Hairs: one in every cell of a fine net laid over the skin, each with a length and a shade
       of its own. Long ones hang in locks. */
    vec3 way = abs(vWay);
    bool top = way.y > max(way.x, way.z);
    vec2 q = top ? vRest.xz : way.x > way.z ? vRest.zy : vRest.xy;
    float grain = vCoat.y > 0.25 ? 13.0 : 20.0;
    float px = max(length(dFdx(vRest)), length(dFdy(vRest))) * grain;
    float far = smoothstep(0.45, 1.3, px);
    q += 0.09 * (texture(uNoise, q * 0.19).rg - 0.5);
    q *= grain * vec2(1.0, 0.74) * mix(1.0, 0.6, wet);
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 id = floor(q) + (top ? 311.0 : way.x > way.z ? 523.0 : 839.0) + 97.0 * step(0.0, vRest.x);
    vec2 own = hash22(id);
    float one = mix(own.x, 0.5, far), two = mix(own.y, 0.5, far);
    float patchy = texture(uNoise, vRest.xz * 0.11 + vRest.y * 0.07).b - 0.5;
    float turn = mix(0.5, two, uMixed);
    float pale = smoothstep(turn - mix(0.10, 0.5, far), turn + mix(0.10, 0.5, far), vCoat.x * 1.25 - 0.12 + 0.30 * patchy);
    float shade = 1.0;
    #ifdef FUR
    vec2 c = fract(q) - 0.5 - 0.34 * (hash22(id + 31.0) - 0.5) * (1.0 - far);
    float thick = 0.62 * (1.0 - pow(vHigh, 1.6) * 0.85);
    float a = smoothstep(thick, thick - 0.16, length(c)) * smoothstep(vHigh - 0.06, vHigh + 0.06, 0.35 + 0.65 * two);
    a = mix(a, step(vHigh, 0.62), far);
    if (a < 0.35) discard;
    shade = mix(0.42, 1.10, vHigh);
    #else
    shade = 0.55;
    #endif
    /* Pepper and salt: every hair is dark at its root, pale in the middle and dark at the tip. */
    float band = smoothstep(0.25, 0.55, vHigh) * smoothstep(1.05, 0.70, vHigh) * smoothstep(0.02, -0.12, -0.14 - vCoat.x);
    vec3 dark = mix(uDark, uBand, band * (0.25 + 0.75 * one));
    dark = mix(dark, uBlack, smoothstep(-0.02, -0.12, vCoat.x));
    vec3 light = uPale * (0.78 + 0.34 * two);
    vec3 albedo = nose ? vec3(0.020, 0.019, 0.020) : mix(dark, light, pale) * shade;
    albedo *= mix(1.0, 0.5, wet);
    N = normalize(N + 0.45 * (vec3(one, two, fract(one * 7.0 + two)) - 0.5) * (nose ? 0.15 : 1.0 - far));
    float free = vCoat.z;
    vec3 E = openSky(N) * free;
    /* The sun goes a little way into the coat. */
    float sun = smoothstep(0.35, 1.0, uDawn) * (1.0 - uEclipse.x);
    float facing = dot(N, uSunDir);
    E += vec3(2.1, 1.08, 0.58) * sun * (sat(facing * 0.75 + 0.25) * smoothstep(0.1, 0.6, free));
    float rim = pow(1.0 - sat(dot(N, V)), 2.5) * pow(sat(0.5 + 0.5 * dot(-V, uSunDir)), 3.0);
    E += vec3(2.6, 1.45, 0.80) * sun * rim * 1.1 * free * (nose ? 0.0 : 0.35 + 0.65 * vHigh);
    E += lampLight(vWorld, N);
    vec3 col = albedo * E;
    vec3 R = reflect(-V, N);
    float gloss = nose ? 0.5 : 0.05 + 0.25 * wet;
    col += atmosphere(vec3(R.x, abs(R.y), R.z)) * gloss * (0.05 + 0.95 * pow(1.0 - sat(dot(V, N)), 5.0)) * free;
    if (nose) col += vec3(0.9) * pow(sat(dot(N, normalize(V + vec3(0.1, 1.0, 0.2)))), 60.0) * 0.5;
    col = applyFog(col, vWorld, cameraPosition);
    outColor = vec4(develop(col, vWorld), 1.0);
  }`;

export type Skin = Awaited<ReturnType<typeof skinOf>>;
/** Height in pixels from which the finer skin is worth its price. */
const CLOSE = 200;

/** The skin with its coat, made once finely and once coarsely, and a tongue. */
export class Coat {
  /** From fine to coarse. */
  levels: { skin: Mesh<BufferGeometry, ShaderMaterial>; fur: Mesh<InstancedBufferGeometry, ShaderMaterial> }[];
  tongue: Mesh<SphereGeometry, ShaderMaterial>;
  bones: Matrix4[];
  private own;
  private count = SHELLS;

  clothes: Clothes;
  private made: Skin[] = [];
  private mixed = { value: 1 };
  private hue = COATS[BORN.coat].map((c) => new Color(...c));

  constructor(made: Skin[], count: number) {
    this.bones = Array.from({ length: count }, () => new Matrix4());
    this.own = uniforms({ uBones: { value: this.bones }, uFluff: { value: 1 }, uShells: { value: SHELLS },
      uDark: { value: this.hue[0] }, uBand: { value: this.hue[1] }, uBlack: { value: this.hue[2] }, uPale: { value: this.hue[3] }, uMixed: this.mixed });
    this.clothes = new Clothes(count, this.own);
    const look = (fur: boolean) => new ShaderMaterial({ glslVersion: GLSL3, uniforms: this.own, defines: fur ? { FUR: '' } : {}, vertexShader: vertex(count), fragmentShader: fragment });
    const [bare, hairy] = [look(false), look(true)];
    const shells = new InstancedBufferAttribute(new Float32Array(Array.from({ length: SHELLS }, (_, i) => i + 1)), 1);
    this.levels = made.map(() => {
      const fur = new Mesh(new InstancedBufferGeometry(), hairy);
      // Its reflection is seen through ripples and needs only half of them.
      fur.onBeforeRender = (_r, _s, camera) => {
        const layers = fur.geometry;
        layers.instanceCount = camera.matrixWorld.elements[13] < shared.uPlane.value ? Math.ceil(this.count / 2) : this.count;
        this.own.uShells.value = layers.instanceCount;
        hairy.uniformsNeedUpdate = true;
      };
      return { skin: new Mesh(new BufferGeometry(), bare), fur };
    });
    this.shells = shells;
    this.grow(made);
    this.tongue = new Mesh(new SphereGeometry(1, 14, 10), new ShaderMaterial({
      glslVersion: GLSL3, uniforms: uniforms({}),
      vertexShader: /* glsl */ `
        out vec3 vWorld; out vec3 vN; out float vX;
        void main() {
          /* It hangs over the teeth at its tip. */
          vX = position.x;
          vec3 p = position; p.y -= 0.9 * pow(max(0.0, p.z), 2.0) + 0.25 * (1.0 - p.x * p.x) * step(0.0, p.y);
          vec4 w = modelMatrix * vec4(p, 1.0); vWorld = w.xyz; vN = mat3(modelMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        in vec3 vWorld; in vec3 vN; in float vX; out vec4 outColor;
        void main() {
          vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld);
          vec3 c = vec3(0.42, 0.115, 0.115) * (openSky(N) * 0.8 + openSun(N) * 0.7 + lampLight(vWorld, N));
          c *= 1.0 - 0.45 * smoothstep(0.22, 0.0, abs(vX)) * sat(vN.y * 4.0);
          c += vec3(0.5) * pow(sat(dot(N, normalize(V + vec3(0.1, 1.0, 0.1)))), 40.0) * 0.4;
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    this.tongue.matrixAutoUpdate = false;
    for (const m of this.meshes) m.frustumCulled = false;
  }
  private shells: InstancedBufferAttribute;
  get meshes() {
    return [...this.levels.flatMap((l) => [l.skin, l.fur]), this.clothes.mesh, this.tongue];
  }
  /** Another skin on the same joints. */
  grow(made: Skin[]) {
    this.made = made;
    this.levels.forEach((l, i) => {
      const m = made[i];
      const skin = new BufferGeometry();
      skin.setAttribute('position', new BufferAttribute(m.pos, 3));
      skin.setAttribute('normal', new BufferAttribute(m.normal, 3));
      skin.setAttribute('aBone', new BufferAttribute(m.bone, 4));
      skin.setAttribute('aHold', new BufferAttribute(m.hold, 4));
      skin.setAttribute('aCoat', new BufferAttribute(m.coat.slice(), 3));
      skin.setIndex(m.idx);
      const layers = new InstancedBufferGeometry();
      for (const [name, a] of Object.entries(skin.attributes)) layers.setAttribute(name, a);
      layers.setAttribute('aShell', this.shells);
      layers.setIndex(skin.index);
      l.skin.geometry.dispose();
      l.fur.geometry.dispose();
      l.skin.geometry = skin;
      l.fur.geometry = layers;
    });
  }
  /** Clothes press the hair below them flat. */
  press(k: Field | null) {
    this.levels.forEach((l, i) => {
      const { pos, coat } = this.made[i];
      const a = l.skin.geometry.attributes.aCoat as BufferAttribute;
      for (let v = 0; v < a.count; v++) a.setY(v, coat[v * 3 + 1] * (k ? k(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]) : 1));
      a.needsUpdate = true;
    });
  }
  colour(coat: Looks['coat']) {
    COATS[coat].forEach((c, i) => this.hue[i].setRGB(...c));
    this.mixed.value = MIXED[coat];
  }

  /** 0 is soaked and flat, 1 is dry and fluffy. */
  set fluff(v: number) {
    this.own.uFluff.value = v;
  }
  /** Fewer layers the smaller it is in the picture; `tall` is its height in pixels. */
  layers(tall: number, most: number) {
    this.count = Math.round(clamp(tall / 300) * (min(most, SHELLS) - 5)) + 5;
    const level = tall > CLOSE ? 0 : this.levels.length - 1;
    this.levels.forEach(({ skin, fur }, i) => {
      skin.visible = i === level;
      fur.visible = i === level && tall > 14;
    });
  }
}
