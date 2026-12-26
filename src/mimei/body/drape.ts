import { DataTexture, FloatType, NearestFilter, RGBAFormat, Vector4 } from 'three';

/**
 * A skirt or a cloak as a sheet of points that falls over the legs when the
 * visitor kneels. What is sewn stays as it is: every point of a garment keeps
 * its distance to the sheet, and the sheet alone is moved.
 */
export type P = [number, number, number];
/** From one place to another, thick at the first end and at the second. */
export interface Limb { a: P; b: P; r: number; q: number }
/** The ground under the figure: height in the middle, and how it rises to the left and ahead. */
export type Ground = [number, number, number];

const { cos, sin, sqrt, max, min, hypot, PI } = Math;
const STEP = 1 / 120;

export class Sheet {
  readonly wide: number;
  private n: number;
  private at: Float32Array;
  private old: Float32Array;
  private rest: Float32Array;
  /** Pairs of points, how far apart they are, and how much that matters. */
  private pair: Uint16Array;
  private far: Float32Array;
  private firm: Float32Array;
  /** Threads that run down: they are gathered while she kneels, or there would be a heap of cloth on the ground. */
  private down: Float32Array;
  private pixels: Float32Array;
  /** Which way is outwards, column by column. */
  private out: Float32Array;
  readonly texture: DataTexture;
  /** Columns, rows, height of the first row and of the last. */
  readonly size: Vector4;
  private owed = 0;
  private still = 0;

  /** `open`: it is not sewn together in front. */
  constructor(shape: (a: number, y: number) => P, private top: number, bottom: number, private open: boolean, columns = 72, private rows = 30) {
    const wide = (this.wide = columns + 1);
    const n = (this.n = wide * (rows + 1));
    this.rest = new Float32Array(n * 3);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) this.rest.set(shape((i / columns) * 2 * PI, top + ((bottom - top) * j) / rows), (j * wide + i) * 3);
    this.out = new Float32Array(Array.from({ length: wide }, (_, i) => [sin((i / columns) * 2 * PI), cos((i / columns) * 2 * PI)]).flat());
    this.at = this.rest.slice();
    this.old = this.rest.slice();
    const pairs: [number, number, number, number][] = [];
    const id = (i: number, j: number) => j * wide + (open ? i : ((i % columns) + columns) % columns);
    const has = (i: number, j: number) => j <= rows && (!open || (i >= 0 && i <= columns));
    // Threads down and across, then the bias, then what keeps it from folding like paper.
    const kinds: [number, number, number][] = [[0, 1, 1], [1, 0, 1], [1, 1, 0.35], [-1, 1, 0.35], [0, 2, 0.30], [2, 0, 0.16], [4, 0, 0.10]];
    // Every other one first: neighbours that are moved one after another drag the cloth to one side.
    for (const [di, dj, firm] of kinds) for (const odd of [0, 1]) for (let j = 0; j <= rows; j++) for (let i = 0; i < (open ? wide : columns); i++) {
      if (((dj ? j : i) & 1) !== odd || !has(i + di, j + dj)) continue;
      pairs.push([id(i, j), id(i + di, j + dj), firm, dj]);
    }
    this.pair = new Uint16Array(pairs.flatMap(([a, b]) => [a, b]));
    this.firm = new Float32Array(pairs.map((p) => p[2]));
    // Behind her there is the least way to go down.
    this.down = new Float32Array(pairs.map((p) => (p[3] ? 1 + 0.55 * (0.5 - 0.5 * cos(((p[0] % wide) / columns) * 2 * PI)) : 0)));
    this.far = new Float32Array(pairs.map(([a, b]) => hypot(...[0, 1, 2].map((c) => this.rest[a * 3 + c] - this.rest[b * 3 + c]))));
    // Bands: where it is, which way it faces, which way it falls; now, and as it was sewn.
    this.pixels = new Float32Array(n * 6 * 4);
    this.texture = new DataTexture(this.pixels, wide, (rows + 1) * 6, RGBAFormat, FloatType);
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    this.size = new Vector4(columns, rows, top, bottom);
    this.write(3, this.rest);
    this.write(0, this.rest);
  }

  /** Back to how it was sewn. */
  reset() {
    this.at.set(this.rest);
    this.old.set(this.rest);
    this.still = this.owed = 0;
    this.write(0, this.at);
  }

  /** `hold` tells where the first row is carried to; `loose` 0 brings everything back to where it hung. */
  update(dt: number, hold: (p: P) => P, limbs: Limb[], ground: Ground, loose: number, gather: number, moved: boolean) {
    this.still = moved ? 0 : this.still + dt;
    // Once it has settled nothing has to be reckoned any more.
    if (this.still > 1.6) return;
    this.owed = min(this.owed + dt, 0.05);
    while (this.owed >= STEP) {
      this.owed -= STEP;
      this.step(hold, limbs, ground, loose, gather);
    }
    this.write(0, this.at);
  }

  /* Plain numbers from here on: this runs hundreds of times a second, and small arrays would have to be cleared away again. */

  private step(hold: (p: P) => P, limbs: Limb[], ground: Ground, loose: number, gather: number) {
    const { down, at, old, rest, wide, n, pair, far, firm } = this;
    const drag = 0.985 - 0.1 * max(0, this.still - 0.7);
    const fall = 9.8 * STEP * STEP;
    const free = wide * 3;
    for (let i = free; i < n * 3; i++) {
      const v = max(-0.03, min(0.03, (at[i] - old[i]) * drag));
      old[i] = at[i];
      at[i] += v - (i % 3 === 1 ? fall : 0);
    }
    for (let i = 0; i < wide; i++) at.set(hold([rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]]), i * 3);
    const all = far.length;
    for (let round = 0; round < 7; round++) {
      for (let k = 0; k < all; k++) {
        const a = pair[k * 2] * 3;
        const b = pair[k * 2 + 1] * 3;
        const wa = a < free ? 0 : 1;
        const wb = b < free ? 0 : 1;
        if (wa + wb === 0) continue;
        const x = at[b] - at[a];
        const y = at[b + 1] - at[a + 1];
        const z = at[b + 2] - at[a + 2];
        const d = sqrt(x * x + y * y + z * z) || 1e-6;
        const q = (firm[k] * (d - far[k] * (1 - down[k] * gather))) / d / (wa + wb);
        if (wa) {
          at[a] += x * q;
          at[a + 1] += y * q;
          at[a + 2] += z * q;
        }
        if (wb) {
          at[b] -= x * q;
          at[b + 1] -= y * q;
          at[b + 2] -= z * q;
        }
      }
      if (round % 3 === 0) {
        this.spread();
        this.keepOut(limbs, ground);
      }
    }
    if (loose < 1) {
      // How it hung, for somebody as tall as she is at this moment.
      const tall = at[1] / rest[1];
      const ahead = (at[2] - rest[2]) / rest[1];
      const k = 1 - loose;
      for (let i = free; i < n * 3; i += 3) {
        at[i] += (rest[i] - at[i]) * k;
        at[i + 1] += (rest[i + 1] * tall - at[i + 1]) * k;
        at[i + 2] += (rest[i + 2] + ahead * rest[i + 1] - at[i + 2]) * k;
      }
    }
    if (!this.open) for (let j = 0; j <= this.rows; j++) for (let c = 0; c < 3; c++) at[(j * wide + wide - 1) * 3 + c] = at[j * wide * 3 + c];
  }

  /** From row to row it opens and never climbs: cloth that runs back under itself would show its lining. */
  private spread() {
    const { at, wide, n, out } = this;
    for (let v = wide; v < n; v++) {
      const i = v * 3;
      const u = i - wide * 3;
      const x = out[(v % wide) * 2];
      const z = out[(v % wide) * 2 + 1];
      if (at[i + 1] > at[u + 1] + 0.002) at[i + 1] = at[u + 1] + 0.002;
      const back = (at[i] - at[u]) * x + (at[i + 2] - at[u + 2]) * z + 0.004;
      if (back >= 0) continue;
      at[i] -= x * back;
      at[i + 2] -= z * back;
    }
  }

  private keepOut(limbs: Limb[], ground: Ground) {
    const { at, old, wide, n } = this;
    for (let l = 0; l < limbs.length; l++) {
      const { a, b, r, q } = limbs[l];
      const ax = a[0];
      const ay = a[1];
      const az = a[2];
      const dx = b[0] - ax;
      const dy = b[1] - ay;
      const dz = b[2] - az;
      const long = dx * dx + dy * dy + dz * dz || 1e-6;
      const top = max(ay, b[1]) + max(r, q);
      const low = min(ay, b[1]) - max(r, q);
      for (let i = wide * 3; i < n * 3; i += 3) {
        const py = at[i + 1] - ay;
        if (at[i + 1] > top || at[i + 1] < low) continue;
        const px = at[i] - ax;
        const pz = at[i + 2] - az;
        const t = max(0, min(1, (px * dx + py * dy + pz * dz) / long));
        const x = px - dx * t;
        const y = py - dy * t;
        const z = pz - dz * t;
        const s = r + (q - r) * t;
        const d2 = x * x + y * y + z * z;
        if (d2 >= s * s || d2 < 1e-9) continue;
        const k = s / sqrt(d2) - 1;
        at[i] += x * k;
        at[i + 1] += y * k;
        at[i + 2] += z * k;
        // Cloth on cloth holds on.
        old[i] += (at[i] - old[i]) * 0.25;
        old[i + 1] += (at[i + 1] - old[i + 1]) * 0.25;
        old[i + 2] += (at[i + 2] - old[i + 2]) * 0.25;
      }
    }
    const g = ground[0];
    const gx = ground[1];
    const gz = ground[2];
    for (let i = wide * 3; i < n * 3; i += 3) {
      // Two folds on the ground do not lie in the same place.
      const low = g + gx * at[i] + gz * at[i + 2] + 0.006 + 0.012 * (1 - (i / 3 / wide) / (this.rows + 1));
      if (at[i + 1] >= low) continue;
      at[i + 1] = low;
      old[i] += (at[i] - old[i]) * 0.3;
      old[i + 2] += (at[i + 2] - old[i + 2]) * 0.3;
    }
  }

  private write(band: number, p: Float32Array) {
    const { wide, rows, open, pixels, n } = this;
    const last = wide - 1;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < wide; i++) {
      const v = j * wide + i;
      const l = i ? i - 1 : open ? 0 : last - 1;
      const r = i < last ? i + 1 : open ? last : 1;
      const a = (j * wide + l) * 3;
      const b = (j * wide + r) * 3;
      const u = (max(0, j - 1) * wide + i) * 3;
      const w = (min(rows, j + 1) * wide + i) * 3;
      const ax = p[b] - p[a];
      const ay = p[b + 1] - p[a + 1];
      const az = p[b + 2] - p[a + 2];
      const dx = p[w] - p[u];
      const dy = p[w + 1] - p[u + 1];
      const dz = p[w + 2] - p[u + 2];
      const x = dy * az - dz * ay;
      const y = dz * ax - dx * az;
      const z = dx * ay - dy * ax;
      const k = sqrt(x * x + y * y + z * z) || 1;
      const d = sqrt(dx * dx + dy * dy + dz * dz) || 1;
      let o = (band * n + v) * 4;
      pixels[o] = p[v * 3];
      pixels[o + 1] = p[v * 3 + 1];
      pixels[o + 2] = p[v * 3 + 2];
      o += n * 4;
      pixels[o] = x / k;
      pixels[o + 1] = y / k;
      pixels[o + 2] = z / k;
      o += n * 4;
      pixels[o] = dx / d;
      pixels[o + 1] = dy / d;
      pixels[o + 2] = dz / d;
    }
    this.texture.needsUpdate = true;
  }
}

/** A ring by height: half width, half depth, middle. */
export const ring = (at: (y: number) => P) => (a: number, y: number): P => {
  const [x, z, middle] = at(y);
  return [sin(a) * x, y, middle + cos(a) * z];
};

/** For the vertex shader: how a place on the standing figure moves with trunk and sheet. */
export const DRAPE = /* glsl */ `
uniform float uKneel;                 /* 0: she stands or walks, and nothing of this is looked at */
uniform mat4 uHips, uChest;
uniform highp sampler2D uSheet;
uniform vec4 uSheetSize;              /* columns, rows, height of the first and of the last, which is lower */
vec3 onSheet(int band, vec2 q) {
  ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i); int rows = int(uSheetSize.y) + 1;
  ivec2 o = ivec2(0, band * rows), m = ivec2(uSheetSize.xy);
  ivec2 j = min(i + 1, m);
  return mix(mix(texelFetch(uSheet, o + i, 0).xyz, texelFetch(uSheet, o + ivec2(j.x, i.y), 0).xyz, f.x),
    mix(texelFetch(uSheet, o + ivec2(i.x, j.y), 0).xyz, texelFetch(uSheet, o + j, 0).xyz, f.x), f.y);
}
mat3 lie(vec3 n, vec3 d) { n = unit(n + 1e-5); vec3 s = unit(cross(d, n) + 1e-5); return mat3(s, n, cross(n, s)); }
/* p: a place on whoever stands; a: round the body, 0 in front, less than a turn; n: any direction there. */
void kneel(inout vec3 p, float a, inout vec3 n, inout vec3 m) {
  if (uKneel <= 0.0) return;
  float w = smoothstep(0.95, 1.22, p.y);
  vec3 up = mix((uHips * vec4(p, 1.0)).xyz, (uChest * vec4(p, 1.0)).xyz, w);
  mat3 turn = mat3(uHips) * (1.0 - w) + mat3(uChest) * w;
  float low = 1.0 - smoothstep(uSheetSize.z - 0.05, uSheetSize.z + 0.01, p.y);
  if (low <= 0.0) { p = up; n = turn * n; m = turn * m; return; }
  vec2 q = vec2(a / (2.0 * PI) * uSheetSize.x, clamp((uSheetSize.z - p.y) / max(uSheetSize.z - uSheetSize.w, 1e-3), 0.0, 1.0) * uSheetSize.y);
  mat3 was = lie(onSheet(4, q), onSheet(5, q)), is = lie(onSheet(1, q), onSheet(2, q));
  mat3 by = is * transpose(was);
  vec3 off = transpose(was) * (p - onSheet(3, q));
  /* Where cloth is bent sharply it has to be thin, or its lining would come through. */
  off.y *= mix(1.0, off.y < 0.0 ? 0.15 : 0.45, smoothstep(0.0, 0.7, uKneel));
  p = mix(up, onSheet(0, q) + is * off, low);
  n = mix(turn * n, by * n, low); m = mix(turn * m, by * m, low);
}
`;
