import {
  BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, GLSL3, Group, Mesh, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture, Vector2, Vector3, type IUniform, type ShaderMaterialParameters,
} from 'three';
import { clamp, mix } from '../core/director';
import { shared } from '../core/shared';
import type { Player } from '../core/player';
import type { Mien } from '../wear/me';
import { PAINT } from '../wear/paint';
import type { Tresses } from '../wear/tresses';
import { cowl, loadCowl } from './cowl';
import { bytes, decode } from './packed';
import { carry, EYES, light } from './worn';

interface Data { balls: number[][]; knots: number }

const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** How far the lids are from where the head was made: a little wider awake. */
const OPEN = -0.2;

/**
 * The face the visitor has got back, small enough to walk about with. It is
 * the head of the finale with few triangles, some locks of its hair and two
 * eyes that turn to whoever comes round to look at them.
 */
export class Small {
  group = new Group();
  private head = new Vector2();
  private gaze = new Vector2();
  private smile = 0.1;
  private met = 0;
  /** What the eyes rest on, for how long still, and whether somebody was there a moment ago. */
  private look: 'viewer' | 'dog' | 'far' = 'far';
  private turn = 0;
  private saw = false;
  private aside = 0;
  private fresh = 1;
  private jump = 0;
  private dart = new Vector2();
  private next = 2;
  private shut = 1;
  private to = new Vector3();
  /** Shape of the head, and her own hair. */
  readonly data: Record<string, ArrayLike<number>>;
  readonly locks: Tresses;
  private tresses: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  readonly tint = new Vector3(0.0100, 0.0068, 0.0054);
  private own = { uOpen: { value: 0 }, uHair: { value: this.tint }, uWide: { value: 0.0022 }, uHead: { value: this.head }, uGaze: { value: new Vector3(0, 0, 1) }, uBlink: { value: new Vector2() }, uSmile: { value: 0.1 }, uBrows: { value: new Vector3() }, uMouth: { value: new Vector3() } };

  /** The whole head for whoever takes the hood down, or only what a hood shows. */
  static async load(whole = false) {
    const [raw, skin, hood] = await Promise.all([bytes(whole ? '/mimei/face/whole.bin' : '/mimei/face/small.bin'), bytes('/mimei/face/small.webp'), whole ? null : loadCowl()]);
    const picture = new Texture(await createImageBitmap(new Blob([skin], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    picture.flipY = false;
    picture.colorSpace = SRGBColorSpace;
    picture.anisotropy = 4;
    picture.needsUpdate = true;
    return new Small(raw, picture, whole, hood);
  }

  private constructor(raw: ArrayBuffer, private skin: Texture, private whole: boolean, hood: BufferGeometry | null) {
    const { meta, f } = decode<Data>(raw);
    this.own.uOpen.value = whole ? 1 : 0;
    this.data = f;
    this.locks = { knot: f.knot as Float32Array, glow: f.glow as Uint8Array, knots: meta.knots, wide: whole ? 0.0026 : 0.0022 };
    this.make = [
      (u) => this.face(f, u),
      (u) => (this.tresses = this.hair(this.locks, u)),
      (u) => this.eyes(meta.balls, u),
      (u) => this.mouth(u),
      ...(hood ? [(u: Record<string, IUniform>) => cowl(hood, u)] : []),
    ];
  }
  private make: ((u: Record<string, IUniform>) => Mesh)[];

  /** Put on under the hood whose movements it shares. */
  wear(hood: Record<string, IUniform>) {
    const u = { ...hood, ...this.own };
    for (const make of this.make.splice(0)) {
      const mesh = make(u);
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  private face(f: Record<string, ArrayLike<number>>, u: Record<string, IUniform>) {
    const g = new BufferGeometry();
    g.setIndex(new BufferAttribute(f.tri as Uint32Array, 1));
    g.setAttribute('position', new BufferAttribute(f.at as Float32Array, 3));
    g.setAttribute('normal', new BufferAttribute(f.normal as Int8Array, 3, true));
    g.setAttribute('aShut', new BufferAttribute(f.shut as Float32Array, 3));
    g.setAttribute('aSmile', new BufferAttribute(f.smile as Float32Array, 3));
    g.setAttribute('aUv', new BufferAttribute(f.uv as Uint16Array, 2, true));
    g.setAttribute('aTone', new BufferAttribute(f.tone as Uint8Array, 2, true));
    return new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: { ...u, uSkin: { value: this.skin } },
      vertexShader: /* glsl */ `
        ${carry}
        in vec3 aShut; in vec3 aSmile; in vec2 aUv; in vec2 aTone;
        in vec3 aRaise, aWorry, aJoy, aDown, aPout, aGape;
        uniform vec2 uBlink; uniform float uSmile; uniform vec3 uBrows, uMouth;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec2 vUv; out vec2 vTone; out vec3 vRest; out vec3 vTurn;
        void main() {
          vRest = position; vTurn = turned(normal);
          vec3 mien = aRaise * uBrows.x + aWorry * uBrows.y + aJoy * uBrows.z + aDown * uMouth.x + aPout * uMouth.y + aGape * uMouth.z;
          vec3 p = place(position + aShut * mix(uBlink.y, uBlink.x, step(0.0, position.x)) + aSmile * uSmile + mien);
          vIn = p; vUv = aUv; vTone = aTone;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vN = mat3(modelMatrix) * turned(normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${light}
        uniform sampler2D uSkin; in vec2 vUv; in vec2 vTone; in vec3 vRest; in vec3 vTurn; uniform vec2 uBlink;
        ${PAINT}
        void main() {
          dissolve();
          vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), H = normalize(V + uSunDir);
          /* lashes: a dark line along the upper lid */
          vec3 albedo = texture(uSkin, vUv).rgb;
          /* The picture was a photograph's equal, and nothing else in this world is: its small contrasts are halved, its orange
             gives way to the rose and grey of the morning. Brows, lids and lips are what she is known by, and stay. */
          vec3 broad = textureLod(uSkin, vUv, 4.0).rgb;
          albedo = mix(albedo, broad, 0.42 * smoothstep(0.10, 0.02, abs(luma(albedo) - luma(broad))));
          albedo = mix(vec3(luma(albedo)), albedo, 0.80) * vec3(1.0, 1.0, 1.04);
          float sheen = 0.0, metal = 0.0;
          lids(vUv, vRest.x > 0.0 ? uBlink.x : uBlink.y, albedo);
          if (vTone.y > -0.5 && vTone.y < 1.01) powder(vUv, albedo, mix(vec3(luma(broad)), broad, 0.80) * vec3(1.0, 1.0, 1.04));
          if (abs(vTone.y) < 1.01 && vTone.y > -0.5) paint(vUv, albedo, sheen, metal, N, V);
          albedo *= mix(1.0, 0.10, smoothstep(0.25, 0.80, vTone.y));
          /* The back of the neck was never seen, and the picture is dark there. */
          float nape = vTone.y < -0.5 ? 1.0 : uOpen * smoothstep(-0.062, -0.082, vRest.y) * smoothstep(-0.022, -0.056, vRest.z);
          vec3 neck = vec3(0.37, 0.222, 0.170) * uTone;
          albedo = mix(albedo, vTone.y < -0.5 ? neck : max(albedo, neck), nape);
          float dew = uVeil.y * (1.0 - nape) * smoothstep(0.03, 0.09, luma(albedo));
          sheen += dew * 0.40;
          float free = mix(vTone.x, 0.85, nape);
          /* The skin under the hair has the colour of the hair. */
          float hairy = uOpen * smoothstep(0.16, 0.03, max(albedo.r, albedo.g)) * max(smoothstep(0.050, 0.066, vRest.y), smoothstep(-0.050, -0.070, vRest.z) * smoothstep(-0.086, -0.066, vRest.y));
          albedo = mix(albedo, uHair * 0.8, max(hairy, step(1.5, vTone.y)));
          float nl = dot(N, uSunDir), sun = sunlit();
          /* Red light travels furthest inside the skin and comes out beyond the edge of the shade. */
          vec3 far = vec3(0.42, 0.27, 0.22), lit = clamp((nl + far) / (1.0 + far), 0.0, 1.0); lit *= lit * (3.0 - 2.0 * lit) * 0.35 + 0.65;
          /* Under the hood the sky is a window in front of the face, and all around it is lining. */
          vec3 F = normalize(vTurn);
          float window = mix(smoothstep(-0.55, 0.85, F.z + 0.18 * F.y) * mix(0.55, 1.0, smoothstep(0.0, 0.115, vIn.z)), 1.0, uOpen);
          float day = smoothstep(0.35, 1.0, uDawn);
          vec3 E = sky(N) * mix(0.5, 1.0, free) * window * mix(1.30, 1.0, uOpen) + SUN * sun * lit * 0.92 + lampLight(vWorld, N) * 0.16 * uAmbient;
          /* What wool and red silk throw back, from below and from the sides. */
          E += (vec3(0.120, 0.066, 0.058) * (0.45 + 0.55 * day) + vec3(0.060, 0.022, 0.020) * sun) * (1.0 - uOpen) * (1.0 - 0.75 * window * smoothstep(0.3, -0.5, F.y)) * mix(0.5, 1.0, free) * uAmbient;
          float rim = pow(1.0 - sat(dot(N, V)), 4.0) * free;
          vec3 c = albedo * E + SUN * sun * sat(nl) * (pow(sat(dot(N, H)), 14.0) * 0.045 + pow(sat(dot(N, H)), 48.0) * 0.022) + sky(reflect(-V, N)) * (0.012 + 0.10 * rim) * free;
          /* What has been painted on shines by itself; gold leaf gives back the sky. */
          if (sheen + metal > 0.0) {
            c += (SUN * sun * sat(nl + 0.2) * pow(sat(dot(N, H)), 46.0) * 0.16 + sky(reflect(-V, N)) * 0.045) * sheen;
            c = mix(c, c * 0.45 + albedo * (sky(reflect(-V, N)) * 1.3 + SUN * sun * (0.15 * lit + 1.5 * pow(sat(dot(N, H)), 9.0))), metal);
          }
          show(c);
        }`,
    }));
  }

  /** Close the eyes for some seconds. */
  rest(seconds: number) {
    this.resting = seconds;
  }
  private resting = 0;
  /** The look on her face, and whether it is kept or only shown to whoever comes. */
  feel(mien: Mien | null, held: boolean) {
    this.mien = mien;
    this.posing = held;
    this.shown = 0;
    if (mien) void this.learn();
  }
  private mien: Mien | null = null;
  private posing = false;
  /** Seconds since the present look was put on. */
  private shown = 0;
  /** How much of a look there is, from none to all of it. */
  private much = 0;
  private lids = new Vector2();
  private learnt: Promise<void> | null = null;
  /** The finer movements are fetched once they are needed. */
  private learn() {
    return (this.learnt ??= bytes(this.whole ? '/mimei/face/moodswhole.bin' : '/mimei/face/moods.bin').then((raw) => {
      const { f } = decode(raw);
      const { geometry } = this.group.children[0] as Mesh<BufferGeometry>;
      for (const [name, by] of Object.entries(f)) geometry.setAttribute(`a${name[0].toUpperCase()}${name.slice(1)}`, new BufferAttribute(by as Float32Array, 3));
    }).catch((e) => {
      console.warn(e);
      this.learnt = null;
    }));
  }
  private held = 0;

  /** What closes the head under the hair, in the colour of the hair. */
  crown({ at, normal, tri, tone }: { at: number[]; normal: number[]; tri: number[]; tone: number[] }) {
    const face = this.group.children[0] as Mesh<BufferGeometry, ShaderMaterial>;
    const n = at.length / 3;
    const g = new BufferGeometry();
    g.setIndex(tri);
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
    for (const name of ['aShut', 'aSmile']) g.setAttribute(name, new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aUv', new BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aTone', new BufferAttribute(new Float32Array(tone), 2));
    const cap = new Mesh(g, face.material);
    cap.frustumCulled = false;
    this.group.add(cap);
  }

  /** Locks instead of hairs: ribbons that turn to the viewer, streaked like what they are made of. */
  private hair(t: Tresses, u: Record<string, IUniform>) {
    return new Mesh(this.ribbons(t), new ShaderMaterial(this.shine(u)));
  }
  /** Another hairstyle. */
  comb(t: Tresses) {
    if (!this.tresses) return;
    this.tresses.geometry.dispose();
    this.tresses.geometry = this.ribbons(t);
  }
  private ribbons({ knot, glow, knots, wide }: Tresses) {
    this.own.uWide.value = wide;
    const n = knot.length / 3;
    const at = new Float32Array(n * 6);
    const way = new Float32Array(n * 6);
    const info = new Float32Array(n * 8);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = i % knots;
      const [a, b] = [j ? i - 1 : i, j < knots - 1 ? i + 1 : i];
      for (const side of [0, 1]) {
        const v = i * 2 + side;
        for (let c = 0; c < 3; c++) {
          at[v * 3 + c] = knot[i * 3 + c];
          way[v * 3 + c] = (knot[b * 3 + c] - knot[a * 3 + c]) * 100;
        }
        info.set([side * 2 - 1, j / (knots - 1), glow[i] / 255, ((i - j) / knots) * 0.618], v * 4);
      }
      if (j < knots - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new BufferAttribute(at, 3));
    g.setAttribute('aWay', new BufferAttribute(way, 3));
    g.setAttribute('aInfo', new BufferAttribute(info, 4));
    return g;
  }
  private shine(u: Record<string, IUniform>): ShaderMaterialParameters {
    return {
      glslVersion: GLSL3, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `
        ${carry}
        uniform float uWide, uOpen;
        in vec3 aWay; in vec4 aInfo;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec3 vT; out vec4 vInfo;
        void main() {
          vec3 p = place(position);
          /* What hangs free is left a little behind. */
          float hang = uOpen * smoothstep(-0.06, -0.34, position.y);
          p += vec3(uLag.x, 0.0, min(uLag.y, 0.02)) * hang * 0.55;
          p.xz += uOpen * vec2(sin(uGait.z * 1.7 + aInfo.w * 9.0), cos(uGait.z * 1.3 + aInfo.w * 7.0)) * (0.0012 + 0.010 * uWind) * smoothstep(0.05, -0.30, position.y) * aInfo.y;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vT = normalize(mat3(modelMatrix) * aWay);
          vec3 V = normalize(cameraPosition - vWorld), side = normalize(cross(vT, V) + 1e-4);
          vWorld += side * aInfo.x * uWide * (1.0 - 0.6 * smoothstep(0.7, 1.0, aInfo.y));
          /* round like a head, not flat like a ribbon */
          vN = normalize(mat3(modelMatrix) * (position - vec3(0.0, uOpen * min(0.0, position.y + 0.02), -0.080)) + side * aInfo.x * 0.05);
          vIn = p; vInfo = aInfo;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${light}
        in vec3 vT; in vec4 vInfo;
        float gloss(vec3 T, vec3 V, vec3 L, float k) { float s = dot(T, normalize(V + L)); return pow(sqrt(max(0.0, 1.0 - s * s)), k); }
        void main() {
          dissolve();
          vec3 T = normalize(vT), V = normalize(cameraPosition - vWorld), N = normalize(vN);
          float streak = texture(uNoise, vec2(vInfo.w * 7.3 + vInfo.x * 0.035, vInfo.y * 0.12 + vInfo.w)).r;
          vec3 base = uHair * (0.35 + 1.3 * streak);
          float sun = sunlit() * smoothstep(-0.25, 0.45, dot(N, uSunDir)), open = vInfo.z;
          vec3 c = base * (sky(N) + SUN * sun * 1.6) * open;
          c += sky(vec3(0.0, 0.5, 0.0) + V * 0.4) * gloss(T, V, vec3(0.0, 1.0, 0.0), 26.0) * (0.030 + 0.100 * uOpen) * streak * open;
          c += SUN * sun * gloss(T, V, uSunDir, 42.0) * 0.11 * streak * open;
          show(c);
        }`,
    };
  }

  /** What is behind the lips when they part. */
  private mouth(u: Record<string, IUniform>) {
    return new Mesh(new CircleGeometry(1, 20), new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `
        ${carry}
        uniform vec3 uMouth;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec2 vAt;
        void main() {
          vAt = position.xy;
          vec3 p = place(vec3(position.x * 0.015, -0.0690 - 0.004 * uMouth.z + position.y * (0.003 + 0.007 * uMouth.z), 0.0135 - 0.006 * position.x * position.x));
          vIn = p; vWorld = (modelMatrix * vec4(p, 1.0)).xyz; vN = mat3(modelMatrix) * turned(vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${light}
        uniform vec3 uMouth; in vec2 vAt;
        void main() {
          dissolve();
          vec3 c = vec3(0.050, 0.010, 0.010) * (0.4 + 0.6 * smoothstep(0.6, -0.8, vAt.y));
          show(c * (sky(normalize(vN)) + SUN * sunlit() * 0.25));
        }`,
    }));
  }

  private eyes(balls: number[][], u: Record<string, IUniform>) {
    const ball = new SphereGeometry(1, 20, 14, Math.PI, Math.PI, 0.5, Math.PI - 1);
    const p = ball.getAttribute('position');
    const at: number[] = [];
    const centre: number[] = [];
    const index: number[] = [];
    balls.forEach((b, k) => {
      for (let i = 0; i < p.count; i++) {
        at.push(p.getX(i), p.getY(i), Math.abs(p.getZ(i)));
        centre.push(...b);
      }
      for (let i = 0; i < ball.index!.count; i++) index.push(ball.index!.getX(i) + k * p.count);
    });
    const g = new BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('aBall', new BufferAttribute(new Float32Array(centre), 3));
    return new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `
        ${carry}
        in vec3 aBall;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec3 vL;
        void main() {
          vec3 p = place(aBall + position * 0.0141);
          vIn = p; vL = position;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vN = mat3(modelMatrix) * turned(position);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${light}
        uniform vec3 uGaze; in vec3 vL;
        void main() {
          dissolve();
          vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), L = normalize(vL);
          float a = acos(clamp(dot(L, uGaze), -1.0, 1.0)), soft = fwidth(a) + 0.02;
          vec3 iris = mix(vec3(0.030, 0.0145, 0.0090), vec3(0.006, 0.004, 0.0036), smoothstep(0.24, 0.41, a));
          iris = mix(vec3(0.0025), iris, smoothstep(0.17 - soft, 0.17 + soft, a));
          vec3 c = mix(iris, vec3(0.46, 0.40, 0.375), smoothstep(0.44 - soft, 0.44 + soft, a));
          /* the upper lid throws its shade on the ball */
          float shade = mix(1.0, 0.34, smoothstep(0.02, 0.36, L.y)) * mix(1.0, 0.55, smoothstep(0.45, 0.85, abs(L.x)));
          float sun = sunlit() * smoothstep(0.34, 0.12, L.y);
          c *= (sky(N) * 0.75 + SUN * sun * sat(dot(N, uSunDir) + 0.1) * 0.7) * shade;
          /* One small light in each eye, wherever they look: without it a face is asleep. */
          vec2 spot = L.xy - uGaze.xy - vec2(-0.10, 0.13);
          c += sky(vec3(0.0, 0.8, 0.0)) * 0.55 * smoothstep(0.075 + soft, 0.045, length(spot)) * (1.0 - 0.6 * uOpen);
          c += (SUN * (0.25 + sun) * pow(sat(dot(N, normalize(V + uSunDir + vec3(0.0, 0.42, 0.0)))), 260.0) * 1.0) * uAmbient * smoothstep(0.55, 0.40, a);
          show(c);
        }`,
    }));
  }

  update(dt: number, time: number, p: Player, eye: Vector3) {
    // Whoever comes round to the front and is near is looked at, and after a moment smiled at; but nobody is stared at.
    const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
    const { to } = this;
    /** Angles to a place, seen from the eyes: to the side, up. */
    const way = () => {
      const [x, y, z] = [to.x - p.x, to.y - p.y - EYES.y, to.z - p.z];
      const [a, b] = [x * c - z * s, x * s + z * c];
      return [Math.atan2(a, b), Math.atan2(y, Math.hypot(a, b)), Math.hypot(x, y, z)];
    };
    to.copy(eye);
    const viewer = way();
    const sees = p.speed < 0.6 && viewer[2] < 11 && Math.abs(viewer[0]) < 1.25;
    this.met = sees && Math.abs(viewer[0]) < 0.9 ? Math.min(3, this.met + dt) : Math.max(0, this.met - dt * 2);

    this.turn -= dt;
    if (this.turn < 0 || (sees && !this.saw)) {
      // Eye contact lasts for some breaths; then the eyes rest elsewhere for a while.
      const before = this.look;
      this.look = sees && (before !== 'viewer' || !this.saw) ? 'viewer' : p.speed < 0.6 && Math.random() < 0.55 ? 'dog' : 'far';
      this.turn = this.look === 'viewer' ? 4 + Math.random() * 4 : 1.8 + Math.random() * 2;
      this.aside = (Math.random() < 0.5 ? -1 : 1) * (0.16 + 0.16 * Math.random());
      if (before !== this.look && Math.random() < 0.6) this.next = Math.min(this.next, 0.05);
    }
    this.saw = sees;
    if (p.speed >= 0.6) this.look = 'far';
    // Before the mirror she looks at herself.
    if (this.posing && sees) this.look = 'viewer';
    const drift = Math.sin(time * 0.37) * 0.05 + Math.sin(time * 0.83 + 1) * 0.03;
    let [round, up] = this.look === 'viewer' ? viewer : [this.aside + drift, 0];
    if (this.look === 'dog') {
      const pup = shared.uPup.value;
      to.set(pup.x, pup.y + 0.35, pup.z);
      const dog = way();
      if (dog[2] < 5 && Math.abs(dog[0]) < 1.1) [round, up] = dog;
    }
    if (p.speed >= 0.6) round = drift;
    const k = (rate: number) => 1 - Math.exp(-dt * rate);
    const warm = clamp((this.met - 0.7) / 0.8);
    // Eyes go first and the head comes after. It takes most of the way up: eyes rolled up under the lids look uncanny.
    const { mien } = this;
    this.shown += dt;
    // A greeting: the whole of it for whoever has just come, and then a trace.
    const lasting = mien?.lids?.[0] === 1 || mien?.gape ? 0 : 0.35;
    const wish = !mien ? 0 : this.posing ? 1 : warm > 0.5 ? mix(lasting, 1, step(0.35, 0.6, this.fresh)) : lasting * 0.6;
    this.much += (wish - this.much) * k(this.posing ? 5 : 2.2);
    const { much } = this;
    if (mien) up = mix(up, up + (mien.look ?? 0) * 2, much);
    const [hx, hy] = [clamp(round * 0.62, -0.34, 0.34), clamp(up * 0.72 + much * (mien?.nod ?? 0), -0.24, 0.20)];
    this.head.x += (hx + Math.sin(time * 0.61) * 0.012 + Math.sin(time * 0.29 + 2) * 0.014 - this.head.x) * k(2.4);
    this.head.y += (hy + Math.sin(time * 1.5 - 0.6) * 0.007 + Math.sin(time * 0.43) * 0.010 - this.head.y) * k(2.2);
    // Eyes are never quite still.
    this.jump -= dt;
    if (this.jump < 0) {
      this.jump = 0.35 + Math.random() * 1.1;
      this.dart.set((Math.random() - 0.5) * 0.045, (Math.random() - 0.5) * 0.022);
    }
    this.gaze.x += (clamp(round - this.head.x, -0.34, 0.34) + this.dart.x - this.gaze.x) * k(22);
    this.gaze.y += (clamp(up - this.head.y, -0.20, 0.05) + this.dart.y - this.gaze.y) * k(22);

    // A smile comes slowly, is full for a moment and then stays as a trace.
    this.fresh += ((warm > 0.5 ? 0 : 1) - this.fresh) * k(warm > 0.5 ? 0.35 : 0.8);
    const glad = this.look === 'dog' ? 0.52 : mix(0.28, 0.5 + 0.28 * this.fresh, warm);
    this.smile += (mix(glad, mien?.smile ?? 0, much) + 0.05 * Math.sin(time * 0.47) - this.smile) * k(1.5);

    this.next -= dt;
    if (this.next < 0) {
      this.next = Math.random() < 0.14 ? 0.42 : 2 + Math.random() * 4.2;
      this.shut = 0;
    }
    this.shut = Math.min(1, this.shut + dt / 0.32);
    const b = this.shut < 0.3 ? this.shut / 0.3 : 1 - (this.shut - 0.3) / 0.7;
    this.resting -= dt;
    this.held += ((this.resting > 0 ? 1 : 0) - this.held) * k(7);
    // The lids go with the eyes: up with them and down with them.
    const wide = OPEN - this.gaze.y * 0.9;
    const shut = Math.max(b * b * (3 - 2 * b), this.held);
    // Before the mirror a wink comes again and again.
    const winks = mien?.lids?.[0] === 1 && this.posing && this.shown % 3.2 > 2.0 ? 0 : 1;
    const [l, r] = mien?.lids ?? [0, 0];
    this.lids.x += (l * winks * much - this.lids.x) * k(14);
    this.lids.y += (r * much - this.lids.y) * k(8);
    const { uBlink, uSmile, uBrows, uMouth } = this.own;
    const near = (lid: number) => mix(Math.max(-0.5, wide + Math.min(lid, 0)), 1, Math.max(shut, lid));
    uBlink.value.set(near(this.lids.x), near(this.lids.y));
    uSmile.value = this.smile * (1 - 0.25 * shut);
    const to3 = (v: Vector3, a = 0, b = 0, c = 0) => v.lerp(this.to.set(a, b, c).multiplyScalar(much), k(7));
    to3(uBrows.value, mien?.raise, mien?.worry, mien?.joy);
    to3(uMouth.value, mien?.down, mien?.pout, mien?.gape);
    this.own.uGaze.value.set(Math.sin(this.gaze.x) * Math.cos(this.gaze.y), Math.sin(this.gaze.y), Math.cos(this.gaze.x) * Math.cos(this.gaze.y));
  }
}
