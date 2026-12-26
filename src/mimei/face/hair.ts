import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
} from 'three';
import { SAFE } from '../core/safe';
import { around, MIRROR, type Shade } from './light';

/** The strongest directions of light, for hair, whose gloss needs directions. xyz direction, w spread in radians. */
export const beams = {
  uBeam: { value: Array.from({ length: 6 }, () => new Vector4(0, 1, 0, 0.3)) },
  uBeamE: { value: Array.from({ length: 6 }, () => new Color(0, 0, 0)) },
};
/** Gather many soft lobes into six beams. */
export function gather(lobes: number[][], tint: number[] | ((d: number[]) => number[]) = [1, 1, 1]) {
  const c = [
    [0.7, 0.5, 0.5],
    [-0.2, 0.9, 0.4],
    [-0.8, 0.4, 0.4],
    [0.4, 0.5, -0.8],
    [-0.6, 0.6, -0.6],
    [0.1, -0.5, 0.8],
  ].map((v) => new Vector3(v[0], v[1], v[2]).normalize());
  const w = c.map(() => 0),
    s = c.map(() => 0);
  for (let it = 0; it < 12; it++) {
    const m = c.map(() => new Vector3());
    w.fill(0);
    for (const l of lobes) {
      const v = new Vector3(l[0], l[1], l[2]);
      let b = 0;
      for (let k = 1; k < 6; k++) if (v.dot(c[k]) > v.dot(c[b])) b = k;
      m[b].addScaledVector(v, l[3]);
      w[b] += l[3];
    }
    c.forEach((v, k) => {
      if (w[k] > 0) {
        s[k] = m[k].length() / w[k];
        v.copy(m[k]).normalize();
      }
    });
  }
  c.forEach((v, k) => {
    beams.uBeam.value[k].set(v.x, v.y, v.z, Math.sqrt(Math.max(0, 2 * (1 - s[k]))) * 0.6 + 0.12);
    const e = (w[k] * 2 * Math.PI) / 22,
      t = typeof tint === 'function' ? tint([v.x, v.y, v.z]) : tint;
    /* irradiance of a lobe */ beams.uBeamE.value[k].setRGB(e * t[0], e * t[1], e * t[2]);
  });
}
export interface HairData {
  count: number;
  points: number;
  info: Uint8Array;
  at: Float32Array;
  lit: Uint8Array;
}
export const HAIR_VERTEX = /* glsl */ `
  in vec4 aLock; uniform highp sampler2D uHair; uniform vec2 uHairSize; uniform float uPoints; uniform float uWide; uniform vec2 uPixel;
  uniform float uWind; uniform float uSway; uniform float uKin; uniform vec3 uHead; uniform sampler2D uHairLit;
  /* how much light arrives at a point of a hair (x) and from which side (yzw) */
  vec4 hairLit(int i, float t) {
    float x = t * (uPoints - 1.0); int k = int(clamp(floor(x), 0.0, uPoints - 2.0)), n = i * int(uPoints) + k, w = max(int(uHairSize.x), 1);
    return mix(texelFetch(uHairLit, ivec2(n % w, n / w), 0), texelFetch(uHairLit, ivec2((n + 1) % w, (n + 1) / w), 0), x - float(k));
  }
  vec4 hairAt(int i, int k) {
    int n = i * int(uPoints) + clamp(k, 0, max(int(uPoints) - 1, 0)); int w = max(int(uHairSize.x), 1); return texelFetch(uHair, ivec2(n % w, n / w), 0);
  }
  /* a smooth line through the points */
  void strand(int i, float t, out vec3 p, out vec3 d) {
    float x = t * (uPoints - 1.0); int k = int(clamp(floor(x), 0.0, uPoints - 2.0)); float f = x - float(k);
    vec3 a = hairAt(i, k - 1).xyz, b = hairAt(i, k).xyz, c = hairAt(i, k + 1).xyz, e = hairAt(i, k + 2).xyz; if (k == 0) a = 2.0 * b - c;
    if (k == int(uPoints) - 2) e = 2.0 * c - b; vec3 m1 = (c - a) * 0.5, m2 = (e - b) * 0.5; float f2 = f * f, f3 = f2 * f;
    p = (2.0 * f3 - 3.0 * f2 + 1.0) * b + (f3 - 2.0 * f2 + f) * m1 + (3.0 * f2 - 2.0 * f3) * c + (f3 - f2) * m2;
    d = (6.0 * f2 - 6.0 * f) * b + (3.0 * f2 - 4.0 * f + 1.0) * m1 + (6.0 * f - 6.0 * f2) * c + (3.0 * f2 - 2.0 * f) * m2;
    /* loose ends stir a little, neighbours together */
    float own = fract(float(i) * 0.6180340) * 6.2832, k0 = p.x * 21.0 + p.z * 16.0 + own * 0.22;
    p += uSway * t * t * vec3(sin(uWind * 1.07 + k0 + p.y * 13.0) + 0.45 * sin(uWind * 2.63 + k0 * 1.7 + own), 0.22 * sin(uWind * 0.91 + own),
      sin(uWind * 0.83 + k0 * 1.3 + p.y * 9.0) + 0.40 * sin(uWind * 2.17 + own));
  }
`;
/** Dry hair does not lie in parallel. Every hair wanders a little on its own, more so where it falls freely, so that neighbours cross and the outline stays soft. */
const WANDER = /* glsl */ `
  uniform float uLoose; in vec4 aStreak; uniform float uStreak;
  /* single hairs that stand off are drawn a little thicker than the down along the hairline */
  float uLone(float kind, float own) {
  #ifdef FINE
    if (abs(kind - 0.53) < 0.004 || abs(kind - 0.502) < 0.004) return 0.4 + 2.6 * own;
    /* read off the pictures, with their own thickness: around the outline, and above the forehead */
    return abs(kind - 0.41) < 0.004 || abs(kind - 0.49) < 0.004 ? 1.45 : 1.0;
  #else
    return 1.0;
  #endif
  }
  void wander(int i, float t, float seed, inout vec3 p, inout vec3 d) {
    float x = t * (uPoints - 1.0); int k = int(clamp(floor(x), 0.0, uPoints - 2.0));
    float a = hairAt(i, k).w, b = hairAt(i, k + 1).w, f = x - float(k), s = mix(floor(a), floor(b), f) * 1e-4, calm = mix(fract(a), fract(b), f) / 0.98;
    float r1 = fract(seed * 17.31 + 0.13), r2 = fract(seed * 41.77 + 0.71), r3 = fract(seed * 73.19 + 0.37), r4 = fract(seed * 129.7 + 0.59), fall =
      1.0 - smoothstep(0.215, 0.285, p.y);
    float amp = (0.00025 + 0.0019 * r1 * r1 * r1) * (1.0 + 0.7 * fall) * smoothstep(0.012, 0.09, s) * calm * uLoose, w1 = 6.2832 / mix(0.075, 0.150,
      r2), w2 = 6.2832 / mix(0.042, 0.070, r3), h1 = s * w1 + r3 * 6.2832, h2 = s * w2 + r4 * 6.2832, turn = r4 * 6.2832 + s * 9.0 * (r2 - 0.5);
    vec3 T = unit(d), up = unit(p - uHead + 1e-5), sd = unit(cross(T, up) + 1e-6), way = sd * cos(turn) + up * sin(turn) * mix(0.30, 1.0, fall);
    p += way * amp * (sin(h1) + 0.30 * sin(h2)); d = T + way * amp * (w1 * cos(h1) + 0.30 * w2 * cos(h2));
  }
`;
/** Hairs lie in locks, and a lock is bright or dark as a whole. For every hair how bright its lock is on the head (first two) and where it falls (last two), fine and coarse. */
function streaks(d: HairData) {
  const h = (x: number, y: number, z: number) => {
    let a = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177);
    a = Math.imul(a ^ (a >>> 13), 1103515245);
    return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
  };
  const n = (x: number, y: number, z: number) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z),
      s = (v: number) => v * v * (3 - 2 * v),
      a = s(x - i),
      b = s(y - j),
      c = s(z - k);
    let r = 0;
    for (let q = 0; q < 8; q++) {
      const u = q & 1,
        v = (q >> 1) & 1,
        w = q >> 2;
      r += h(i + u, j + v, k + w) * (u ? a : 1 - a) * (v ? b : 1 - b) * (w ? c : 1 - c);
    }
    return r;
  };
  const out = new Uint8Array(d.count * 4),
    at = (i: number, k: number) => {
      const q = (i * d.points + k) * 3;
      return [d.at[q], d.at[q + 1], d.at[q + 2]];
    };
  for (let i = 0; i < d.count; i++) {
    let along = 0,
      up = d.points - 1,
      low = d.points - 1;
    for (let k = 1; k < d.points; k++) {
      const a = at(i, k - 1),
        b = at(i, k);
      along += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (up === d.points - 1 && along > 0.05) up = k;
      if (low === d.points - 1 && b[1] < 0.17) low = k;
    }
    [up, low].forEach((k, j) => {
      const [x, y, z] = at(i, k);
      out[i * 4 + j * 2] = 255 * n(x * 420 + 50, y * 420 + 50, z * 420 + 50);
      out[i * 4 + j * 2 + 1] = 255 * n(x * 150 + 90, y * 150 + 90, z * 150 + 90);
    });
  }
  return out;
}
/** How much of the hair is drawn: relatives of every hair, pieces per hair, share of all hairs, and thickness in metres. The hairs lie in random order, so a part of them is an even part. */
export interface Detail {
  kin: number;
  segments: number;
  share: number;
  wide: number;
  fineSegments: number;
  fineShare: number;
  fineWide: number;
}
export const FULL: Detail = { kin: 3, segments: 44, share: 1, wide: 0.0001, fineSegments: 54, fineShare: 1, fineWide: 0.00007 };
const strip = (S: number) => {
  const v = new Float32Array((S + 1) * 2 * 3),
    idx: number[] = [];
  for (let j = 0; j <= S; j++) {
    v.set([-1, j / S, 0, 1, j / S, 0], j * 6);
    if (j < S) {
      const q = j * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  }
  return { v, idx };
};
export function createHair(d: HairData, o: { fine?: boolean; detail?: Detail; shade: Shade }) {
  const W = 2048,
    n = d.count * d.points,
    H = Math.ceil(n / W),
    data = new Float32Array(W * H * 4);
  let along = 0;
  for (let i = 0; i < n; i++) {
    /* beside the place: how far along the hair, in tenths of a millimetre, and behind the comma how free it is to wander (not beside the ears, and not what was read off the pictures) */
    const x = d.at[i * 3],
      y = d.at[i * 3 + 1],
      z = d.at[i * 3 + 2];
    along = i % d.points ? along + Math.hypot(x - d.at[i * 3 - 3], y - d.at[i * 3 - 2], z - d.at[i * 3 - 1]) : 0;
    const kind = d.info[Math.floor(i / d.points) * 4 + 2],
      read = o.fine && (Math.abs(kind - 135) < 2 || kind === 128),
      e = read ? 0 : Math.min(1, Math.max(0, (Math.hypot(Math.abs(x) - 0.078, y - 0.287, z - 0.004) - 0.026) / 0.03));
    data[i * 4] = x;
    data[i * 4 + 1] = y;
    data[i * 4 + 2] = z;
    data[i * 4 + 3] = Math.floor(along * 1e4) + e * e * (3 - 2 * e) * 0.98;
  }
  const tex = new DataTexture(data, W, H, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.needsUpdate = true;
  const l4 = new Uint8Array(W * H * 4);
  l4.set(d.lit);
  const lit = new DataTexture(l4, W, H, RGBAFormat);
  lit.minFilter = lit.magFilter = NearestFilter;
  lit.needsUpdate = true;
  const locks = streaks(d);
  const body = (q: Detail) => {
    const { v, idx } = strip(o.fine ? q.fineSegments : q.segments),
      K = o.fine ? 1 : q.kin,
      g = new InstancedBufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new BufferAttribute(v, 3));
    g.setAttribute('aLock', new InstancedBufferAttribute(d.info, 4, true, K));
    g.setAttribute('aStreak', new InstancedBufferAttribute(locks, 4, true, K));
    g.instanceCount = Math.floor(d.count * (o.fine ? q.fineShare : q.share)) * K;
    return g;
  };
  let now = o.detail ?? FULL,
    g = body(now);
  const K = o.fine ? 1 : now.kin;
  const shade = o.shade;
  const uniforms = {
    ...around,
    ...beams,
    ...shade.uniforms,
    uHair: { value: tex },
    uHairLit: { value: lit },
    uHairSize: { value: new Vector2(W, H) },
    uPoints: { value: d.points },
    uWide: { value: o.fine ? now.fineWide : now.wide },
    uPixel: { value: new Vector2(1, 1) },
    uKin: { value: K },
    uLoose: { value: 1 },
    uStreak: { value: 1.9 },
    uGain: { value: 1 },
    uWind: { value: 0 },
    uSway: { value: 0 },
    uDark: { value: new Color(0.0037, 0.0022, 0.0013) },
    uGlossH: { value: 0.47 },
    uHead: { value: new Vector3(0, 0.312, 0.018) },
    uRound: { value: 0.8 },
    uGroove: { value: 0.08 },
    uCool: { value: new Color(0.985, 0.975, 1.02) },
    uDown: { value: new Color(0.105, 0.04, 0.018) },
    uGrain: { value: new Vector2() },
  };
  const mesh = new Mesh(
    g,
    new ShaderMaterial({
      glslVersion: GLSL3,
      side: 2,
      alphaToCoverage: !o.fine,
      transparent: !!o.fine,
      depthWrite: !o.fine,
      defines: o.fine ? { FINE: 1 } : {},
      uniforms,
      vertexShader: /* glsl */ `${SAFE}
        ${HAIR_VERTEX}${WANDER}
        out vec3 vWorld; out vec3 vT; out vec3 vP; out vec4 vLock; out vec2 vU; out float vCover; out vec4 vLit; out float vKin;
        flat out vec2 vStreak;
        void main() {
          vec3 p, d; int id = gl_InstanceID / max(int(uKin), 1), kin = gl_InstanceID - id * max(int(uKin), 1); strand(id, position.y, p, d);
          wander(id, position.y, fract(aLock.x * 3.77 + float(id) * 0.6180340 + float(kin) * 0.381966), p, d); vec4 lock = aLock; vKin = float(kin);
          vec4 lt = hairLit(id, position.y); vLit = vec4(lt.x * lt.x, mat3(modelMatrix) * ((lt.yzw * 2.0 - 1.0) * 1.5)); if (kin > 0) {
            /* near relatives of a hair: beside it, a little above or below, crossing over */
            float k = float(kin), a = fract(aLock.x * 7.13 + k * 0.381966) * 6.2832, r = (0.45 + 0.75 * fract(aLock.x * 13.7 + k * 0.618)) * 0.00085;
            vec3 up = unit(p - uHead + 1e-5), sd = unit(cross(d, up) + 1e-6);
            a += position.y * (fract(aLock.x * 31.0 + k * 0.71) - 0.5) * 5.0; float open = mix(0.75, 1.5, position.y);
            p += (sd * cos(a) + up * sin(a) * 0.55) * r * open * smoothstep(-0.10, 0.19, position.y);
          }
          vStreak = exp((vec2(dot(aStreak.xy, vec2(1.0)), dot(aStreak.zw, vec2(1.0))) - 1.03) * uStreak); vP = p; vec4 w = modelMatrix * vec4(p, 1.0);
          vec3 T = unit(mat3(modelMatrix) * d), V = unit(cameraPosition - w.xyz), side = unit(cross(T, V) + 1e-6);
          float u = position.y;
          float wide = uWide * (0.75 + 0.5 * fract(lock.x * 5.3 + float(kin) * 0.377)) * uLone(lock.z, lock.y) * mix(1.0, 0.35, smoothstep(0.84, 1.0,
            u)) * mix(0.6, 1.0, smoothstep(0.0, 0.08, u));
          float px = 2.0 * -(viewMatrix * w).z / max(projectionMatrix[1][1] * uPixel.y, 1.0), real = max(max(wide, px * 0.95), 1e-7);
          /* hairs inside the mass close it completely; only the outermost ones stay finer than a pixel */
        #ifdef FINE
          vCover = wide / real;
        #else
          vCover = mix(min(1.0, 0.75 * wide / real), 1.0, smoothstep(0.0, 0.17, u)); /* thin where it leaves the skin */
        #endif
          w.xyz += side * position.x * real * 0.5; vWorld = w.xyz; vT = T; vLock = lock; vU = vec2(position.x, u);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `${SAFE}
        precision highp float; precision highp sampler2D; uniform mat4 modelMatrix; ${MIRROR} ${shade.glsl}
        uniform vec4 uBeam[6]; uniform vec3 uBeamE[6]; uniform vec3 uDark; uniform float uGlossH; uniform vec3 uHead; uniform float uRound;
        uniform float uGroove; uniform vec3 uCool; uniform vec3 uDown; uniform vec2 uGrain; in vec3 vWorld; in vec3 vT; in vec3 vP; in vec4 vLock;
        in vec2 vU; in float vCover; in vec4 vLit; in float vKin; flat in vec2 vStreak; uniform float uGain; out vec4 o;
        #define sat(x) clamp(x, 0.0, 1.0)
        float h1(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
        float lobe(float x, float b) { return exp(-0.5 * x * x / (b * b)) / (b * 2.5066); }
        /* one direction of light on a hair: white gloss of its surface, coloured gloss from its back wall, and the rest */
        vec3 hairLight(vec3 T, vec3 V, vec3 L, float spread, vec3 base, float shift) {
          float sl = clamp(dot(T, L), -1.0, 1.0), sv = clamp(dot(T, V), -1.0, 1.0), th = (asin(sl) + asin(sv)) * 0.5, cl = sqrt(max(0.0, 1.0 - sl * sl));
          vec3 lp = L - T * sl, vp = V - T * sv; float cp = dot(lp, vp) / (length(lp) * length(vp) + 1e-4), hc = sqrt(sat(0.5 + 0.5 * cp));
          float b = 0.24 * spread; vec3 c2 = pow(max(base, 0.0) * 7.0, vec3(0.7));
          float R = lobe(th + 0.06 + shift, sqrt(0.080 * 0.080 + b * b)) * 0.25 * hc * 0.046, TR = lobe(th - 0.10 + shift * 1.5, sqrt(0.15 * 0.15 +
            b * b)) * 0.055 * (0.25 + 0.75 * hc);
          return cl * (uCool * R + c2 * TR * 0.35) * uGlossH + base * cl * 0.32 * (0.4 + 0.6 * hc);
        }
        void main() {
          vec3 T = unit(vT), V = unit(cameraPosition - vWorld); float s = vLock.x, s2 = fract(s + vKin * 0.377), lam = vLock.y, u = vU.y;
          float r1 = h1(s2 * 911.0 + 3.0), r2 = h1(s * 377.0 + 0.7), r3 = h1(s * 613.0 + 5.0); vec3 base = uDark * (0.55 + 0.9 * r1);
          /* hairs that lie together shine together */
          float shine = (0.30 + 1.6 * r2 * r2) * (0.65 + 0.7 * h1(s2 * 129.0 + 1.0)); base = mix(base, base * vec3(1.35, 1.08, 0.92), r3 * 0.6);
          float shift = (h1(s * 173.0) - 0.5) * 0.20 + sin(vP.x * 95.0 + vP.y * 60.0 + vP.z * 71.0) * 0.035;
          /* the surface the hair lies in: away from the head, further down away from the neck */
          vec3 c0 = vec3(0.0, max(uHead.y, vP.y - 0.02) * step(0.27, vP.y) + vP.y * step(vP.y, 0.27), mix(-0.004, uHead.z, smoothstep(0.24, 0.31, vP.y)));
          vec3 Nh = unit(mat3(modelMatrix) * (vP - c0) + 1e-5); /* across a lock the surface is round */
          Nh = unit(Nh + cross(Nh, T) * (vLock.w * 2.0 - 1.0) * uRound); vec3 N = unit(V - T * dot(T, V) + 1e-4); vec3 c = vec3(0.0);
          for (int i = 0; i < 6; i++) {
            if (uBeamE[i].g < 1e-4) continue; vec3 L = uBeam[i].xyz;
            c += uBeamE[i] * hairLight(T, V, L, uBeam[i].w, base, shift) * clamp(vLit.x + dot(vLit.yzw, L), 0.0, 1.0) * shine;
          }
          c += evenly(unit(Nh + N * 0.5)) * base * 0.55 * min(1.0, vLit.x * 2.0);
          c += sunFast(vWorld, Nh) * 3.14159265 * hairLight(T, V, uSunDir, 0.03, base, shift) * clamp(vLit.x + dot(vLit.yzw, uSunDir), 0.0, 1.0) * shine;
        #ifdef FINE
          c *= 0.62;
          /* a single hair shines less than a lock */
          /* the down before the ears lets light through: brown, without gloss */
          float line = step(abs(vLock.z - 0.502), 0.004), down = max(step(abs(vLock.z - 0.36), 0.004), line);
          vec3 brown = uDown * (0.7 + 0.6 * r1) * mix(vLock.y, vLock.w, line) * min(1.0, vLit.x * 2.0);
          c = mix(c, (evenly(unit(Nh + N * 0.5)) + sunFast(vWorld, Nh) * clamp(dot(Nh, uSunDir), 0.0, 1.0)) * brown + c * 0.32, down);
        #endif
          c *= mix(vStreak.y, vStreak.x, smoothstep(0.215, 0.290, vP.y)) * uGain; c *= veilAt(vWorld);
          float a = vCover * (1.0 - smoothstep(0.90, 1.0, u) * 0.8);
        #ifdef FINE
          a *= 0.85 * (1.0 - smoothstep(0.55, 1.0, u) * 0.6) * smoothstep(0.0, 0.06, u);
        #else
          vec2 g = gl_FragCoord.xy + uGrain; float n = fract(52.9829189 * fract(dot(g + s * 211.0, vec2(0.06711056, 0.00583715))));
          a = a > 0.985 ? 1.0 : clamp(a + (n - 0.5) * 0.75, 0.0, 1.0); if (a < 0.12) discard;
        #endif
          o = vec4(finish(c, vWorld), a);
        }
      `,
    }),
  );
  mesh.frustumCulled = false;
  if (o.fine) mesh.renderOrder = 4;
  return {
    mesh,
    uniforms,
    count: d.count,
    detail(q: Detail) {
      if (q === now) return;
      now = q;
      g.dispose();
      g = body(q);
      mesh.geometry = g;
      uniforms.uKin.value = o.fine ? 1 : q.kin;
      uniforms.uWide.value = o.fine ? q.fineWide : q.wide;
    },
  };
}
