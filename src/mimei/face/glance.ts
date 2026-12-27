import { BufferAttribute, BufferGeometry, DoubleSide, GLSL3, Mesh, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, type IUniform } from 'three';
import { SAFE } from '../core/safe';
import type { Fringe } from '../wear/me';
import { pushed, type Mould } from './mould';
import { carry, light, still } from './worn';

/** Eyes and lashes of the face that is walked about in. Both eyes are made of the same measures. */
type Pose = 'open' | 'closed' | 'smile';
export interface Lids {
  balls: number[][];
  /** Knots of one lash. */
  strand: number;
  /** For her left and her right eye: upper and lower edge as angles from the middle of the ball, in 32 steps from -60 to 60 degrees. */
  lids: Record<Pose, number[][]>;
  /** Where the edges meet, for open, closed and smiling eyes. */
  ends: number[][][];
}
const STEPS = 32;
const DARK: [number, number, number] = [0.0110, 0.0075, 0.0062];

/** A little smaller than it was measured, so that no coarse triangle of a lid cuts into it. */
const BALL = 0.0143;

/** On the way down the corners go ahead of the middle, or a half shut eye would have a flat edge. `az`: angle from the middle of the ball, towards the temple. */
const ARCH = 0.55;
const bend = (t: number, az: number) => {
  const q = Math.min(1, Math.abs(az - 0.12) / 0.75);
  return t + ARCH * Math.max(0, t * (1 - t)) * (q * q * (3 - 2 * q) - 0.35);
};
/** Lids turn around the ball instead of cutting through it. `shut` reaches from the open to the closed eye. */
export const turning = /* glsl */ `
  uniform vec3 uBalls[2]; uniform vec2 uBlink; uniform vec3 uEye;
  /* An eye that is longer or aslant is still round for whatever turns in it. */
  vec3 rounded(vec3 a, float side) { float c = cos(uEye.y * side), s = sin(uEye.y * side); return vec3((a.x * c + a.y * s) / max(uEye.z, 0.1), a.y * c - a.x * s, a.z); }
  vec3 shaped(vec3 a, float side) { float c = cos(uEye.y * side), s = sin(uEye.y * side); a.x *= uEye.z; return vec3(a.x * c - a.y * s, a.y * c + a.x * s, a.z); }
  float bend(float t, float az) { return t + ${ARCH.toFixed(2)} * max(0.0, t * (1.0 - t)) * (smoothstep(0.0, 0.75, abs(az - 0.12)) - 0.35); }
  vec3 lidded(vec3 p, vec3 shut, float near, float far) {
    vec3 C = p.x > 0.0 ? uBalls[0] : uBalls[1], a = p - C; float side = p.x > 0.0 ? 1.0 : -1.0, t = p.x > 0.0 ? uBlink.x : uBlink.y;
    a = rounded(a, side); shut = rounded(shut, side);
    t = bend(t, atan(a.x * side, max(a.z, 1e-4)));
    vec3 q = a + shut * t; float ra = length(a), rb = length(a + shut);
    float hold = (1.0 - smoothstep(near, far, min(ra, rb) / max(uEye.x, 0.1))) * step(0.0, a.z);
    return C + shaped(q * mix(1.0, mix(ra, rb, t) / max(length(q), 1e-5), hold), side);
  }
`;

export class Glance {
  readonly own = {
    uBalls: { value: [new Vector3(), new Vector3()] },
    uLid: { value: Array.from({ length: STEPS * 2 }, () => new Vector2()) },
    /** Where the lids meet, for both eyes: at the temple, at the nose. */
    uEnds: { value: [new Vector2(), new Vector2()] },
    /** How much further each eye turns than both together: to the side, up. */
    uAim: { value: [new Vector2(), new Vector2()] },
    /** Colour of the lashes, and how thick they are. */
    uLash: { value: new Vector4(...DARK, 1) },
    /** Size of the eyes, as a multiple, how far their outer corners are turned up, and their length, again as a multiple. */
    uEye: { value: new Vector3(1, 0, 1) },
  };
  constructor(private d: Lids) {
    d.balls.forEach((b, k) => this.own.uBalls.value[k].fromArray(b));
    this.set(0, 0, 0);
  }

  /** The way from each eye to a place given in metres from the middle between them, while the head is turned: to the side, up. */
  ways(x: number, y: number, z: number, head: Vector2) {
    // The other way round than `turned` in worn.ts, about the same neck.
    const [ny, nz] = [y + 0.100, z + 0.055];
    const [c, s, d, e] = [Math.cos(head.x), Math.sin(head.x), Math.cos(head.y), Math.sin(head.y)];
    const [hx, back] = [x * c - nz * s, nz * c + x * s];
    const [hy, hz] = [ny * d - back * e - 0.100, back * d + ny * e - 0.055];
    return this.own.uBalls.value.map((b) => [Math.atan2(hx - b.x, hz - b.z), Math.atan2(hy - b.y, Math.hypot(hx - b.x, hz - b.z))]);
  }

  /** The edges of the lids as they are now: the ball lies in their shade. */
  set(left: number, right: number, smile: number) {
    const { lids, ends } = this.d;
    [left, right].forEach((shut, k) => {
      const s = smile * (1 - 0.65 * Math.max(0, shut));
      const now = (open: number, closed: number, smiling: number, t = shut) => open + (closed - open) * t + (smiling - open) * s;
      for (let i = 0; i < STEPS; i++) {
        const t = bend(shut, (((i / (STEPS - 1)) * 120 - 60) * Math.PI * (k ? -1 : 1)) / 180);
        const at = (c: number) => now(lids.open[k][i * 2 + c], lids.closed[k][i * 2 + c], lids.smile[k][i * 2 + c], t);
        this.own.uLid.value[k * STEPS + i].set(at(0), at(1));
      }
      const end = (c: number) => now(ends[k][0][c], ends[k][1][c], ends[k][2][c]);
      this.own.uEnds.value[k].set(k ? -end(0) : end(1), k ? end(1) : -end(0));
    });
  }

  eyes(u: Record<string, IUniform>) {
    const ball = new SphereGeometry(1, 28, 18, Math.PI, Math.PI, 0.5, Math.PI - 1);
    const p = ball.getAttribute('position');
    const at: number[] = [];
    const side: number[] = [];
    const index: number[] = [];
    for (const k of [0, 1]) {
      for (let i = 0; i < p.count; i++) {
        at.push(p.getX(i), p.getY(i), Math.abs(p.getZ(i)));
        side.push(k);
      }
      for (let i = 0; i < ball.index!.count; i++) index.push(ball.index!.getX(i) + k * p.count);
    }
    const g = new BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('aEye', new BufferAttribute(new Float32Array(side), 1));
    return new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        uniform vec3 uBalls[2]; uniform vec3 uEye;
        in float aEye;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec3 vL; out float vWhich; out vec3 vFace;
        void main() {
          int vEye = aEye > 0.5 ? 1 : 0; vWhich = aEye;
          float t = uEye.y * (vEye == 0 ? 1.0 : -1.0), c = cos(t), s = sin(t);
          vec3 q = position * ${BALL.toFixed(4)} * uEye.x;
          float more = (q.x * c + q.y * s) * (uEye.z - 1.0);
          vec3 p = place(uBalls[vEye] + q + more * vec3(c, s, 0.0));
          vIn = p; vL = position; vFace = mat3(modelMatrix) * turned(vec3(0.0, 0.10, 0.995));
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vN = mat3(modelMatrix) * turned(position);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        uniform vec3 uGaze; uniform vec2 uAim[2]; uniform vec2 uLid[${STEPS * 2}]; uniform vec2 uEnds[2]; uniform vec3 uEye; uniform vec4 uLens[2];
        in vec3 vL; in float vWhich; in vec3 vFace;
        void main() {
          int vEye = vWhich > 0.5 ? 1 : 0;
          vec3 N = unit(vN), V = unit(cameraPosition - vWorld), L = unit(vL);
          float side = vEye == 0 ? 1.0 : -1.0;
          vec3 gaze = unit(uGaze + vec3(uAim[vEye], 0.0));
          float slant = uEye.y * side, cs = cos(slant), sn = sin(slant);
          /* A longer eye has more white, not an oval iris. */
          vec3 off = L - gaze; off += (off.x * cs + off.y * sn) * (uEye.z - 1.0) * vec3(cs, sn, 0.0);
          float a = 2.0 * asin(clamp(0.5 * length(off), 0.0, 1.0)), soft = fwidth(a) + 0.012;

          /* Where between the lids this is, in millimetres: under the upper one, above the lower one, from the temple, from the nose. */
          vec3 M = vec3(L.x * cs + L.y * sn, L.y * cs - L.x * sn, L.z);   /* as it was before the eye was set aslant */
          float az = angle(M.x, M.z), el = asin(clamp(M.y, -1.0, 1.0));
          float x = clamp((degrees(az) + 60.0) / 120.0 * ${(STEPS - 1).toFixed(1)}, 0.0, ${(STEPS - 1.001).toFixed(3)}); int i = int(x) + vEye * ${STEPS};
          vec2 lid = mix(uLid[i], uLid[i + 1], fract(x));
          float under = (lid.x - el) * 14.6, above = (el - lid.y) * 14.6;
          float temple = (uEnds[vEye].x - side * az) * 14.6, nose = (uEnds[vEye].y + side * az) * 14.6;

          /* The white is not white: rosy towards the corners, and never of one tone. */
          float cloud = texture(uNoise, L.xy * 0.9 + side * 0.31).r;
          vec3 white = vec3(0.560, 0.520, 0.498) * (0.92 + 0.16 * cloud);
          white = mix(white, vec3(0.42, 0.235, 0.205), 0.75 * (1.0 - smoothstep(0.0, 3.0, temple)));
          white = mix(white, vec3(0.45, 0.235, 0.200), 0.85 * (1.0 - smoothstep(0.0, 3.6, nose)));
          white = mix(white, vec3(0.24, 0.175, 0.155), 0.55 * (1.0 - smoothstep(0.40, 0.52, a)));

          /* Fibres run from the pupil outwards; the rim is dark and has no hard edge. */
          vec3 right = unit(cross(vec3(0.0, 1.0, 0.0), gaze)), up = cross(gaze, right);
          float round_ = angle(dot(L, up), dot(L, right)) / 6.2831853, disc = 0.405 * uLens[1].w, rho = a / max(disc, 0.1);
          float fibre = mix(texture(uNoise, vec2(round_ * 3.0, rho * 0.05 + 0.2)).r, texture(uNoise, vec2(round_ * 7.0, rho * 0.09 + 0.6)).b, 0.45);
          vec3 iris = mix(vec3(0.0110, 0.0056, 0.0044), vec3(0.0400, 0.0185, 0.0112), sat(0.10 + 1.0 * fibre));
          iris *= 0.75 + 0.75 * (1.0 - smoothstep(-0.7, 0.1, dot(L - gaze, up) / 0.4));
          iris = mix(iris, vec3(0.0065, 0.0042, 0.0038), smoothstep(0.66, 1.0, rho));
          /* A lens is printed as rays: her own iris is seen between them near the pupil, and it is darkest at its rim. */
          float ray = sat(0.25 + 1.1 * fibre), print = uLens[0].w * smoothstep(0.36, 0.54, rho + 0.22 * (fibre - 0.5));
          vec3 tint = mix(uLens[0].rgb, uLens[1].rgb, smoothstep(0.50, 0.90, rho + 0.30 * (fibre - 0.5))) * (0.45 + 0.85 * ray);
          tint *= 0.80 + 0.55 * (1.0 - smoothstep(-0.7, 0.3, dot(L - gaze, up) / 0.4));
          iris = mix(iris, mix(tint, uLens[1].rgb * 0.16, smoothstep(0.80, 0.98, rho)), print);
          iris = mix(vec3(0.0020), iris, smoothstep(0.150 - soft, 0.165 + soft, a));
          float edge = 1.0 - smoothstep(disc - 0.022 - soft, disc + 0.022 + soft, a);

          /* The upper lid and its lashes throw a soft shade, the corners lie deep. */
          float shade = mix(0.26, 1.0, smoothstep(-0.2, mix(3.2, 4.2, edge), under)) * mix(0.72, 1.0, smoothstep(-0.1, 1.4, above));
          shade *= mix(0.45, 1.0, smoothstep(-0.2, 3.6, temple)) * mix(0.62, 1.0, smoothstep(-0.2, 2.6, nose));
          /* Brow, nose and hair keep most of the sun off: both eyes stay of one colour, on whichever side it stands. */
          float sun = sunlit() * smoothstep(0.2, 2.6, under) * smoothstep(-0.2, 2.0, temple) * 0.45;
          /* Wet and bright through and through, a white shows less than skin does from where its light comes. */
          vec3 E = unit(mix(N, unit(vFace), 0.72));
          vec3 c = mix(white, iris, edge) * (sky(E) * 0.80 * shade + SUN * sun * sat(dot(E, uSunDir) + 0.1) * 0.62 * shade);

          /* One small light in each eye, wherever they look: without it a face is asleep. */
          vec2 spot = vec2(dot(L, right), dot(L, up)) - vec2(-0.105, 0.120);
          float free = smoothstep(0.1, 1.2, under);
          vec3 lamp = sky(vec3(0.0, 0.8, 0.0));
          c += mix(lamp, vec3(luma(lamp)) * vec3(1.05, 1.0, 0.95), 0.75) * 1.7 * (1.0 - smoothstep(0.022, 0.070 + soft, length(spot * vec2(1.0, 0.80)))) * free * (1.0 - 0.25 * uOpen);
          c += (SUN * (0.10 + 0.5 * sun) * pow(sat(dot(N, unit(V + uSunDir + vec3(0.0, 0.42, 0.0)))), 420.0)) * uAmbient * free * edge;
          /* Wet: the sky lies on it, and a thin line of tears on the lower lid. */
          float bent = pow(1.0 - sat(dot(N, V)), 4.0);
          c += sky(reflect(-V, N)) * (0.018 + 0.16 * bent) * shade;
          c += sky(vec3(0.0, 0.6, 0.0)) * 0.20 * smoothstep(3.0, 7.0, under + above) * exp(-sq((above - 0.16) / 0.13)) * smoothstep(0.0, 2.0, nose) * smoothstep(0.0, 2.5, temple) * shade;
          show(c);
        }`,
    }));
  }

  /** The knots of all lashes, open and shut, as they are to be now. */
  private knots(f: Record<string, ArrayLike<number>>, kind: Fringe | null) {
    const open = Float32Array.from(f.lash);
    const shut = Float32Array.from(f.lash, (v, i) => v + f.lashshut[i]);
    if (!kind) return { open, shut };
    const { strand } = this.d;
    const count = f.lash.length / 3 / strand;
    const { long, under, middle = 0, temple = 0, curl = 0, tuft = 0 } = kind;
    const side = (i: number) => Math.sign(f.lash[i * strand * 3]);
    const upper = (i: number) => f.lashkind[i * strand * 2 + 1] > 127;
    const step = (a: number, b: number, v: number) => {
      const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    for (const at of [open, shut]) {
      for (let i = 0; i < count; i++) {
        const root = i * strand * 3;
        // From the nose, 0, to the temple, 1.
        const u = Math.min(1, Math.max(0, (Math.abs(f.lash[root]) - 0.0207) / 0.0215));
        const more = upper(i) ? long + middle * Math.exp(-(((u - 0.45) / 0.22) ** 2)) + temple * step(0.45, 0.95, u) : under;
        const reach = Math.hypot(...[0, 1, 2].map((c) => at[root + (strand - 1) * 3 + c] - at[root + c])) * more;
        for (let j = 1; j < strand; j++) {
          const [k, t] = [root + j * 3, j / (strand - 1)];
          for (let c = 0; c < 3; c++) at[k + c] = at[root + c] + (at[k + c] - at[root + c]) * more;
          if (upper(i)) at[k + 1] += reach * curl * t * t * (at === open ? 1 : 0.35);
          if (upper(i)) at[k] += side(i) * reach * temple * 0.35 * u * t;
        }
      }
      if (!tuft) continue;
      // Neighbours on one lid lean towards the longest among them.
      const lids = new Map<string, number[]>();
      for (let i = 0; i < count; i++) {
        const key = `${side(i)} ${upper(i)}`;
        lids.set(key, [...(lids.get(key) ?? []), i]);
      }
      for (const [key, all] of lids) {
        all.sort((a, b) => Math.abs(f.lash[a * strand * 3]) - Math.abs(f.lash[b * strand * 3]));
        const size = key.endsWith('true') ? 6 : 3;
        for (let from = 0; from < all.length; from += size) {
          const few = all.slice(from, from + size);
          const lead = few[few.length >> 1] * strand * 3;
          for (const i of few) for (let j = 1; j < strand; j++) for (let c = 0; c < 3; c++) {
            const k = (i * strand + j) * 3 + c;
            at[k] += (at[lead + j * 3 + c] - at[k]) * tuft * (j / (strand - 1)) ** 0.8;
          }
        }
      }
    }
    return { open, shut };
  }
  private form: Mould | null = null;
  /** The eyes are moved and turned as they are, lids and lashes with them. */
  mould(form: Mould | null) {
    this.form = form;
    this.own.uBalls.value.forEach((v, k) => v.fromArray(pushed(this.d.balls[k], form?.push)));
    this.own.uEye.value.set(form?.eye.size ?? 1, form?.eye.slant ?? 0, form?.eye.wide ?? 1);
    this.fill?.(this.kind);
  }
  private fill: ((kind: Fringe | null) => void) | null = null;
  private kind: Fringe | null = null;
  fringe(kind: Fringe | null) {
    if (kind === this.kind) return;
    this.kind = kind;
    this.own.uLash.value.set(...(kind?.tone ?? DARK), kind?.thick ?? 1);
    this.fill?.(kind);
  }

  /** Ribbons rooted on the edges of the lids. Far away they become fainter, not thinner than a pixel. */
  lashes(f: Record<string, ArrayLike<number>>, u: Record<string, IUniform>) {
    const { strand } = this.d;
    const n = f.lash.length / 3;
    const make = (k: number) => new Float32Array(n * 2 * k);
    const [at, shut, smile, way, wayShut, info] = [make(3), make(3), make(3), make(3), make(3), make(4)];
    const index: number[] = [];
    const fill = (kind: Fringe | null) => {
      const now = this.knots(f, kind);
      pushed(now.open, this.form?.push, now.open);
      pushed(now.shut, this.form?.push, now.shut);
      for (let i = 0; i < n; i++) {
        const j = i % strand;
        const [a, b] = [j ? i - 1 : i, j < strand - 1 ? i + 1 : i];
        for (const s of [0, 1]) for (let c = 0; c < 3; c++) {
          const v = (i * 2 + s) * 3 + c;
          const [p, q, r] = [a, b, i].map((m) => m * 3 + c);
          at[v] = now.open[r];
          shut[v] = now.shut[r] - now.open[r];
          way[v] = (now.open[q] - now.open[p]) * 1000;
          wayShut[v] = (now.shut[q] - now.shut[p]) * 1000;
        }
      }
    };
    fill(this.kind);
    for (let i = 0; i < n; i++) {
      const j = i % strand;
      for (const s of [0, 1]) {
        for (let c = 0; c < 3; c++) smile[(i * 2 + s) * 3 + c] = f.lashsmile[i * 3 + c];
        info.set([s * 2 - 1, j / (strand - 1), f.lashkind[i * 2] / 255, f.lashkind[i * 2 + 1] / 255], (i * 2 + s) * 4);
      }
      if (j < strand - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new BufferGeometry();
    g.setIndex(index);
    for (const [name, a, k] of [['position', at, 3], ['aShut', shut, 3], ['aSmile', smile, 3], ['aWay', way, 3], ['aWayShut', wayShut, 3], ['aInfo', info, 4]] as const) g.setAttribute(name, new BufferAttribute(a, k));
    still(g);
    this.fill = (kind) => {
      fill(kind);
      for (const name of ['position', 'aShut', 'aWay', 'aWayShut']) g.getAttribute(name).needsUpdate = true;
    };
    const mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, transparent: true, depthWrite: false, uniforms: u,
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        ${turning}
        uniform vec2 uResolution; uniform float uSmile; uniform vec3 uBrows, uMouth; uniform vec4 uLash;
        in vec3 aShut, aSmile, aWay, aWayShut, aRaise, aWorry, aJoy, aDown, aPout, aGape; in vec4 aInfo;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec4 vInfo; out float vCover;
        void main() {
          float t = clamp(position.x > 0.0 ? uBlink.x : uBlink.y, 0.0, 1.0);
          vec3 mien = aRaise * uBrows.x + aWorry * uBrows.y + aJoy * uBrows.z + aDown * uMouth.x + aPout * uMouth.y + aGape * uMouth.z;
          vec3 p = place(lidded(position, aShut, 0.030, 0.040) + aSmile * uSmile + mien);
          vIn = p; vInfo = aInfo; vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vec3 T = unit(mat3(modelMatrix) * turned(unit(mix(unit(aWay + 1e-5), unit(aWayShut + 1e-5), t))));
          vec3 V = unit(cameraPosition - vWorld), side = unit(cross(T, V) + 1e-5);
          float wide = mix(0.000210, 0.000045, pow(max(aInfo.y, 0.0), 0.8)) * mix(0.55, 1.0, aInfo.w) * (0.8 + 0.4 * aInfo.z) * uLash.w;
          float real = max(wide, -(viewMatrix * vec4(vWorld, 1.0)).z * 2.5 / max(projectionMatrix[1][1] * uResolution.y, 1.0));
          vCover = wide / max(real, 1e-7);
          vWorld += side * aInfo.x * real * 0.5 + V * 0.0001;
          vN = V;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        in vec4 vInfo; in float vCover; uniform vec4 uLash;
        void main() {
          show(uLash.rgb * (0.7 + 0.8 * vInfo.z) * (sky(unit(vN)) + SUN * sunlit()));
          outColor.a = vCover * mix(0.50, 0.95, vInfo.w) * (1.0 - 0.75 * smoothstep(0.7, 1.0, vInfo.y)) * (1.0 - 0.35 * vInfo.x * vInfo.x);
        }`,
    }));
    mesh.renderOrder = 4;
    return mesh;
  }
}
