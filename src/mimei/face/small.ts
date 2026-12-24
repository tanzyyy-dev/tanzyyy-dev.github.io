import {
  BufferAttribute, BufferGeometry, DoubleSide, GLSL3, Group, Mesh, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture, Vector2, Vector3, type IUniform, type ShaderMaterialParameters,
} from 'three';
import { clamp, mix } from '../core/director';
import { GLSL } from '../core/shared';
import type { Player } from '../core/player';
import { shape } from '../world/figure';
import { PAINT } from '../wear/paint';
import type { Tresses } from '../wear/tresses';
import { bytes, decode } from './packed';

/** Where the eyes are in the figure; a little further out of the hood than in the finale, so that one sees them from the side as well. */
export const EYES = new Vector3(0, 1.538, 0.066);

const carry = /* glsl */ `
  #define PI 3.14159265359
  ${shape}
  uniform vec2 uHead;   /* where the head turns to inside the hood, in radians: to the side, up */
  const vec3 EYES = vec3(${EYES.toArray().map((v) => v.toFixed(3)).join(', ')});
  const vec3 NECK = vec3(0.0, -0.100, -0.055);
  vec3 turned(vec3 v) {
    float c = cos(uHead.y), s = sin(uHead.y); v = vec3(v.x, v.y * c + v.z * s, v.z * c - v.y * s);
    c = cos(uHead.x); s = sin(uHead.x); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
  }
  /* A place on the head, in metres from the middle between the eyes. Below the jaw the neck stays where it is. */
  vec3 place(vec3 p) { return carried(EYES + 1.06 * mix(p, NECK + turned(p - NECK), smoothstep(-0.150, -0.095, p.y))); }
`;
const light = /* glsl */ `
  ${GLSL}
  uniform float uAmbient; uniform float uShow; uniform vec3 uSunIn;
  /* 1: the hood is down, and nothing keeps the light away. */
  uniform float uOpen; uniform vec3 uHair;
  in vec3 vWorld; in vec3 vN; in vec3 vIn; out vec4 outColor;
  void dissolve() { if (uShow < 0.999 && hash12(floor(gl_FragCoord.xy)) > uShow) discard; }
  /* The sun comes in through the opening of the hood only, and so does most of the sky. */
  float sunlit() {
    vec2 h = (vIn.xy + uSunIn.xy * ((0.165 - vIn.z) / max(uSunIn.z, 0.02)) - vec2(0.0, 1.518)) / vec2(0.116, 0.136);
    return mix(smoothstep(1.14, 0.84, length(h)) * smoothstep(0.02, 0.14, uSunIn.z), 1.0, uOpen) * uAmbient;
  }
  vec3 sky(vec3 n) {
    vec3 c = atmosphere(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.5 * n.y) * 0.40 + atmosphere(normalize(vec3(n.x, 0.04, n.z) + 1e-4)) * 0.45 * (1.0 - 0.4 * abs(n.y));
    return c * mix(0.42, 1.0, max(uOpen, smoothstep(-0.03, 0.14, vIn.z))) * uAmbient;
  }
  const vec3 SUN = vec3(0.53, 0.395, 0.275);
  void show(vec3 c) { outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0); }
`;

interface Data { balls: number[][]; knots: number }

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
  private next = 2;
  private shut = 1;
  private to = new Vector3();
  /** Shape of the head, and her own hair. */
  readonly data: Record<string, ArrayLike<number>>;
  readonly locks: Tresses;
  private tresses: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  readonly tint = new Vector3(0.0100, 0.0068, 0.0054);
  private own = { uOpen: { value: 0 }, uHair: { value: this.tint }, uWide: { value: 0.0022 }, uHead: { value: this.head }, uGaze: { value: new Vector3(0, 0, 1) }, uBlink: { value: 0 }, uSmile: { value: 0.1 } };

  /** The whole head for whoever takes the hood down, or only what a hood shows. */
  static async load(whole = false) {
    const [raw, skin] = await Promise.all([bytes(whole ? '/mimei/face/whole.bin' : '/mimei/face/small.bin'), bytes('/mimei/face/small.webp')]);
    const picture = new Texture(await createImageBitmap(new Blob([skin], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    picture.flipY = false;
    picture.colorSpace = SRGBColorSpace;
    picture.anisotropy = 4;
    picture.needsUpdate = true;
    return new Small(raw, picture, whole);
  }

  private constructor(raw: ArrayBuffer, private skin: Texture, whole: boolean) {
    const { meta, f } = decode<Data>(raw);
    this.own.uOpen.value = whole ? 1 : 0;
    this.data = f;
    this.locks = { knot: f.knot as Float32Array, glow: f.glow as Uint8Array, knots: meta.knots, wide: whole ? 0.0026 : 0.0022 };
    this.make = [
      (u) => this.face(f, u),
      (u) => (this.tresses = this.hair(this.locks, u)),
      (u) => this.eyes(meta.balls, u),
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
        uniform float uBlink; uniform float uSmile;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec2 vUv; out vec2 vTone; out vec3 vRest;
        void main() {
          vRest = position;
          vec3 p = place(position + aShut * uBlink + aSmile * uSmile);
          vIn = p; vUv = aUv; vTone = aTone;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vN = mat3(modelMatrix) * turned(normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${light}
        uniform sampler2D uSkin; in vec2 vUv; in vec2 vTone; in vec3 vRest; uniform float uBlink;
        ${PAINT}
        void main() {
          dissolve();
          vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), H = normalize(V + uSunDir);
          /* lashes: a dark line along the upper lid */
          vec3 albedo = texture(uSkin, vUv).rgb;
          float sheen = 0.0, metal = 0.0;
          lids(vUv, uBlink, albedo);
          if (abs(vTone.y) < 1.01 && vTone.y > -0.5) paint(vUv, albedo, sheen, metal, N, V);
          albedo *= mix(1.0, 0.10, smoothstep(0.25, 0.80, vTone.y));
          /* The back of the neck was never seen, and the picture is dark there. */
          float nape = vTone.y < -0.5 ? 1.0 : uOpen * smoothstep(-0.062, -0.082, vRest.y) * smoothstep(-0.022, -0.056, vRest.z);
          albedo = mix(albedo, vTone.y < -0.5 ? vec3(0.37, 0.222, 0.170) : max(albedo, vec3(0.37, 0.222, 0.170)), nape);
          float free = mix(vTone.x, 0.85, nape);
          /* The skin under the hair has the colour of the hair. */
          float hairy = uOpen * smoothstep(0.16, 0.03, max(albedo.r, albedo.g)) * max(smoothstep(0.050, 0.066, vRest.y), smoothstep(-0.050, -0.070, vRest.z) * smoothstep(-0.086, -0.066, vRest.y));
          albedo = mix(albedo, uHair * 0.8, max(hairy, step(1.5, vTone.y)));
          float nl = dot(N, uSunDir), sun = sunlit();
          /* Red light travels furthest inside the skin and comes out beyond the edge of the shade. */
          vec3 far = vec3(0.26, 0.11, 0.07), lit = clamp((nl + far) / (1.0 + far), 0.0, 1.0);
          vec3 E = sky(N) * free + SUN * sun * lit + lampLight(vWorld, N) * 0.16 * uAmbient;
          /* what the red lining throws back from the sides */
          E += vec3(0.045, 0.007, 0.005) * (1.0 - uOpen) * smoothstep(0.2, 1.0, abs(vN.x)) * (0.3 + sun);
          float rim = pow(1.0 - sat(dot(N, V)), 4.0) * free;
          vec3 c = albedo * E + SUN * sun * sat(nl) * (pow(sat(dot(N, H)), 18.0) * 0.050 + pow(sat(dot(N, H)), 60.0) * 0.045) + sky(reflect(-V, N)) * (0.012 + 0.10 * rim) * free;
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
        uniform vec3 uGaze; uniform float uBlink; in vec3 vL;
        void main() {
          dissolve();
          vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), L = normalize(vL);
          float a = acos(clamp(dot(L, uGaze), -1.0, 1.0)), soft = fwidth(a) + 0.02;
          vec3 iris = mix(vec3(0.026, 0.0135, 0.0095), vec3(0.008, 0.005, 0.0045), smoothstep(0.24, 0.41, a));
          iris = mix(vec3(0.0025), iris, smoothstep(0.17 - soft, 0.17 + soft, a));
          vec3 c = mix(iris, vec3(0.60, 0.545, 0.52), smoothstep(0.425 - soft, 0.425 + soft, a));
          /* the upper lid throws its shade on the ball */
          float shade = mix(1.0, 0.28, smoothstep(0.02, 0.36, L.y)) * mix(1.0, 0.55, smoothstep(0.45, 0.85, abs(L.x)));
          float sun = sunlit() * smoothstep(0.34, 0.12, L.y);
          c *= (sky(N) * 0.75 + SUN * sun * sat(dot(N, uSunDir) + 0.1) * 0.7) * shade;
          c += (SUN * (0.25 + sun) * pow(sat(dot(N, normalize(V + uSunDir + vec3(0.0, 0.42, 0.0)))), 260.0) * 1.6) * uAmbient * smoothstep(0.55, 0.40, a);
          show(c);
        }`,
    }));
  }

  update(dt: number, time: number, p: Player, eye: Vector3) {
    // Whoever comes round to the front and is near is looked at, and after a moment smiled at.
    const { to } = this;
    to.set(eye.x - p.x, eye.y - p.y - EYES.y, eye.z - p.z);
    const far = to.length();
    const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
    const [x, z] = [to.x * c - to.z * s, to.x * s + to.z * c];
    const round = Math.atan2(x, z);
    const up = Math.atan2(to.y, Math.hypot(x, z));
    const sees = p.speed < 0.6 && far < 11 && Math.abs(round) < 1.25;
    this.met = sees && Math.abs(round) < 0.9 ? Math.min(3, this.met + dt) : Math.max(0, this.met - dt * 2);
    const k = (rate: number) => 1 - Math.exp(-dt * rate);
    const wander = Math.sin(time * 0.37) * 0.05 + Math.sin(time * 0.83 + 1) * 0.03;
    this.head.x += ((sees ? clamp(round * 0.38, -0.3, 0.3) : wander) - this.head.x) * k(sees ? 3 : 1.6);
    this.head.y += ((sees ? clamp(up * 0.35, -0.12, 0.12) : 0.01) - this.head.y) * k(3);
    this.gaze.x += ((sees ? clamp(round - this.head.x, -0.5, 0.5) : wander * 1.6) - this.gaze.x) * k(14);
    this.gaze.y += ((sees ? clamp(up - this.head.y, -0.22, 0.26) : -0.03) - this.gaze.y) * k(14);
    this.smile += (mix(0.1, 0.72, clamp((this.met - 0.7) / 0.8)) - this.smile) * k(1.8);
    this.next -= dt;
    if (this.next < 0) {
      this.next = 2.2 + Math.random() * 4;
      this.shut = 0;
    }
    this.shut = Math.min(1, this.shut + dt / 0.34);
    const b = this.shut < 0.3 ? this.shut / 0.3 : 1 - (this.shut - 0.3) / 0.7;
    this.resting -= dt;
    this.held += ((this.resting > 0 ? 1 : 0) - this.held) * k(7);
    this.own.uBlink.value = Math.max(0.08 + 0.92 * b * b * (3 - 2 * b), this.held);
    this.own.uSmile.value = this.smile;
    this.own.uGaze.value.set(Math.sin(this.gaze.x) * Math.cos(this.gaze.y), Math.sin(this.gaze.y), Math.cos(this.gaze.x) * Math.cos(this.gaze.y));
  }
}
