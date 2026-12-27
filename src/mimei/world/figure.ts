import { BufferAttribute, BufferGeometry, DoubleSide, GLSL3, Group, Matrix4, Mesh, ShaderMaterial, Vector2, Vector3, Vector4, type IUniform, type Object3D, type Texture } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import type { Player } from '../core/player';
import { FIRST, LASHES, MIENS, baseOf, browsOf, lensOf, mixed, painted, tintOf, type Form, type Fringe, type Looks, type Mien } from '../wear/me';
import type { Outfit } from '../wear/outfit';
import { DRAPE } from '../body/drape';
import type { Whole } from '../body/whole';

/**
 * The visitor: a hooded cloak, and no face until the morning. The cloth is a
 * parametric surface whose folds, lag and step are computed in the vertex
 * shader from a few springs.
 */
const ROWS = 36;
const SEG = 120;

function cloth() {
  const pos: number[] = [];
  const idx: number[] = [];
  // position = (angle, height 0..1, part): part 0 cloak, 1 hood outside, 2 hood inside, 3 the darkness at the neck.
  const sheet = (part: number, rows: number, seg: number, from = 0) => {
    const first = pos.length / 3;
    for (let j = 0; j <= rows; j++) {
      // The crown of the hood is round: it needs its rows close together.
      const h = part ? 1 - (1 - j / rows) ** 1.55 : j / rows;
      for (let i = 0; i <= seg; i++) pos.push((i / seg) * Math.PI * 2, from + (1 - from) * h, part);
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < seg; i++) {
        const a = first + j * (seg + 1) + i;
        idx.push(a, a + 1, a + seg + 2, a, a + seg + 2, a + seg + 1);
      }
    }
  };
  sheet(0, ROWS, SEG);
  sheet(1, 40, 96);
  // Only what can be seen through the opening; lower down it would come out at the shoulders.
  sheet(2, 14, 32, 0.3);
  sheet(3, 3, 32);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  return g;
}

/** What is worn under the hood once the face has come back. */
export interface Face {
  group: Object3D;
  /** Uniforms of the cloak: whoever wears the hood shares its movements. */
  wear(hood: Record<string, IUniform>): void;
  update(dt: number, time: number, p: Player, eye: Vector3): void;
  /** Close the eyes for some seconds. */
  rest(seconds: number): void;
  /** The look on it. */
  feel(mien: Mien | null, held: boolean): void;
  fringe(kind: Fringe | null): void;
  /** Glasses and what else is put on. */
  deck(l: Looks): void;
  mould(form: Form | undefined): void;
  /** The hair that shows under the hood has its own colour as well. */
  dye?(hair: readonly number[]): void;
  /** Trunk and eyes when she kneels, or null; a dog before her is then what she looks at. */
  low?: Matrix4 | null;
  /** In the finale she does what she is told. */
  act?(part: Act | null): void;
}
/** Head down in radians, eyes open and smile from 0 to 1, whether she looks at whoever is looking, and the height from which on the sun is on her. */
export interface Act { nod: number; open: number; smile: number; meet: number; veil: number }

export const shape = /* glsl */ `
uniform vec4 uGait;   /* phase, speed, breath time, wetness */
uniform vec2 uLag;    /* where the hem trails to, in body space */
uniform vec3 uPose;   /* leaning forward, rising (-1) or falling (1), sinking into the knees */
uniform float uWind;

float bell(float x, float w) { return exp(-x * x / (w * w)); }
float wrapPi(float a) { return mod(a + PI, 2.0 * PI) - PI; }

/* Radius of the cloak by height: wide hem, long fall, sloping shoulders. */
float profile(float h) {
  float r = mix(0.345, 0.215, smoothstep(0.0, 0.78, h));
  r += 0.018 * bell(h - 0.80, 0.10);
  return r * (1.0 - 0.52 * smoothstep(0.86, 1.0, h));
}
/* Folds hang from the shoulders and open towards the hem; no two are alike. */
float folds(float a, float h) {
  float w = a + 0.22 * sin(a * 2.0 + 1.1) + 0.10 * sin(h * 5.0 + a);
  float deep = 1.0 - abs(sin(w * 3.5 + 0.7));
  float fine = 1.0 - abs(sin(w * 8.5 + 2.1 + h * 1.2));
  return (deep * deep - 0.34) * 0.72 + (fine * fine - 0.34) * 0.30;
}

vec3 cloak(float a, float h) {
  float loose = pow(max(1.0 - h, 0.0), 1.25);
  float speed = uGait.y;
  float step = uGait.x * PI;
  float f = folds(a, h);
  float r = profile(h) * (1.0 + f * mix(0.035, 0.23, 1.0 - smoothstep(0.0, 0.92, h)));
  /* Knees push the cloth forward in turn. */
  float left = bell(wrapPi(a - 0.42), 0.55) * max(0.0, sin(step));
  float right = bell(wrapPi(a + 0.42), 0.55) * max(0.0, -sin(step));
  r += (left + right) * bell(h - 0.30, 0.24) * 0.085 * min(1.0, speed * 0.6);
  vec3 p = vec3(sin(a) * r * 1.08, h * 1.36 + 0.03, cos(a) * r * 0.84);
  /* A slight stoop, as of someone walking for a long time. */
  p.z += 0.035 * h * h;
  p.xz += uLag * loose * (1.0 + 0.25 * sin(a * 3.0 + uGait.z * 2.0));
  /* In the air the cloth is a parachute; on the way up it hangs. */
  float up = max(uPose.y, 0.0), down = max(-uPose.y, 0.0);
  p.xz *= 1.0 + loose * (0.62 * up - 0.22 * down + 0.30 * uPose.z) * (1.0 + 0.18 * sin(a * 5.0 + uGait.z * 9.0));
  p.y += loose * up * (0.34 + 0.07 * sin(a * 4.0 + uGait.z * 11.0));
  p.xz += vec2(sin(uGait.z * 1.7 + h * 3.0), cos(uGait.z * 1.3 + h * 4.0)) * loose * (0.005 + 0.05 * uWind);
  p.y += loose * loose * (0.022 * min(speed, 4.0) * (0.5 - 0.5 * cos(a)) + 0.022 * f + 0.012 * sin(a * 2.0 + 1.0));
  p.y += 0.022 * abs(cos(step)) * min(1.0, speed * 0.5) * h;
  p.y += 0.006 * sin(uGait.z * 1.5) * smoothstep(0.5, 0.9, h);
  return p;
}

/* Hood: lies on the shoulders like a short cape, stands around the head, ends in a soft tip. */
vec3 hood(float a, float v, float inside) {
  float r = mix(0.232, 0.142, smoothstep(0.0, 0.30, v));
  r = mix(r, 0.150, smoothstep(0.30, 0.55, v));
  r *= sqrt(max(0.0, 1.0 - pow(max(0.0, (v - 0.46) / 0.54), 2.4)));
  float back = 0.5 - 0.5 * cos(a);
  float drape = 1.0 - smoothstep(0.0, 0.34, v);
  float f = folds(a * 1.0 + 0.4, 0.5);
  r *= 1.0 + f * (0.05 + 0.10 * drape);
  vec3 p = vec3(sin(a) * r * mix(0.96, 1.02, drape), 1.205 + 0.545 * v, cos(a) * r * mix(1.06, 0.84, drape));
  p.y -= 0.05 * drape * (0.4 + 0.6 * back);
  p.z += 0.036 - 0.10 * v * v * v * v;
  p.z -= 0.040 * back * bell(v - 0.52, 0.26);
  /* The rim of the opening is drawn forward. */
  float front = bell(wrapPi(a), 0.95) * smoothstep(0.20, 0.42, v) * (1.0 - smoothstep(0.74, 0.97, v));
  p.z += 0.052 * front;
  p.y += 0.022 * abs(cos(uGait.x * PI)) * min(1.0, uGait.y * 0.5) + 0.006 * sin(uGait.z * 1.5);
  p.xz += uLag * 0.05;
  if (inside > 0.5) {
    p.z = 0.012 + (p.z - 0.036) * 0.80 - 0.075 * front;
    p.x *= 0.86;
    p.y = 1.52 + (p.y - 1.52) * 0.90;
    return p;
  }
  /* The cape rests on the cloak: a layer of its own thickness above whatever the cloak does there. */
  float u = clamp(v / 0.34, 0.0, 1.0);
  float hem = 0.770 + 0.016 * sin(a * 2.0 + 0.6) + 0.008 * sin(a * 5.0) - 0.040 * back;
  vec3 rest = cloak(a, mix(hem, 1.0, u * (1.35 - 0.35 * u)));
  rest.xz += vec2(sin(a), cos(a)) * (0.015 + 0.027 * u * u);
  rest.y += 0.006 + 0.010 * u;
  return mix(rest, p, smoothstep(0.62, 1.0, u));
}
/* Nobody is inside: without this one could look down through the collar to the ground. */
vec3 collar(float a, float r) {
  vec3 rim = cloak(a, 0.985), axis = 0.5 * (cloak(0.0, 0.985) + cloak(PI, 0.985));
  return mix(vec3(axis.x, rim.y, axis.z), rim, r);
}
/* Knees give way on landing; a runner leans into the way. */
vec3 leaning(vec3 p) {
  p.y *= 1.0 - 0.17 * uPose.z;
  float c = cos(uPose.x), s = sin(uPose.x);
  float bend = smoothstep(0.0, 1.0, p.y);
  return vec3(p.x, mix(p.y, p.y * c - p.z * s, bend), p.z + p.y * s * bend);
}
vec3 body(float a, float h, float part) {
  return leaning(part < 0.5 ? cloak(a, h) : part > 2.5 ? collar(a, h) : hood(a, h, part - 1.0));
}
${DRAPE}
/* The head goes where the hood goes. */
vec3 rocked(vec3 p) {
  p.y += 0.022 * abs(cos(uGait.x * PI)) * min(1.0, uGait.y * 0.5) + 0.006 * sin(uGait.z * 1.5);
  p.xz += uLag * 0.05;
  return leaning(p);
}
vec3 carried(vec3 p) { p = rocked(p); return uKneel > 0.0 ? (uChest * vec4(p, 1.0)).xyz : p; }`;

export class Figure {
  group = new Group();
  private lagX = 0;
  private lagZ = 0;
  private velX = 0;
  private velZ = 0;
  private lean = 0;
  private fall = 0;
  private own = uniforms({
    uGait: { value: new Vector4() },
    uLag: { value: new Vector2() },
    uPose: { value: new Vector3() },
    uWind: { value: 0 },
    uAmbient: { value: 1 },
    uShow: { value: 1 },
    /** 1: there is a face in the hood; 2: hood and shoulders are left to the portrait of the finale. */
    uFace: { value: 0 },
    /** Colours of wool and lining, as multiples of what they were in the night. */
    uWool: { value: new Vector3(1, 1, 1) },
    uLining: { value: new Vector3(1, 1, 1) },
    /** What is painted on the face, whichever head is worn. */
    uPaint: { value: new Vector4(0, 0, 0, 0) },
    uMix: { value: [new Vector3(), new Vector3(), new Vector3()] },
    uTone: { value: new Vector3(1, 1, 1) },
    uVeil: { value: new Vector2(0, 0) },
    /* A Vector4 ends with 1 by itself, and that would take her brows away. */
    uBrow: { value: [new Vector4(0, 0, 0, 0), new Vector4(0, 0, 0, 0)] },
    uBrowInk: { value: new Vector4(0, 0, 0, 0) },
    /** Contact lenses: colour round the pupil and how much of the iris it covers, colour at the rim and how large it is. */
    uLens: { value: [new Vector4(0, 0, 0, 0), new Vector4(0, 0, 0, 1)] },
    /** The sun as seen from inside the hood. */
    uSunIn: { value: new Vector3() },
    /** On her knees: see body/. */
    uKneel: { value: 0 },
    uHips: { value: new Matrix4() },
    uChest: { value: new Matrix4() },
    uArm: { value: Array.from({ length: 4 }, () => new Matrix4()) },
    uSheet: { value: null as Texture | null },
    uSheetSize: { value: new Vector4() },
  });
  private face: Face | null = null;
  private outfit: Outfit | null = null;
  private worn: 'hood' | 'cloak' | 'none' = 'hood';
  mesh: Mesh<BufferGeometry, ShaderMaterial>;

  constructor() {
    this.mesh = new Mesh(
      cloth(),
      new ShaderMaterial({
        glslVersion: GLSL3,
        side: DoubleSide,
        uniforms: this.own,
        vertexShader: /* glsl */ `${SAFE}
          #define PI 3.14159265359
          ${shape}
          out vec3 vWorld;
          out vec3 vN;
          out vec3 vBody;
          out vec3 vForm;
          out float vFold;
          void main() {
            float a = position.x, h = position.y, part = position.z;
            vec3 p = body(a, h, part);
            vec3 pa = body(a + 0.018, h, part) - body(a - 0.018, h, part);
            vec3 ph = body(a, min(1.0, h + 0.02), part) - body(a, max(0.0, h - 0.02), part);
            vec3 n = unit(cross(pa, ph) + vec3(0.0, 1e-5, 0.0));
            /* Where the body underneath faces, as if the cloth had no folds. */
            vec2 girth = unit(vec2(sin(a) / 1.08, cos(a) / 0.84)) * sqrt(max(0.0, 1.0 - n.y * n.y));
            vec3 b = vec3(girth.x, n.y, girth.y);
            kneel(p, a, n, b);
            vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
            vN = mat3(modelMatrix) * n;
            vBody = mat3(modelMatrix) * b;
            vForm = vec3(a, h, part);
            vFold = folds(a, h);
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${GLSL}
          uniform float uAmbient;
          uniform float uShow;
          uniform float uFace;
          uniform vec3 uWool, uLining;
          uniform vec4 uGait;
          in vec3 vWorld;
          in vec3 vN;
          in vec3 vBody;
          in vec3 vForm;
          in float vFold;
          out vec4 outColor;
          void main() {
            vec3 weave = texture(uNoise, vec2(vForm.x * 1.9, vForm.y * 2.6)).rgb;
            if (uShow < 0.999 && hash12(floor(gl_FragCoord.xy)) > uShow) discard;
            if (uFace > 2.5 && (vForm.z > 0.5 || vForm.y > 0.86)) discard;
            /* The face brings its own hood along, the one of the finale. */
            if (uFace > 0.5 && uFace < 2.5 && (vForm.z > 0.5 || vForm.y > (uFace > 1.5 ? 0.80 : 0.83))) discard;
            vec3 V = unit(cameraPosition - vWorld);
            float a = mod(vForm.x + PI, 2.0 * PI) - PI;
            float opening = 0.0;
            if (vForm.z > 0.5 && vForm.z < 1.5) {
              /* The face is an opening in the hood. */
              float oval = length(vec2(a / 0.86, (vForm.y - 0.575) / 0.235));
              if (oval < 1.0) discard;
              opening = 1.0 - smoothstep(1.0, 1.35, oval);
            }
            vec3 N = unit(vN);
            vec3 B = unit(vBody);
            bool lining = !gl_FrontFacing;
            if (lining) {
              N = -N;
              B = -B;
            }
            N = unit(N + vec3(weave.r - 0.5, weave.g - 0.5, 0.0) * 0.22);

            vec3 albedo = mix(vec3(0.085, 0.090, 0.118), vec3(0.120, 0.120, 0.145), weave.b) * uWool;
            if (lining || vForm.y < 0.022 && vForm.z < 0.5) albedo = vec3(0.42, 0.085, 0.045) * uLining;
            /* Inside the hood: red silk that goes dark behind the head. */
            float deep = lining && vForm.z > 0.5 ? smoothstep(0.85, 1.9, abs(a)) : 0.0;
            if (lining && vForm.z > 0.5) albedo = mix(vec3(0.20, 0.018, 0.017), vec3(0.29, 0.034, 0.026), weave.b) * uLining;
            if (vForm.z > 1.5) albedo = vec3(0.004);
            float damp = uGait.w * (1.0 - smoothstep(0.02, 0.30, vForm.y)) * step(vForm.z, 0.5);
            albedo *= 1.0 - 0.6 * damp;

            /* Sky as three broad patches; the horizon does most of the work. From the side of a fold half of it is hidden by the next. */
            vec3 E = atmosphere(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.5 * N.y) * 1.2;
            vec3 open = unit(N + B + 1e-4);
            vec3 flatN = unit(vec3(open.x, 0.04, open.z) + 1e-4);
            E += atmosphere(flatN) * 1.35 * (1.0 - 0.4 * abs(N.y));
            float f = vForm.z > 0.5 ? 0.0 : vFold;
            /* The lower the cloth hangs, the less it sees of the sky. */
            float aloft = mix(0.35, 1.0, smoothstep(0.0, 0.55, vForm.z > 0.5 ? 1.0 : vForm.y));
            E *= aloft;
            E *= 1.0 + 1.1 * f * (1.0 - 0.6 * vForm.y);
            E *= uAmbient;
            /* The body stands in its own shade: on the far side no fold catches the sun, however it lies. */
            float sun = sat(dot(N, uSunDir)) * smoothstep(-0.05, 0.35, dot(B, uSunDir)) * smoothstep(0.35, 1.0, uDawn) * uAmbient;
            E += sun * (1.0 - 0.8 * deep) * vec3(1.55, 1.06, 0.74);
            E += lampLight(vWorld, N) * 0.9;
            if (lining) E *= vForm.z > 0.5 ? mix(0.95, 0.10, deep) : 0.45;
            vec3 c = albedo * E;
            /* Nap of the wool: light grazes along the outline of the body. The side of a fold looks at the next fold,
               not at the sky; lit as well, it would be a line thinner than a pixel and break into dots. */
            float rim = pow(1.0 - sat(abs(dot(B, V))), 3.0) * aloft;
            c += rim * (atmosphere(unit(reflect(-V, B) * vec3(1.0, 0.5, 1.0) + vec3(0.0, 0.02, 0.0))) * uAmbient * 0.16 + lampLight(vWorld, B) * 0.05) * (vForm.z > 1.5 ? 0.0 : 1.0);
            c *= 1.0 - 0.5 * opening;
            c = applyFog(c, vWorld, cameraPosition);
            outColor = vec4(develop(c, vWorld), 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  update(dt: number, time: number, p: Player, wind: number, ambient: number, eye: Vector3) {
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    // The hem follows the body like something hung from a spring, and there is only so much cloth.
    const pull = 0.062 / (1 + Math.max(0, p.speed - 5) * 0.09);
    const ax = -p.vx * pull - this.lagX;
    const az = -p.vz * pull - this.lagZ;
    const n = 3;
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      this.velX += (ax * 62 - this.velX * 8.5) * h;
      this.velZ += (az * 62 - this.velZ * 8.5) * h;
      this.lagX += this.velX * h;
      this.lagZ += this.velZ * h;
    }
    const lx = this.lagX * c - this.lagZ * s;
    const lz = this.lagX * s + this.lagZ * c;
    const spin = Math.max(-1, Math.min(1, p.turning * 0.12));
    this.own.uLag.value.set(lx - spin * 0.05, lz);
    const rush = Math.max(0, Math.min(1, (p.speed - 5) / 4));
    this.lean += (rush * 0.3 - this.lean) * (1 - Math.exp(-dt * 6));
    this.fall += ((p.air ? Math.max(-1, Math.min(1, -p.vy / 4.4)) : 0) - this.fall) * (1 - Math.exp(-dt * (p.air ? 9 : 7)));
    this.own.uPose.value.set(this.lean, this.fall, p.squash);
    this.own.uGait.value.set(p.stride, p.speed, time, p.wet ? 1 : 0);
    this.own.uWind.value = wind;
    this.own.uAmbient.value = ambient;
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.y = p.heading;
    shared.uFigure.value.set(p.x, p.y, p.z);
    const sun = shared.uSunDir.value;
    this.own.uSunIn.value.set(sun.x * c - sun.z * s, sun.y, sun.x * s + sun.z * c);
    this.whole?.update(dt, p, this.clad, this.outfit?.sheet ?? this.own);
    const low = this.own.uKneel.value > 0 ? this.own.uChest.value : null;
    if (this.face) this.face.low = low;
    this.outfit?.stoop(low);
    if (this.worn === 'hood') this.face?.update(dt, time, p, eye);
    this.outfit?.update(dt, time, p, eye);
  }

  /** The face has come back and stays. */
  wear(face: Face) {
    if (this.face) return;
    this.face = face;
    face.wear(this.own);
    this.group.add(face.group);
    this.bare = this.own.uFace.value === 2;
    this.feel();
  }
  /** How the body moves, for whatever else is worn on it. */
  get moves(): Record<string, IUniform> {
    return this.own;
  }
  get faced() {
    return !!this.face;
  }
  /** Make-up, and the look on her face. */
  paint(me: Looks) {
    this.own.uPaint.value.fromArray(painted(me));
    (['lips', 'eyes', 'cheeks'] as const).forEach((t, i) => this.own.uMix.value[i].set(...(mixed(me, t) ?? [0, 0, 0])));
    const { tone, cover, dew } = baseOf(me);
    this.own.uTone.value.set(...tone);
    this.own.uVeil.value.set(cover, dew);
    const { shape, tone: ink, on } = browsOf(me);
    this.own.uBrow.value.forEach((v, i) => v.fromArray(shape, i * 4));
    this.own.uBrowInk.value.set(...ink, on);
    const lens = lensOf(me);
    this.own.uLens.value[0].set(...lens.inner, lens.cover);
    this.own.uLens.value[1].set(...lens.outer, lens.size);
    this.decked = me;
    this.lashes = me.lashes;
    this.hair = tintOf(me);
    this.clad = me.wear;
    this.form = me.form;
    this.mood = me.mood;
    this.feel();
  }
  private mood = FIRST.mood;
  private lashes = FIRST.lashes;
  private decked: Looks = FIRST;
  private hair = tintOf(FIRST);
  private form: Form | undefined;
  /** The shape of the face alone, while it is being changed. */
  mould(form: Form | undefined) {
    this.form = form;
    // The head that is not seen is shaped when it is put on.
    (this.worn === 'hood' ? this.face : this.outfit)?.mould(form);
  }
  private acting = false;
  act(part: Act | null) {
    this.acting = !!part;
    this.face?.act?.(part);
  }
  private held = false;
  /** Before a mirror a look is kept; elsewhere it is only how she greets whoever comes near. */
  pose(held: boolean) {
    this.held = held;
    this.feel();
  }
  private feel() {
    this.face?.dye?.(this.hair);
    this.mould(this.form);
    for (const f of [this.face, this.outfit]) {
      f?.feel(MIENS[this.mood], this.held);
      f?.fringe(LASHES[this.lashes]);
      f?.deck(this.decked);
    }
  }
  rest(seconds: number) {
    if (this.worn === 'hood') this.face?.rest(seconds);
    else this.outfit?.rest(seconds);
  }
  /** Other clothes than the cloak hang here. */
  hang(outfit: Outfit) {
    if (this.outfit) return;
    this.outfit = outfit;
    this.group.add(outfit.group);
    this.feel();
  }
  private whole: Whole | null = null;
  private clad: Looks['wear'] = 'cloak';
  /** Bones and hands, for where they are needed. */
  grow(whole: Whole) {
    if (this.whole) return;
    this.whole = whole;
    this.group.add(...whole.parts);
  }
  get body() {
    return this.whole;
  }
  /** How much of the cloak is worn, and in what colours. */
  don(worn: 'hood' | 'cloak' | 'none', wool: readonly number[], lining: readonly number[]) {
    this.worn = worn;
    this.mould(this.form);
    const [uWool, uLining] = [this.own.uWool.value, this.own.uLining.value];
    uWool.set(wool[0] / 0.102, wool[1] / 0.105, wool[2] / 0.131);
    uLining.set(lining[0] / 0.42, lining[1] / 0.085, lining[2] / 0.045);
    this.bare = false;
    this.mesh.visible = worn !== 'none';
  }
  /** Without hood and shoulders, for as long as the portrait stands in their place. */
  set bare(on: boolean) {
    this.own.uFace.value = on ? 2 : this.worn !== 'hood' ? 3 : this.face ? 1 : 0;
    if (this.face) this.face.group.visible = !on && this.worn === 'hood';
  }

  /** All of it is drawn, however near the eyes are. */
  solid = false;
  /** Dissolve the figure when the camera has to pass through it. */
  show(v: number) {
    if (this.own.uFace.value === 2 || this.acting || this.solid) v = 1;
    this.own.uShow.value = v;
    this.mesh.visible = v > 0.01 && this.worn !== 'none';
  }

  /** Where the companion light likes to hover: over the right shoulder. */
  perch(p: Player, out: Vector3) {
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    const [x, y, z] = [-0.52, 1.5, 0.28];
    return out.set(p.x + x * c + z * s, p.y + y, p.z - x * s + z * c);
  }
}
