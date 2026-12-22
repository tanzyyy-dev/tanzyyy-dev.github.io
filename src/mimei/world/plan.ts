/**
 * The architecture of the museum.
 *
 * Seven axes leave a round pool. The southern one is the causeway the visitor
 * arrives on (and where the sun will rise); each of the others ends in a work.
 * Seen from above the whole plan is one seal.
 *
 * Lengths are metres, y = 0 is the sea. Inside axis(k, ...) the local +z axis
 * points outwards from the centre.
 *
 * Changing anything here invalidates the baked light: run `npm run mimei:bake`.
 */
import { Kit, MAT, REGION, TAU, mulberry, type Vec3 } from './kit';

export const AXES = 7;
export const axisAngle = (k: number) => (k * TAU) / AXES;

/** Local (x, z) on axis k to world (x, z). */
export function onAxis(k: number, x: number, z: number): [number, number] {
  const a = axisAngle(k);
  return [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
}

export const START: [number, number] = [0, 103];
export const PLAZA = { r0: 13, r1: 28, y: 1.2 };
export const ISLAND = { r: 4.4, y: 1.2 };
export const TABLE = { r: 1.55, y: 2.08 };
export const RING = { radius: 17, y: 14.6, width: 2.5, height: 1.5, gap: 0.05 };
export const ISLET = { x: -25, z: 63, r: 3.3, y: 0.5 };

export const HIBIKI = { z: 62, y: 0.9, plate: 4.2, top: 1.78, inner: 8.4, oculus: 2 };
export const IRODORI = { z: 64, y: 1, hx: 9.5, hz: 10.5, h: 8.4 };
export const NAGARE = { z: 66, r: 15, bed: 0.35, water: 0.62, rim: 0.9 };
export const KOTO = {
  z: 68,
  radii: [17, 13.9, 10.9, 8, 5.2],
  tops: [0.9, 1.2, 1.5, 1.8, 2.1],
  summit: 2.4,
  gates: 7,
  gap: 1.75,
};
export const MOE = { z: 66, y: 1.1, half: 11.2, h: 6.4, bed: 4.2 };

/* ------------------------------------------------- 3: the shape of time */

/**
 * A pendulum wave: over one cycle, pendulum i swings exactly `first + i` times.
 * Its length follows from gravity, and the height of the rib that carries it
 * follows from its length, so the nave narrows the way time shortens.
 */
export const TOKI = {
  count: 37,
  cycle: 180,
  first: 35,
  z0: 43,
  step: 1.7,
  floor: 1,
  rest: 3.3,
  swing: 0.42,
  end: 111,
  balcony: 4.6,
};
export function pendulumLength(i: number) {
  const period = TOKI.cycle / (TOKI.first + i);
  return 9.81 * (period / TAU) ** 2;
}
export const ribZ = (i: number) => TOKI.z0 + i * TOKI.step;
export const ribApex = (i: number) => TOKI.rest + pendulumLength(i) + 0.42;
export const ribHalf = (i: number) => 1.95 + 0.52 * pendulumLength(i);

/** Hanging-chain curve through (+-w, -foot) with its top at y = h. */
function catenary(h: number, w: number, foot: number) {
  const drop = h + foot;
  let lo = 0.05;
  let hi = 200;
  for (let i = 0; i < 80; i++) {
    const a = (lo + hi) / 2;
    if (a * (Math.cosh(w / a) - 1) > drop) lo = a;
    else hi = a;
  }
  const a = (lo + hi) / 2;
  const S = a * Math.sinh(w / a);
  return {
    length: 2 * S,
    at: (t: number): { p: Vec3; n: Vec3 } => {
      const s = (t * 2 - 1) * S;
      const x = a * Math.asinh(s / a);
      const k = Math.sinh(x / a);
      return { p: [x, h - a * (Math.cosh(x / a) - 1), 0], n: [k, 1, 0] };
    },
  };
}

/* -------------------------------------------- 5: gates of the word garden */

export interface Gate {
  ring: number;
  index: number;
  /** World position of the threshold and its outward heading. */
  x: number;
  z: number;
  y: number;
  heading: number;
}
/** Local angle of gate i on ring j. Neighbouring rings are out of step. */
export const gateAngle = (j: number, i: number) => Math.PI + ((i + [0, 0.46, 0.08, 0.6, 0.27][j]) * TAU) / KOTO.gates;

export function gates(): Gate[] {
  const out: Gate[] = [];
  KOTO.radii.forEach((r, ring) => {
    for (let index = 0; index < KOTO.gates; index++) {
      const a = gateAngle(ring, index);
      const [x, z] = onAxis(5, Math.sin(a) * r, KOTO.z + Math.cos(a) * r);
      out.push({ ring, index, x, z, y: KOTO.tops[ring], heading: a + axisAngle(5) });
    }
  });
  return out;
}

/** Stones standing in the wading pool, as [x, z, radius, height] on axis 4. */
export const POOL_STONES: [number, number, number, number][] = [
  [-5.2, 3.6, 0.72, 4.6],
  [4.4, 6.2, 0.95, 3.1],
  [6.4, -3.4, 0.6, 2.2],
  [-1.2, 9.6, 0.55, 5.4],
  [-8.6, -4.4, 0.8, 1.5],
];

/* -------------------------------------------------------------------- build */

function axis(k: Kit, n: number, fn: () => void) {
  k.frame([0, 0, 0], [0, axisAngle(n), 0], fn);
}

/** Slabs laid end to end along +z, slightly uneven, with a smooth walk surface. */
function causeway(k: Kit, z0: number, z1: number, y0: number, y1: number, width: number, slab = 2.7) {
  const n = Math.max(1, Math.round((z1 - z0) / slab));
  const l = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const y = y0 + (y1 - y0) * t;
    k.box(
      [k.between(-0.05, 0.05), y - 0.45 + k.between(-0.035, 0.015), z0 + (i + 0.5) * l],
      [width + k.between(-0.14, 0.14), 0.9, l - 0.03],
      { r: [k.between(-0.008, 0.008), k.between(-0.012, 0.012), k.between(-0.01, 0.01)], bevel: 0.06, jitter: 0.03, faint: 'zZ', mat: MAT.paving },
    );
  }
  k.walkBox([0, 0, (z0 + z1) / 2], [width - 0.3, 0, z1 - z0 + 0.6], 0, [y0, y1]);
}

/** Two posts and a lintel across the path. */
function portal(k: Kit, z: number, y: number, clear: number, height: number, post: number, lintel: number) {
  for (const s of [-1, 1]) {
    k.box([s * (clear / 2 + post / 2), y + height / 2 - 0.4, z], [post, height + 0.8, post * 1.05], {
      bevel: 0.07, jitter: 0.07, collide: true, mat: MAT.monolith, r: [0, k.between(-0.03, 0.03), s * -0.012],
    });
  }
  k.box([0, y + height + lintel / 2, z], [clear + post * 3, lintel, post * 1.25], {
    bevel: 0.08, jitter: 0.06, faces: 'xXyYzZ', mat: MAT.monolith, r: [0, 0, k.between(-0.012, 0.012)], density: 12,
  });
}

/** Low stone lantern: a post with a hollow head. */
function lantern(k: Kit, x: number, z: number, y: number, power = 1) {
  k.box([x, y + 0.42, z], [0.3, 0.84, 0.3], { bevel: 0.03, jitter: 0.02, mat: MAT.monolith, r: [0, k.between(-0.2, 0.2), 0] });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    k.box([x + dx * 0.17, y + 1.0, z + dz * 0.17], [0.09, 0.34, 0.09], { bevel: 0.012, mat: MAT.monolith, density: 6 });
  }
  k.box([x, y + 1.25, z], [0.56, 0.16, 0.56], { bevel: 0.04, jitter: 0.02, faces: 'xXyYzZ', mat: MAT.monolith });
  k.lamp([x, y + 1.0, z], 0.07, 1.7 * power);
  k.blockCylinder([x, y - 0.2, z], 0.26, 1.6);
  LANTERNS.push([...k.point([x, y + 1.0, z]), k.region]);
}
/** World positions and region of every lantern flame, filled while building. */
export let LANTERNS: number[][] = [];

/** Curved megalith standing between two axes. */
function petal(k: Kit, a: number) {
  k.frame([0, 0, 0], [0, a - Math.PI / 2, 0], () => {
    const at = (t: number): Vec3 => [
      31.4 + 2.7 * Math.sin(Math.PI * t ** 0.85) * (1 - 0.2 * t) - 6.8 * t ** 2.2,
      -0.6 + 20.4 * t,
      0,
    ];
    k.sweep(
      (t) => {
        const p = at(t);
        const q = at(Math.min(1, t + 0.01));
        const o = at(Math.max(0, t - 0.01));
        return { p, n: [-(q[1] - o[1]), q[0] - o[0], 0] };
      },
      (t) => [2.1 * (1 - t) ** 0.8 + 0.42, 3.3 * (1 - t) ** 0.62 + 0.5],
      28,
      21.5,
      { mat: MAT.rib, cap: true, density: 7 },
    );
    k.blockBox([31.5, 1.4, 0], [2.7, 5, 3.6], 0);
  });
}

/** Full rings are cut open where a petal stands, never on an axis. */
const SEAM = axisAngle(3.5);

function centre(k: Kit) {
  const { r0, r1, y } = PLAZA;
  k.region = REGION.plaza;
  // Plaza: two bands of paving, an inner kerb and the outer retaining wall.
  k.disc([0, y, 0], r0 + 0.5, 20, SEAM, SEAM + TAU, 112, { mat: MAT.radial, density: 10 });
  k.disc([0, y, 0], 20, r1, SEAM, SEAM + TAU, 112, { mat: MAT.radial, density: 10 });
  k.disc([0, y + 0.14, 0], r0, r0 + 0.5, SEAM, SEAM + TAU, 112, { mat: MAT.radial, density: 10 });
  k.arcWall([0, y, 0], r0 + 0.5, 0, TAU, 0.14, 112, false, { density: 8 });
  k.arcWall([0, -0.4, 0], r0, 0, TAU, y + 0.54, 112, true, { density: 8 });
  k.arcWall([0, -0.4, 0], r1, 0, TAU, y + 0.4, 112, false, { density: 8, r1: r1 - 0.12 });
  k.walkDisc([0, y, 0], r0 + 0.75, r1 - 0.35);

  // The island and its bridge.
  k.disc([0, ISLAND.y, 0], 0, ISLAND.r, 0, TAU, 64, { mat: MAT.paving, density: 14 });
  k.arcWall([0, -0.4, 0], ISLAND.r, 0, TAU, ISLAND.y + 0.4, 64, false, { density: 9 });
  k.walkDisc([0, ISLAND.y, 0], 0, ISLAND.r - 0.35);
  for (let i = 0; i < 4; i++) {
    k.box([k.between(-0.03, 0.03), ISLAND.y - 0.25, 5.3 + i * 2.25], [1.9, 0.5, 2.22], {
      bevel: 0.05, jitter: 0.03, faces: 'xXyYzZ', faint: 'zZ', mat: MAT.paving, density: 12,
    });
  }
  k.walkBox([0, ISLAND.y, 8.6], [1.7, 0, 10.6], 0);

  // The table that carries the seventh work.
  k.cylinder([0, ISLAND.y, 0], 0.95, 0.72, 0.62, 40, { mat: MAT.monolith, density: 16, cap: false });
  k.cylinder([0, TABLE.y - 0.28, 0], TABLE.r - 0.06, TABLE.r, 0.28, 56, { mat: MAT.monolith, density: 22 });
  k.disc([0, TABLE.y - 0.28, 0], 0.6, TABLE.r - 0.06, 0, TAU, 40, { down: true, density: 6 });
  k.blockCylinder([0, ISLAND.y - 0.2, 0], TABLE.r, 1.4);
  k.lamp([0, TABLE.y + 0.75, 0], 0.3, 6);

  for (let i = 0; i < AXES; i++) petal(k, axisAngle(i + 0.5));

  // Lanterns at the foot of every second petal gap, facing the pool.
  for (let i = 0; i < AXES; i++) {
    const a = axisAngle(i + 0.5);
    k.frame([0, 0, 0], [0, a, 0], () => lantern(k, 0, 26.2, y, 1.1));
  }
}

function arrival(k: Kit) {
  k.region = REGION.causeway;
  // Landing: a round platform with two steps into the water and a tall stele.
  k.cylinder([0, -0.5, 103], 5.4, 5.25, 1.05, 56, { mat: MAT.paving, density: 9 });
  k.walkDisc([0, 0.55, 103], 0, 4.9);
  k.disc([0, 0.12, 103], 5.2, 6.5, 1.2, 1.2 + TAU, 56, { mat: MAT.radial });
  k.arcWall([0, -0.4, 103], 6.5, 0, TAU, 0.52, 56, false);
  k.box([0, 3.3, 107], [2.3, 6.2, 0.7], {
    bevel: 0.09, jitter: 0.16, mat: MAT.monolith, density: 14, collide: true, r: [0.02, 0, 0.012],
  });
  // The causeway, broken once and repaired with round stepping stones.
  causeway(k, 72.5, 98.2, 0.55, 0.55, 3.5);
  causeway(k, 32, 64.5, 0.55, 0.55, 3.5);
  for (let i = 0; i < 6; i++) {
    const z = 65.6 + i * 1.24;
    k.cylinder([Math.sin(i * 1.9) * 0.24, -0.5, z], 0.6, 0.57, 1.0 + k.between(-0.03, 0.03), 22, { mat: MAT.paving, density: 11 });
  }
  k.walkBox([0, 0.5, 68.6], [1.5, 0, 9], 0);
  for (let i = 0; i < 4; i++) {
    // The slabs that fell from the gap still lean in the water.
    k.box([k.between(2, 4.6) * (i % 2 ? 1 : -1), k.between(-0.25, 0.05), 66 + i * 1.7], [2.4, 0.7, 1.9], {
      r: [k.between(-0.3, 0.3), k.between(-0.8, 0.8), k.between(-0.35, 0.35)], bevel: 0.06, jitter: 0.12, mat: MAT.paving,
    });
  }
  for (const z of [92, 78, 58, 44]) {
    lantern(k, -1.45, z, 0.55);
    lantern(k, 1.45, z, 0.55);
  }
  // Steps up to the plaza.
  k.region = REGION.plaza;
  for (let i = 0; i < 4; i++) {
    const h = 0.55 + (0.65 * (i + 1)) / 4;
    k.box([0, h / 2 - 0.2, 31.6 - i * 0.95], [5.4 - i * 0.12, h + 0.4, 1.02], { bevel: 0.035, jitter: 0.02, faint: 'z', mat: MAT.paving, density: 11 });
  }
  k.walkBox([0, 0, 30.1], [4.8, 0, 4.6], 0, [1.2, 0.55]);
  k.walkBox([0, PLAZA.y, 27.4], [4.8, 0, 1.4], 0);
  portal(k, 33.6, 0.55, 4.3, 8.2, 2, 1.9);
}

/** Path from the plaza to the threshold of a work. */
function approach(k: Kit, n: number, end: number, y: number, width = 3) {
  k.region = REGION.path + n;
  causeway(k, 27.8, end, PLAZA.y, y, width);
  portal(k, 32.4, PLAZA.y, 2.7, 4.5, 1.05, 1.15);
  for (const z of [37.5, 44.5]) {
    if (z > end - 2) continue;
    const at = PLAZA.y + ((y - PLAZA.y) * (z - 27.8)) / (end - 27.8);
    lantern(k, -width / 2 + 0.28, z, at);
    lantern(k, width / 2 - 0.28, z, at);
  }
}

function hibiki(k: Kit) {
  const { z, y, inner, oculus, top, plate } = HIBIKI;
  approach(k, 1, 44, y + 0.2);
  // Dromos: walls that rise as the path narrows towards the dome.
  causeway(k, 44, 55, y + 0.2, y, 2.9);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const h = 1.5 + i * 0.72;
      k.box([s * 2.0, y + h / 2 - 0.5, 45.2 + i * 2.35], [1.1, h + 1, 2.4], { bevel: 0.06, jitter: 0.05, collide: true });
    }
  }
  k.region = REGION.hibiki;
  k.frame([0, y, z], [0, 0, 0], () => {
    const rows = 17;
    const ch = 0.66;
    const rise = rows * ch;
    const ri = (i: number) => Math.max(oculus, inner * (1 - ((i + 0.4) / rows) ** 2.1) ** 0.56);
    const ro = (i: number) => ri(i) + 1.9 - i * 0.045;
    const door = { half: 1.5, h: 3.3 };
    for (let i = 0; i < rows; i++) {
      const open = i * ch < door.h - 0.01;
      const [r, R, base] = [ri(i), ro(i), i * ch];
      const span = (q: number): [number, number] => {
        const d = open ? Math.asin(door.half / q) : 0;
        return [Math.PI + d, Math.PI + TAU - d];
      };
      const [a0, a1] = span(r);
      const [b0, b1] = span(R);
      k.arcWall([0, base, 0], r, a0, a1, ch, 64, true, { density: 10 });
      k.arcWall([0, base, 0], R, b0, b1, ch, 64, false, { density: 7 });
      if (i > 0) k.disc([0, base, 0], r, ri(i - 1) + 0.02, 0, TAU, 64, { down: true, density: 10 });
      const next = i < rows - 1 ? ro(i + 1) : ri(i);
      k.disc([0, base + ch, 0], next - 0.02, R, 0, TAU, 64, { density: 7 });
    }
    k.disc([0, 0, 0], 0, inner + 0.3, 0, TAU, 64, { mat: MAT.paving, density: 18 });
    k.walkDisc([0, 0, 0], 0, inner - 0.35);
    // Bench around the wall, open at the door.
    const gap = 0.32;
    k.disc([0, 0.42, 0], inner - 1, inner + 0.1, Math.PI + gap, Math.PI + TAU - gap, 64, { density: 11 });
    k.arcWall([0, 0, 0], inner - 1, Math.PI + gap, Math.PI + TAU - gap, 0.42, 64, true, { density: 11 });
    k.blockArc([0, 0, 0], inner - 1, inner + 2.4, Math.PI + gap, Math.PI + TAU - gap, 6);
    k.blockArc([0, 0, 0], inner - 0.3, inner + 2.4, Math.PI + 0.16, Math.PI + gap, 6);
    k.blockArc([0, 0, 0], inner - 0.3, inner + 2.4, Math.PI + TAU - gap, Math.PI + TAU - 0.16, 6);
    // Door frame.
    for (const s of [-1, 1]) {
      k.box([s * 1.62, door.h / 2, -inner - 0.8], [0.72, door.h + 0.2, 2.9], { bevel: 0.05, jitter: 0.03, collide: true });
    }
    k.box([0, door.h + 0.42, -inner - 0.85], [4.4, 0.86, 3.1], { bevel: 0.06, jitter: 0.03, faces: 'xXyYzZ' });
    // The sounding plate on its foot.
    k.cylinder([0, 0, 0], 1.15, 0.8, top - y - 0.1, 36, { mat: MAT.monolith, density: 14, cap: false });
    k.box([0, top - y - 0.06, 0], [plate, 0.12, plate], {
      r: [0, Math.PI / 4, 0], bevel: 0.015, faces: 'xXyYzZ', mat: MAT.polished, density: 26, albedo: 0.22,
    });
    k.blockCylinder([0, 0, 0], plate * 0.62, 2.2);
    for (let i = 0; i < 7; i++) {
      const a = ((i + 0.5) * TAU) / 7 + Math.PI;
      k.cylinder([Math.sin(a) * 4.7, 0, Math.cos(a) * 4.7], 0.2, 0.14, 0.86, 14, { mat: MAT.monolith, density: 12 });
      k.blockCylinder([Math.sin(a) * 4.7, 0, Math.cos(a) * 4.7], 0.2, 1);
    }
    k.beam([0, rise + 8, 0], [0, -1, 0], oculus, 0.05, 5.2);
    k.lamp([0, top - y + 0.8, 0], 0.5, 5);
  });
}

function irodori(k: Kit) {
  const { z, y, hx, hz, h } = IRODORI;
  approach(k, 2, z - hz - 1.4, y);
  k.region = REGION.irodori;
  k.frame([0, y, z], [0, 0, 0], () => {
    const t = 1.6;
    const o = t / 2;
    k.grid(20, 22, hx * 2, hz * 2, (u, v) => ({
      p: [(u * 2 - 1) * hx, 0, (1 - v * 2) * hz], n: [0, 1, 0], t: [u * hx * 2, v * hz * 2],
    }), { mat: MAT.polished, density: 16, albedo: 0.55 });
    k.walkBox([0, 0, 0], [hx * 2 - 0.6, 0, hz * 2 - 0.6], 0);
    k.walkBox([0, 0, -hz - 0.8], [2.4, 0, 3.4], 0);
    k.box([0, -0.25, -hz - 0.8], [2.7, 0.5, 1.7], { mat: MAT.paving, density: 12 });
    // Near wall with the door, far wall with the slit, two blind walls.
    k.masonry([-hx - t, -hz - o], [hx + t, -hz - o], -0.4, h + 0.4, t, { openings: [{ at: hx + t, w: 2.7, h: 4.4 }], density: 10 });
    k.masonry([hx + t, hz + o], [-hx - t, hz + o], -0.4, h + 0.4, t, { openings: [{ at: hx + t, w: 0.42, h: 7.6 }], density: 10 });
    k.masonry([hx + o, hz], [hx + o, -hz], -0.4, h + 0.4, t, { density: 10 });
    k.masonry([-hx - o, -hz], [-hx - o, hz], -0.4, h + 0.4, t, { density: 10 });
    k.box([0, 4.4, -hz - o], [3.9, 0.9, t + 0.3], { faces: 'xXyYzZ', bevel: 0.06 });
    // Roof carried by deep beams.
    k.box([0, h + 0.45, 0], [hx * 2 + 3.4, 0.9, hz * 2 + 3.4], { faces: 'xXyYzZ', bevel: 0.1, density: 8 });
    for (let i = 0; i < 6; i++) {
      k.box([0, h - 0.4, -hz + 1.8 + i * 3.48], [hx * 2 + 0.4, 0.95, 0.8], { faces: 'yzZ', bevel: 0.05, density: 9 });
    }
    k.panel([-7, 0.05, 7], [14, 0, 0], [0, 0, -14], 0.55);
  });
}

function toki(k: Kit) {
  const { count, floor, end, balcony, z0 } = TOKI;
  approach(k, 3, 40.5, floor);
  k.region = REGION.toki;
  causeway(k, 40.5, end - balcony + 0.4, floor, floor, 2.7, 2.4);
  for (let i = 0; i < count; i++) {
    const h = ribApex(i);
    const w = ribHalf(i);
    const arch = catenary(h, w, 0.5);
    // A few ribs have lost one side.
    const [t0, t1] = i === 11 || i === 12 ? [0, 0.56] : i === 25 ? [0.43, 1] : [0, 1];
    k.frame([0, 0, ribZ(i)], [0, 0, 0], () => {
      k.sweep(
        (t) => arch.at(t0 + (t1 - t0) * t),
        (t) => {
          const s = Math.abs((t0 + (t1 - t0) * t) * 2 - 1);
          return [0.36 + 0.5 * s ** 2.4, 0.3 + 0.12 * s];
        },
        26,
        arch.length * (t1 - t0),
        { mat: MAT.rib, density: 8 },
      );
    });
    if (i === count - 1) continue;
    const next = ribApex(i + 1);
    const run = TOKI.step;
    k.box([0, (h + next) / 2 - 0.02, ribZ(i) + run / 2], [0.26, 0.26, Math.hypot(run, h - next) + 0.04], {
      r: [Math.atan2(h - next, run), 0, 0], faces: 'xXyYzZ', faint: 'zZ', bevel: 0.03, mat: MAT.rib,
    });
  }
  k.frame([0, 0, end], [0, 0, 0], () => {
    k.cylinder([0, -0.5, 0], balcony + 0.1, balcony, floor + 0.5, 56, { mat: MAT.paving, density: 10 });
    k.walkDisc([0, floor, 0], 0, balcony - 0.4);
    k.arcWall([0, floor, 0], balcony - 0.12, -2.3, 2.3, 0.5, 40, true);
    k.arcWall([0, floor, 0], balcony, -2.3, 2.3, 0.5, 40, false);
    k.disc([0, floor + 0.5, 0], balcony - 0.12, balcony, -2.3, 2.3, 40);
  });
  k.lamp([0, floor + 2.6, z0 - 3], 0.2, 2);
}

function nagare(k: Kit) {
  const { z, r, bed, water, rim } = NAGARE;
  approach(k, 4, z - r - 1.6, rim);
  k.region = REGION.nagare;
  k.frame([0, 0, z], [0, 0, 0], () => {
    const door = 0.115;
    k.disc([0, rim, 0], r, r + 1.5, 1.2, 1.2 + TAU, 96, { mat: MAT.radial, density: 11 });
    k.arcWall([0, bed, 0], r, 0, TAU, rim - bed, 96, true, { density: 9 });
    k.arcWall([0, -0.4, 0], r + 1.5, 0, TAU, rim + 0.4, 96, false, { density: 8, r1: r + 1.42 });
    k.disc([0, bed, 0], 0, r, 0, TAU, 96, { mat: MAT.paving, density: 8 });
    k.walkDisc([0, rim, 0], r + 0.15, r + 1.25);
    k.walkBox([0, rim, -r - 1.2], [2.7, 0, 1.6], 0);
    k.walkDisc([0, bed, 0], 0, r - 0.35, true);
    // Three broad steps into the water.
    for (let i = 0; i < 3; i++) {
      const h = rim - bed - ((rim - bed) * (i + 0.6)) / 3.4;
      k.box([0, bed + h / 2, -r + 0.35 + i * 0.7], [4.2 - i * 0.3, h, 0.74], { bevel: 0.03, faint: 'z', mat: MAT.paving, density: 11 });
    }
    k.walkBox([0, 0, -r + 1], [3.6, 0, 3.4], 0, [rim, bed], true);
    k.blockArc([0, bed, 0], r - 0.1, r + 0.1, Math.PI + door, Math.PI + TAU - door, 0.2);
    for (const [x, sz, q, h] of POOL_STONES) {
      k.cylinder([x, bed - 0.1, sz], q, q * 0.62, h, 18, {
        mat: MAT.monolith, density: 10, rows: 5, profile: (v) => 1 + 0.12 * Math.sin(v * 7 + q * 9),
      });
      k.blockCylinder([x, bed - 0.1, sz], q + 0.05, h);
    }
    k.panel([-9, water, 9], [18, 0, 0], [0, 0, -18], 0.22);
  });
}

function koto(k: Kit) {
  const { z, radii, tops, summit, gates: n, gap } = KOTO;
  approach(k, 5, z - 19.6, tops[0]);
  k.region = REGION.koto;
  k.frame([0, 0, z], [0, 0, 0], () => {
    // A hill of low terraces; each ring of stones stands on the edge of one.
    const edge = [19.4, 15.4, 12.4, 9.4, 6.6, 3.3];
    const levels = [...tops, summit];
    levels.forEach((h, i) => {
      const below = i === 0 ? -0.4 : levels[i - 1];
      k.arcWall([0, below, 0], edge[i], 0, TAU, h - below, 88, false, { density: 9 });
      if (i < 5) k.disc([0, h, 0], edge[i + 1] - 0.02, edge[i], 1.2, 1.2 + TAU, 88, { mat: MAT.radial, density: 10 });
      else k.disc([0, h, 0], 0, edge[i], 0, TAU, 56, { mat: MAT.paving, density: 14 });
      k.walkDisc([0, h, 0], 0, edge[i] - (i === 0 ? 0.5 : 0));
    });
    k.walkBox([0, tops[0], -edge[0]], [2.7, 0, 1.8], 0);
    radii.forEach((r, j) => {
      const half = Math.asin(gap / 2 / r);
      for (let i = 0; i < n; i++) {
        const a0 = gateAngle(j, i) + half;
        const a1 = gateAngle(j, i + 1) - half;
        const count = Math.max(1, Math.round(((a1 - a0) * r) / 1.5));
        for (let q = 0; q < count; q++) {
          const a = a0 + ((a1 - a0) * (q + 0.5)) / count;
          const w = (2 * r * Math.sin((a1 - a0) / count / 2)) - 0.1;
          const post = q === 0 || q === count - 1;
          const h = post ? 1.95 : k.between(1.1, 1.5);
          k.box([Math.sin(a) * r, tops[j] + h / 2 - 0.15, Math.cos(a) * r], [w, h + 0.3, k.between(0.3, 0.38)], {
            r: [k.between(-0.03, 0.03), a, k.between(-0.025, 0.025)], bevel: 0.05, jitter: 0.07, mat: MAT.monolith, density: 11, faint: 'xX',
          });
        }
        k.blockArc([0, tops[j], 0], r - 0.28, r + 0.28, a0, a1, 2.2);
      }
    });
    // The stone on which the visitor's poem appears.
    k.box([0, summit + 2.15, 0.7], [2.5, 4.7, 0.55], {
      bevel: 0.08, jitter: 0.12, mat: MAT.polished, density: 16, collide: true, r: [0.015, 0, -0.01], albedo: 0.3,
    });
    k.lamp([0, summit + 1.6, -2.1], 0.35, 9);
  });
}

function moe(k: Kit) {
  const { z, y, half, h, bed } = MOE;
  approach(k, 6, z - half - 1.5, y);
  k.region = REGION.moe;
  k.frame([0, y, z], [0, 0, 0], () => {
    const t = 1.5;
    const o = t / 2;
    k.grid(12, 12, half * 2, half * 2, (u, v) => ({
      p: [(u * 2 - 1) * half, 0, (1 - v * 2) * half], n: [0, 1, 0], t: [u * half * 2, v * half * 2],
    }), { mat: MAT.paving, density: 11 });
    k.walkBox([0, 0, 0], [half * 2 - 0.5, 0, half * 2 - 0.5], 0);
    k.walkBox([0, 0, -half - 0.9], [2.4, 0, 3.4], 0);
    k.box([0, -0.25, -half - 0.8], [2.7, 0.5, 1.7], { mat: MAT.paving });
    k.masonry([-half - t, -half - o], [half + t, -half - o], -0.4, h + 0.4, t, { openings: [{ at: half + t, w: 2.7, h: 4.2 }] });
    k.box([0, 4.25, -half - o], [3.9, 0.85, t + 0.3], { faces: 'xXyYzZ', bevel: 0.06 });
    k.masonry([half + o, half], [half + o, -half], -0.4, h + 0.4, t, {
      ruin: (x, v) => v > 0.62 + 0.3 * Math.abs(Math.sin(x * 0.41 + 1)),
    });
    k.masonry([-half - o, -half], [-half - o, half], -0.4, h + 0.4, t, {
      ruin: (x, v) => v > 0.66 + 0.34 * Math.abs(Math.sin(x * 0.33 + 0.4)),
    });
    // The seaward wall has fallen: only its shoulders are left.
    k.masonry([half + t, half + o], [-half - t, half + o], -0.4, h + 0.4, t, {
      ruin: (x, v) => v > 0.1 + 0.9 * Math.min(1, Math.abs(x - half - t) / half) ** 1.7,
    });
    for (let i = 0; i < 7; i++) {
      const a = k.between(-1, 1);
      k.box([a * 7, k.between(-0.8, -0.2), half + 3 + k.between(0, 5)], [k.between(1.4, 2.5), 1.1, 1.5], {
        r: [k.between(-0.6, 0.6), k.between(0, 3), k.between(-0.5, 0.5)], bevel: 0.07, jitter: 0.1,
      });
    }
    // A cloister along the two standing walls.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const cz = -half + 1.9 + i * 3.72;
        k.cylinder([s * (half - 3), 0, cz], 0.36, 0.29, 3.5, 20, { mat: MAT.monolith, cap: false, density: 10, rows: 3, profile: (v) => 1 + 0.05 * Math.sin(v * Math.PI) });
        k.box([s * (half - 3), 3.62, cz], [0.95, 0.26, 0.95], { faces: 'xXyYzZ', bevel: 0.03 });
        k.blockCylinder([s * (half - 3), 0, cz], 0.38, 3);
      }
      k.box([s * (half - 3), 3.98, 0], [0.7, 0.5, half * 2 - 1.6], { faces: 'xXyYzZ', bevel: 0.05 });
      k.box([s * (half - 1.4), 4.38, 0], [3.9, 0.34, half * 2 - 1.2], { faces: 'xXyYzZ', bevel: 0.05 });
    }
    // Bed of bare ground, ringed with a kerb.
    k.disc([0, 0.13, 0], bed, bed + 0.45, 1.2, 1.2 + TAU, 64, { mat: MAT.radial, density: 12 });
    k.arcWall([0, 0, 0], bed + 0.45, 0, TAU, 0.13, 64, false);
    k.disc([0, 0.09, 0], 0, bed + 0.02, 0, TAU, 64, { mat: MAT.earth, density: 13, albedo: 0.32 });
    k.blockCylinder([0, 0, 0], bed - 0.4, 1);
    k.lamp([0, 4.2, 0], 1.1, 16);
  });
}

/** A small round stone apart from everything, for whoever wanders off. */
function islet(k: Kit) {
  k.region = REGION.causeway;
  const { x, z, r, y } = ISLET;
  k.cylinder([x, -0.5, z], r + 0.1, r, y + 0.5, 44, { mat: MAT.paving, density: 11 });
  k.walkDisc([x, y, z], 0, r - 0.3);
  k.box([x, y + 0.25, z + 0.9], [1.05, 0.5, 1.25], { bevel: 0.04, jitter: 0.02, mat: MAT.monolith, density: 14, collide: true });
  const n = 15;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.6) / n;
    const sx = -2 + (x + r + 1.6) * t;
    const sz = 59.6 + (z - 59.6) * t + Math.sin(i * 1.3) * 0.22;
    k.cylinder([sx, -0.5, sz], 0.52, 0.48, 0.96 + k.between(-0.03, 0.03), 18, { mat: MAT.paving, density: 10 });
  }
  const dx = x + r + 1.6;
  const dz = z - 59.6;
  k.walkBox([-1.2 + dx / 2, 0.46, 59.6 + dz / 2], [1.35, 0, Math.hypot(dx, dz) + 3.6], Math.atan2(dx, dz));
}

/** Megaliths out in the water, from wading distance to the edge of sight. */
function seaStones(k: Kit) {
  k.region = REGION.causeway;
  const rnd = mulberry(4021);
  for (let i = 0; i < 26; i++) {
    const sector = i % 7;
    const a = axisAngle(sector + 0.5) + (rnd() - 0.5) * 0.34;
    const r = 58 + rnd() * 74;
    const h = 1.6 + rnd() ** 2 * 9;
    k.box([Math.sin(a) * r, h / 2 - 0.9, Math.cos(a) * r], [1.1 + rnd() * 1.3, h + 1.6, 0.8 + rnd() * 0.9], {
      r: [(rnd() - 0.5) * 0.5, rnd() * 3, (rnd() - 0.5) * 0.42], bevel: 0.1, jitter: 0.25, mat: MAT.monolith, density: 4,
    });
  }
  // Far shapes, too large and too distant to explain.
  for (const [a, r, h, w] of [[2.55, 330, 74, 17], [3.35, 410, 118, 24], [4.7, 300, 52, 13], [1.45, 360, 66, 15], [5.5, 440, 90, 20]]) {
    k.frame([Math.sin(a) * r, -2, Math.cos(a) * r], [0, a + 0.5, 0], () => {
      const at = (t: number): Vec3 => [Math.sin(t * 1.5) * h * 0.24, h * t, 0];
      k.sweep(
        (t) => {
          const e = 0.01;
          const p = at(t);
          const q = at(t + e);
          return { p, n: [-(q[1] - p[1]), q[0] - p[0], 0] };
        },
        (t) => [w * (1 - t) ** 0.7 + 0.6, w * 0.7 * (1 - t) ** 0.6 + 0.5],
        18, h, { mat: MAT.rib, density: 0.7, cap: true },
      );
    });
  }
}

/** Build the whole museum. Deterministic. */
export function buildWorld() {
  const k = new Kit();
  LANTERNS = [];
  centre(k);
  arrival(k);
  axis(k, 1, () => hibiki(k));
  axis(k, 2, () => irodori(k));
  axis(k, 3, () => toki(k));
  axis(k, 4, () => nagare(k));
  axis(k, 5, () => koto(k));
  axis(k, 6, () => moe(k));
  islet(k);
  seaStones(k);
  const fill = k.pack();
  if (fill > 1) throw new Error(`lightmap atlas overflow: ${fill.toFixed(3)}`);
  return { kit: k, fill, lanterns: LANTERNS };
}
