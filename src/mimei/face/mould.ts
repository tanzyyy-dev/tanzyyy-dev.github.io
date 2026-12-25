import type { Form } from '../wear/me';

/**
 * How the visitor's own measures change the head. Every measure pushes the
 * places around it a little, softly and further away not at all; lids, looks,
 * lashes, make-up and hair go through the same push and stay together.
 *
 * Metres from the middle between the eyes: x to her left, y up, z forward.
 */
export type Push = (x: number, y: number, z: number, out: number[]) => void;
export interface Mould {
  push: Push;
  /** What hair and the back of the head feel of it: the outline only. */
  outline: Push | null;
  /** Size and slant of the eyes, how much longer they are than high, and how much wider they are open. */
  eye: { size: number; slant: number; wide: number; open: number };
}

/** The middle of the eyeballs, and the part around them that moves as one piece. */
const EYE = [0.0297, 0.0001, 0.0002];
const WHOLE = 0.0195;
const SOFT = 0.060;

const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bell = (v: number) => (v * v > 9 ? 0 : Math.exp(-v * v));

export function mould(form: Form | undefined): Mould | null {
  if (!form || !Object.values(form).some(Boolean)) return null;
  const m = (k: keyof Form) => (form[k] ?? 0) / 100;
  const [wide, long, cheek, cheekY, jaw, jawY, chin, point] = [m('wide'), m('long'), m('cheek'), m('cheekY'), m('jaw'), m('jawY'), m('chin'), m('point')];
  const [browY, browX, browTilt, browThick, browLong, browArch] = [m('browY'), m('browX'), m('browTilt'), m('browThick'), m('browLong'), m('browArch')];
  const [eyeSize, eyeX, eyeY, eyeTilt, eyeOpen] = [m('eyeSize'), m('eyeX'), m('eyeY'), m('eyeTilt'), m('eyeOpen')];
  const [noseZ, bridge, noseWide, noseLong, noseUp, noseX, noseTall] = [m('noseZ'), m('bridge'), m('noseWide'), m('noseLong'), m('noseUp'), m('noseX'), m('noseTall')];
  const [mouthWide, lips, mouthY, corner, mouthZ, mouthX, lipTop] = [m('mouthWide'), m('lips'), m('mouthY'), m('corner'), m('mouthZ'), m('mouthX'), m('lipTop')];
  const longer = 1 + 0.17 * m('eyeWide');
  const size = (eyeSize > 0 ? 0.21 : 0.17) * eyeSize;
  const slant = 0.15 * eyeTilt;
  // Large eyes make room for the nose between them.
  const aside = (eyeX < 0 ? 0.0036 : 0.0048) * eyeX + 0.007 * Math.max(0, size) + 0.012 * Math.max(0, longer - 1);
  const [sin, cos] = [Math.sin(slant), Math.cos(slant)];
  const any = (...v: number[]) => v.some(Boolean);
  /** Adds up in `d`, for the half of the face where x is not negative. */
  type Stage = (x: number, y: number, z: number, d: number[], side: number) => void;
  const outlines: Stage[] = [];
  const stages: Stage[] = [];
  if (any(wide, cheek, cheekY, jaw, jawY)) outlines.push((x, y, z, d) => {
    if (y > 0.055 || y < -0.17) return;
    if (wide) d[0] += x * 0.085 * wide * step(-0.115, -0.045, y) * step(0.050, -0.005, y) * step(-0.115, -0.035, z);
    if (cheek || cheekY) {
      // Where the fullness sits can be changed even if there is no more of it than before.
      const at = bell(Math.hypot(x - 0.050, y + 0.047 - 0.016 * cheekY, z + 0.002) / 0.028);
      const w = 0.0062 * cheek * at + 0.0088 * (at - bell(Math.hypot(x - 0.050, y + 0.047, z + 0.002) / 0.028));
      d[0] += 0.8 * w * step(0, 0.02, x);
      d[2] += 0.55 * w;
    }
    if (jaw || jawY) {
      const at = bell(Math.hypot(x - 0.060, y + 0.066 - 0.016 * jawY, z + 0.036) / 0.034);
      const side = step(0, 0.02, x);
      d[0] += ((jaw < 0 ? 0.0062 : 0.0085) * jaw * at + 0.0090 * (at - bell(Math.hypot(x - 0.060, y + 0.066, z + 0.036) / 0.034))) * side;
      d[1] += (0.0030 * jawY - 0.0030 * jaw) * at * side;
    }
  });
  if (any(chin, point)) outlines.push((x, y, z, d) => {
    const w = step(-0.066, -0.095, y) * step(-0.16, -0.125, y) * step(0.075, 0.045, x);
    d[1] -= 0.0080 * chin * w * step(-0.050, 0.004, z);
    // A broad chin runs into the jaw; a fine one begins below it.
    d[0] -= point > 0 ? x * 0.27 * point * w * step(-0.065, -0.005, z) : x * 0.17 * point * step(-0.040, -0.092, y) * step(-0.16, -0.120, y) * step(0.085, 0.030, x) * step(-0.055, 0.010, z);
  });
  if (any(noseZ, bridge, noseWide)) stages.push((x, y, z, d) => {
    if (x > 0.045 || y < -0.066 || y > 0.03 || z < -0.01) return;
    if (noseZ) d[2] += 0.0060 * noseZ * step(0.004, -0.034, y) * step(-0.057, -0.043, y) * bell(x / 0.0125) * step(0.002, 0.020, z);
    if (bridge) d[2] += 0.0048 * bridge * bell(x / 0.0085) * step(-0.036, -0.012, y) * step(0.024, 0.004, y);
    if (noseWide) d[0] += x * 0.25 * noseWide * bell((y + 0.041) / 0.0105) * step(0.040, 0.018, x) * step(-0.002, 0.012, z);
  });
  if (noseTall) stages.push((x, y, z, d) => {
    const from = y + 0.0385;
    d[1] += 0.40 * noseTall * from * bell(from / 0.0115) * bell(x / 0.026) * step(-0.002, 0.014, z);
  });
  if (noseLong) stages.push((x, y, z, d) => {
    if (y < -0.060 || y > 0.002) return;
    d[1] -= 0.0052 * noseLong * step(0.002, -0.034, y) * step(-0.060, -0.045, y) * bell(x / 0.024) * step(-0.002, 0.014, z);
  });
  if (noseUp) stages.push((x, y, z, d) => {
    const w = noseUp * bell(Math.hypot(x, y + 0.039, z - 0.037) / 0.0135);
    d[1] += 0.0044 * w;
    d[2] += 0.0008 * w;
  });
  const near = (x: number, z: number) => step(0.048, 0.024, x) * step(-0.020, 0.004, z);
  if (any(lips, lipTop)) stages.push((x, y, z, d) => {
    const from = y + 0.0665;
    // What one lip gains the other loses.
    const w = Math.min(1.35, Math.max(-1.35, lips + 0.9 * lipTop * (from > 0 ? 1 : -1))) * near(x, z) * bell(from / 0.0115) * step(0.030, 0.018, x);
    d[1] += 0.48 * from * w;
    d[2] += 0.0016 * w * step(0, 0.004, Math.abs(from));
  });
  if (corner) stages.push((x, y, z, d) => {
    d[1] += (corner < 0 ? 0.0038 : 0.0050) * corner * bell(Math.hypot(x - 0.0225, y + 0.068) / 0.0115) * near(x, z);
  });
  if (any(mouthWide, mouthY, mouthZ)) stages.push((x, y, z, d) => {
    const w = step(-0.046, -0.058, y) * step(-0.094, -0.078, y) * near(x, z);
    if (!w) return;
    d[0] += x * 0.25 * mouthWide * w;
    d[1] += 0.0050 * mouthY * w;
    d[2] += 0.0040 * mouthZ * w * bell(x / 0.026);
  });
  if (browThick) stages.push((x, y, z, d) => {
    const from = y - 0.0185 + 0.007 * step(0.038, 0.057, x);
    if (Math.abs(from) < 0.022) d[1] += 0.55 * browThick * from * bell(from / 0.0075) * step(0.002, 0.014, x) * step(0.075, 0.060, x) * step(-0.045, -0.015, z);
  });
  const brow = (x: number, y: number, z: number) => (y < -0.002 || y > 0.048 ? 0 : step(0.002, 0.014, x) * step(0.075, 0.060, x) * step(-0.002, 0.013, y) * step(0.048, 0.026, y) * step(-0.045, -0.015, z));
  if (any(browY, browX)) stages.push((x, y, z, d) => {
    const w = brow(x, y, z);
    d[0] += (browX < 0 ? 0.0050 : 0.0036) * browX * w;
    // There is less room towards the eye than towards the forehead.
    d[1] += (browY < 0 ? 0.0036 : 0.0056) * browY * w;
  });
  if (any(browLong, browArch)) stages.push((x, y, z, d) => {
    const w = brow(x, y, z);
    d[0] += (browLong < 0 ? 0.17 : 0.12) * browLong * (x - 0.032) * w;
    d[1] += 0.0050 * browArch * (bell((x - 0.044) / 0.0145) - 0.35) * w;
  });
  if (browTilt) stages.push((x, y, z, d) => {
    d[1] += 0.12 * browTilt * (x - 0.034) * brow(x, y, z);
  });
  // The height of the face as a whole comes after its parts, and carries them along; what is moved aside comes last of all.
  const late: Stage[] = [];
  if (long) late.push((x, y, _z, d) => {
    if (y < 0 && y > -0.17) d[1] -= 0.0095 * long * step(0.002, -0.088, y) * step(-0.168, -0.108, y) * step(0.115, 0.075, x);
  });
  if (noseX) late.push((x, y, z, d, side) => {
    d[0] += side * 0.0052 * noseX * step(0.004, -0.032, y) * step(-0.064, -0.046, y) * bell(x / 0.024) * step(-0.006, 0.014, z);
  });
  if (mouthX) late.push((x, y, z, d, side) => {
    d[0] += side * 0.0064 * mouthX * step(-0.046, -0.060, y) * step(-0.100, -0.078, y) * step(0.056, 0.024, x) * step(-0.024, 0.004, z);
  });

  const d = [0, 0, 0];
  /** One after the other: none of them alone can fold the skin, and so all of them cannot. */
  const all = (x: number, y: number, z: number, out: number[], only: boolean) => {
    const side = x < 0 ? -1 : 1;
    let a = x * side;
    for (const list of only ? [outlines, long ? late.slice(0, 1) : []] : [outlines, stages, late]) for (const stage of list) {
      d[0] = d[1] = d[2] = 0;
      stage(a, y, z, d, side);
      if (!d[0] && !d[1] && !d[2]) continue;
      // Eyeball and lids fit each other: whatever else is moved flows round them.
      const free = only ? 1 : step(0.0185, 0.0265, Math.hypot(a - EYE[0], y - EYE[1], z - EYE[2]));
      a += d[0] * free;
      y += d[1] * free;
      z += d[2] * free;
    }
    if (!only && any(size, slant, eyeX, eyeY, longer - 1)) {
      const [ex, ey, ez] = [a - EYE[0], y - EYE[1], z - EYE[2]];
      const far = Math.hypot(ex, ey, ez);
      if (far < SOFT) {
        // The rest of the way is long, or a ring would be seen round the eye.
        // Towards the nose there is no room for that.
        const soft = SOFT - 0.025 * step(0.05, 0.85, -ex / (far || 1));
        const t = Math.min(1, Math.max(0, (soft - far) / (soft - WHOLE)));
        const w = t * t * t * (t * (t * 6 - 15) + 10) * step(0, 0.010, a);
        const s = 1 + size;
        const el = ex * longer;
        a += w * (aside + s * (el * cos - ey * sin) - ex);
        y += w * ((eyeY < 0 ? 0.0052 : 0.0048) * eyeY + s * (el * sin + ey * cos) - ey);
        z += w * size * ez;
      }
    }
    out[0] = side * a;
    out[1] = y;
    out[2] = z;
  };
  return {
    push: (x, y, z, out) => all(x, y, z, out, false),
    outline: outlines.length || long ? (x, y, z, out) => all(x, y, z, out, true) : null,
    eye: { size: 1 + size, slant, wide: longer, open: (eyeOpen < 0 ? 0.24 : 0.20) * eyeOpen },
  };
}

/** Every place of a list, pushed. */
export function pushed(at: ArrayLike<number>, push: Push | null | undefined, out = new Float32Array(at.length)) {
  if (!push) {
    out.set(at);
    return out;
  }
  const p = [0, 0, 0];
  for (let i = 0; i < at.length; i += 3) {
    push(at[i], at[i + 1], at[i + 2], p);
    out[i] = p[0];
    out[i + 1] = p[1];
    out[i + 2] = p[2];
  }
  return out;
}
/** Ways that start at the places of a list, as they lead between the pushed ones. */
export function ways(at: ArrayLike<number>, way: ArrayLike<number>, push: Push | null | undefined, out = new Float32Array(way.length)) {
  if (!push) {
    out.set(way);
    return out;
  }
  const [p, q] = [[0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < way.length; i += 3) {
    if (!way[i] && !way[i + 1] && !way[i + 2]) {
      out[i] = out[i + 1] = out[i + 2] = 0;
      continue;
    }
    push(at[i], at[i + 1], at[i + 2], p);
    push(at[i] + way[i], at[i + 1] + way[i + 1], at[i + 2] + way[i + 2], q);
    for (let c = 0; c < 3; c++) out[i + c] = q[c] - p[c];
  }
  return out;
}
/** Normals of the pushed surface, not yet of length 1 but close to it. */
export function normals(at: ArrayLike<number>, normal: ArrayLike<number>, unit: number, push: Push | null | undefined, out = new Float32Array(at.length)) {
  const E = 0.0004;
  const [p, a, b, c] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < at.length; i += 3) {
    const n = [normal[i] * unit, normal[i + 1] * unit, normal[i + 2] * unit];
    if (push) {
      const [x, y, z] = [at[i], at[i + 1], at[i + 2]];
      push(x, y, z, p);
      push(x + E, y, z, a);
      push(x, y + E, z, b);
      push(x, y, z + E, c);
      for (let k = 0; k < 3; k++) {
        a[k] = (a[k] - p[k]) / E;
        b[k] = (b[k] - p[k]) / E;
        c[k] = (c[k] - p[k]) / E;
      }
      // Surfaces turn with the cofactors of the push.
      const cross = (u: number[], v: number[], k: number) => u[(k + 1) % 3] * v[(k + 2) % 3] - u[(k + 2) % 3] * v[(k + 1) % 3];
      const to = [0, 1, 2].map((k) => n[0] * cross(b, c, k) + n[1] * cross(c, a, k) + n[2] * cross(a, b, k));
      const l = Math.hypot(...to) || 1;
      for (let k = 0; k < 3; k++) n[k] = to[k] / l;
    }
    out[i] = n[0];
    out[i + 1] = n[1];
    out[i + 2] = n[2];
  }
  return out;
}
