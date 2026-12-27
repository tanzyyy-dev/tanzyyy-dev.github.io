import {
  BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, FrontSide, GLSL3, Group, Matrix4, Mesh, ShaderMaterial, SRGBColorSpace, Texture, Vector2, Vector3, Vector4, type IUniform, type ShaderMaterialParameters,
} from 'three';
import { clamp, mix } from '../core/director';
import { gpu } from '../core/gpu';
import { SAFE } from '../core/safe';
import { shared } from '../core/shared';
import type { Player } from '../core/player';
import type { Act } from '../world/figure';
import { PIECES } from '../core/watch';
import { PLACES, TIED, earrings, pinned, reach, specs, type Piece } from '../wear/adorn';
import type { Form, Fringe, Looks, Mien } from '../wear/me';
import { PAINT } from '../wear/paint';
import type { Tresses } from '../wear/tresses';
import { cowl, loadCowl } from './cowl';
import { Glance, turning, type Lids } from './glance';
import { mould, normals, pushed, ways, type Mould } from './mould';
import { bytes, decode } from './packed';
import { Trinkets } from './trinket';
import { carry, EYES, light, still } from './worn';

interface Data extends Lids { knots: number }

const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** How far the lids are from where the head was made: a little wider awake. */
const OPEN = -0.2;
/** One looks with a spot beside the middle of the eye: the pupils point a little outwards of what is looked at, or she would squint. */
const OUT = 0.030;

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
  private pair = new Vector2();
  /** Shape of the head, and her own hair. */
  readonly data: Record<string, ArrayLike<number>>;
  readonly locks: Tresses;
  private tresses: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  readonly tint = new Vector3(0.0100, 0.0068, 0.0054);
  private own = { uOpen: { value: 0 }, uHair: { value: this.tint }, uWide: { value: 0.0022 }, uHead: { value: this.head }, uGaze: { value: new Vector3(0, 0, 1) }, uBlink: { value: new Vector2() }, uSmile: { value: 0.1 }, uBrows: { value: new Vector3() }, uMouth: { value: new Vector3() }, uGap: { value: new Vector4(0, -0.0690, 0.0135, 0.0195) }, uCorner: { value: 0 }, uDusk: { value: 0 } };

  /** The whole head for whoever takes the hood down, or only what a hood shows. */
  static async load(whole = false, only?: readonly string[]) {
    const [raw, skin, hood] = await Promise.all([bytes(whole ? '/mimei/face/whole.bin' : '/mimei/face/small.bin'), bytes('/mimei/face/small.webp'), whole || (only && !only.includes('hood')) ? null : loadCowl()]);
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
    this.glance = new Glance(meta);
    this.data = f;
    this.locks = { knot: f.knot as Float32Array, glow: f.glow as Uint8Array, knots: meta.knots, wide: whole ? 0.0026 : 0.0022 };
    this.make = [
      (u) => this.face(f, u),
      (u) => (this.tresses = this.hair(this.locks, u)),
      (u) => this.glance.eyes(u),
      (u) => (this.lashes = this.glance.lashes(f, u)),
      (u) => this.mouth(u),
      ...(hood ? [(u: Record<string, IUniform>) => cowl(hood, u)] : []),
    ];
  }
  private glance: Glance;
  private lashes: Mesh<BufferGeometry> | null = null;
  private make: ((u: Record<string, IUniform>) => Mesh)[];

  /** Put on under the hood whose movements it shares. `only`: nothing but these pieces is made, for finding a fault. */
  wear(hood: Record<string, IUniform>, only?: readonly string[]) {
    const u = (this.shares = { ...hood, ...this.own, ...this.glance.own });
    for (const [i, make] of this.make.splice(0).entries()) {
      if (only && !only.includes(PIECES[i])) continue;
      const mesh = make(u);
      mesh.name = `face-${PIECES[i]}`;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  private shares: Record<string, IUniform> = {};
  private trinkets: Trinkets | null = null;
  private decked: Looks | null = null;
  private laid = '';
  /** Where the skin is below the hair, seen from the middle of the skull. */
  scalp: ((p: [number, number, number]) => number) | null = null;
  /** Glasses, and without a hood also what is worn at the ears and in the hair. */
  deck(l: Looks) {
    this.decked = l;
    const some = l.specs !== 'none' || (this.whole && (l.ring !== 'none' || l.pin !== 'none'));
    if (!this.group.children.length || (!some && !this.trinkets)) return;
    if (!this.trinkets) {
      this.trinkets = new Trinkets(this.shares);
      this.group.add(this.trinkets.solid, this.trinkets.glass);
    }
    this.trinkets.tone(l);
    const pin = this.whole && this.combed && this.scalp ? l.pin : 'none';
    const ring = this.whole ? l.ring : 'none';
    // Only what is pinned into the hair has to know how it is combed.
    const key = [l.specs, ring, pin, this.formed, pin === 'none' ? '' : `${l.hair} ${this.style}`].join(' ');
    if (key === this.laid) return;
    this.laid = key;
    // They are stiff: the places they rest on move with the face, and they are made anew between them.
    const { push, outline } = this.form ?? { push: null, outline: null };
    const at = (p: readonly number[]) => [...pushed(p, push)] as [number, number, number];
    const balls = this.glance.own.uBalls.value.map((b) => b.toArray() as [number, number, number]);
    // It sits on the hairstyle, not on the short locks that lie under it.
    const over = pin === 'none' ? [] : this.combed!.knot.subarray(0, (this.combed!.above ?? Infinity) * 3);
    const knot = outline ? pushed(over, outline) : over;
    const rest = {
      eyes: [balls[0], balls[1]] as [[number, number, number], [number, number, number]],
      nose: at(PLACES.nose), temple: at(PLACES.temple), ear: at(PLACES.ear), behind: at(PLACES.behind), lobe: at(PLACES.lobe),
      hair: pin === 'none' ? () => 0.09 : reach(knot, this.scalp!),
      tied: TIED[l.hair] ?? null,
    };
    const [solid, glass]: [Piece[], Piece[]] = [[], []];
    if (l.specs !== 'none') {
      const made = specs(l.specs, rest);
      solid.push(made.frame);
      glass.push(made.glass);
    }
    if (ring !== 'none') solid.push(earrings(ring, rest));
    if (pin !== 'none') solid.push(pinned(pin, rest));
    this.trinkets.put(solid, glass);
  }
  /** Counts the hairstyles that have been put on. */
  private style = 0;

  private face(f: Record<string, ArrayLike<number>>, u: Record<string, IUniform>) {
    const g = new BufferGeometry();
    g.setIndex(new BufferAttribute(f.tri as Uint32Array, 1));
    g.setAttribute('position', new BufferAttribute(Float32Array.from(f.at), 3));
    g.setAttribute('normal', new BufferAttribute(normals(f.at, f.normal, 1 / 127, null), 3));
    g.setAttribute('aShut', new BufferAttribute(Float32Array.from(f.shut), 3));
    g.setAttribute('aSmile', new BufferAttribute(Float32Array.from(f.smile), 3));
    g.setAttribute('aUv', new BufferAttribute(Float32Array.from(f.uv, (v) => v / 65535), 2));
    g.setAttribute('aTone', new BufferAttribute(Float32Array.from(f.tone, (v) => v / 255), 2));
    still(g);
    return new Mesh(g, new ShaderMaterial({
      // Without a hood the ears are seen from behind as well, and they have no other side.
      glslVersion: GLSL3, side: this.whole ? DoubleSide : FrontSide, uniforms: { ...u, uSkin: { value: this.skin } },
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        in vec3 aShut; in vec3 aSmile; in vec2 aUv; in vec2 aTone;
        in vec3 aRaise, aWorry, aJoy, aDown, aPout, aGape;
        ${turning}
        uniform float uSmile; uniform vec3 uBrows, uMouth;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec2 vUv; out vec2 vTone; out vec3 vRest; out vec3 vTurn;
        void main() {
          vRest = position; vTurn = turned(normal);
          vec3 mien = aRaise * uBrows.x + aWorry * uBrows.y + aJoy * uBrows.z + aDown * uMouth.x + aPout * uMouth.y + aGape * uMouth.z;
          vec3 p = place(lidded(position, aShut, 0.0165, 0.0185) + aSmile * uSmile + mien);
          vIn = p; vUv = aUv; vTone = aTone;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vN = mat3(modelMatrix) * turned(normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        uniform sampler2D uSkin; in vec2 vUv; in vec2 vTone; in vec3 vRest; in vec3 vTurn; uniform vec2 uBlink;
        ${PAINT}
        void main() {
          vec3 N = unit(vN) * (gl_FrontFacing ? 1.0 : -1.0), V = unit(cameraPosition - vWorld), H = unit(V + uSunDir);
          /* lashes: a dark line along the upper lid */
          vec3 albedo = texture(uSkin, vUv).rgb;
          /* The picture was a photograph's equal, and nothing else in this world is: its small contrasts are halved, its orange
             gives way to the rose and grey of the morning. Brows, lids and lips are what she is known by, and stay. */
          vec3 broad = textureLod(uSkin, vUv, 4.0).rgb;
          albedo = mix(albedo, broad, 0.42 * (1.0 - smoothstep(0.02, 0.10, abs(luma(albedo) - luma(broad)))));
          albedo = mix(vec3(luma(albedo)), albedo, 0.80) * vec3(1.0, 1.0, 1.04);
          float sheen = 0.0, metal = 0.0, wide = max(length(dFdx(vUv)), length(dFdy(vUv))) * 1024.0, grain = texture(uNoise, vUv * 9.0).b;
          lids(vUv, vRest.x > 0.0 ? uBlink.x : uBlink.y, albedo);
          if (vTone.y > -0.5 && vTone.y < 1.01) powder(vUv, albedo, mix(vec3(luma(broad)), broad, 0.80) * vec3(1.0, 1.0, 1.04));
          if (abs(vTone.y) < 1.01 && vTone.y > -0.5) brows(vUv, wide, albedo);
          if (abs(vTone.y) < 1.01 && vTone.y > -0.5) paint(vUv, wide, grain, albedo, sheen, metal, N, V);
          albedo *= mix(1.0, 0.30, smoothstep(0.35, 0.95, vTone.y));
          /* The back of the neck was never seen, and the picture is dark there. */
          float high = 0.040 * (1.0 - smoothstep(-0.072, -0.052, vRest.z)) * (1.0 - smoothstep(0.056, 0.064, abs(vRest.x)));
          float nape = vTone.y < -0.5 ? 1.0 : uOpen * (1.0 - smoothstep(-0.082, -0.062, vRest.y - high)) * (1.0 - smoothstep(-0.056, -0.022, vRest.z));
          vec3 neck = vec3(0.37, 0.222, 0.170) * uTone;
          albedo = mix(albedo, vTone.y < -0.5 ? neck : mix(max(albedo, neck), neck, 1.0 - smoothstep(-0.066, -0.040, vRest.z)), nape);
          float dew = uVeil.y * (1.0 - nape) * smoothstep(0.03, 0.09, luma(albedo));
          sheen += dew * 0.40;
          float free = vTone.y < -0.5 ? vTone.x : mix(vTone.x, 0.85, nape);
          /* The skin under the hair has the colour of the hair. */
          float hairy = uOpen * (1.0 - smoothstep(0.03, 0.16, max(albedo.r, albedo.g))) * max(smoothstep(0.050, 0.066, vRest.y), (1.0 - smoothstep(-0.070, -0.050, vRest.z)) * smoothstep(-0.086, -0.066, vRest.y));
          hairy = max(hairy, uOpen * (1.0 - step(-0.5, vTone.y)) * smoothstep(-0.016, -0.004, vRest.y));
          albedo = mix(albedo, uHair * 0.8, max(hairy, step(1.5, vTone.y)));
          /* What is seen from inside is the back of the ear: it lies in the shade of the hair. */
          albedo *= gl_FrontFacing ? 1.0 : 0.5;
          float nl = dot(N, uSunDir), sun = sunlit();
          /* Red light travels furthest inside the skin and comes out beyond the edge of the shade. */
          vec3 far = vec3(0.42, 0.27, 0.22), lit = clamp((nl + far) / (1.0 + far), 0.0, 1.0); lit *= lit * (3.0 - 2.0 * lit) * 0.35 + 0.65;
          /* Under the hood the sky is a window in front of the face, and all around it is lining. */
          vec3 F = unit(vTurn);
          float window = mix(smoothstep(-0.55, 0.85, F.z + 0.18 * F.y) * mix(0.55, 1.0, smoothstep(0.0, 0.115, vIn.z)), 1.0, uOpen);
          float day = smoothstep(0.35, 1.0, uDawn);
          vec3 E = sky(N) * mix(0.5, 1.0, free) * window * mix(1.30, 1.0, uOpen) + SUN * sun * lit * 0.92 + lampLight(vWorld, N) * 0.16 * uAmbient;
          /* What wool and red silk throw back, from below and from the sides. */
          E += (vec3(0.120, 0.066, 0.058) * (0.45 + 0.55 * day) + vec3(0.060, 0.022, 0.020) * sun) * (1.0 - uOpen) * (1.0 - 0.75 * window * (1.0 - smoothstep(-0.5, 0.3, F.y))) * mix(0.5, 1.0, free) * uAmbient;
          float rim = pow(1.0 - sat(dot(N, V)), 4.0) * free;
          vec3 c = albedo * E + SUN * sun * sat(nl) * (pow(sat(dot(N, H)), 14.0) * 0.045 + pow(sat(dot(N, H)), 48.0) * 0.022) + sky(reflect(-V, N)) * (0.012 + 0.10 * rim) * free;
          /* What has been painted on shines by itself; gold leaf gives back the sky. */
          if (sheen + metal > 0.0) {
            c += (SUN * sun * sat(nl + 0.2) * pow(sat(dot(N, H)), 46.0) * 0.16 + sky(reflect(-V, N)) * 0.045) * sheen;
            c = mix(c, c * 0.45 + albedo * (sky(reflect(-V, N)) * 1.3 + SUN * sun * (0.15 * lit + 1.5 * pow(sat(dot(N, H)), 9.0))), metal);
          }
          /* The neck has clothes round it, and its inside is nobody's to see. */
          if (!gl_FrontFacing && vRest.y < -0.055) discard;
          show(c);
        }`,
    }));
  }

  dye([r, g, b]: readonly number[]) {
    this.tint.set(r, g, b);
  }
  /** Other lashes. */
  fringe(kind: Fringe | null) {
    this.glance.fringe(kind);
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
      const n = geometry.getAttribute('position').count;
      for (const [name, by] of Object.entries(f)) {
        const [to, way] = [`a${name[0].toUpperCase()}${name.slice(1)}`, by as Float32Array];
        const own = way.subarray(0, n * 3);
        this.moods.set(to, own);
        geometry.setAttribute(to, new BufferAttribute(ways(this.data.at, own, this.form?.push), 3));
        // Behind the head come the lashes; each knot has two sides.
        const both = new Float32Array((way.length - n * 3) * 2);
        for (let i = 0; i < both.length; i++) both[i] = way[(n + Math.floor(i / 6)) * 3 + (i % 3)];
        this.lashes?.geometry.setAttribute(to, new BufferAttribute(both, 3));
      }
    }).catch((e) => {
      console.warn(e);
      this.learnt = null;
    }));
  }
  private held = 0;

  private form: Mould | null = null;
  private formed = '';
  private moods = new Map<string, Float32Array>();
  private back: { mesh: Mesh<BufferGeometry>; at: number[] } | null = null;
  private combed: Tresses | null = null;
  /** Another shape of the face. What it was made of is kept, so nothing adds up. */
  mould(measures: Form | undefined) {
    const key = JSON.stringify(measures ?? {});
    if (key === this.formed || !this.group.children.length) return;
    this.formed = key;
    const before = this.form;
    const form = (this.form = mould(measures));
    const { at, normal, shut, smile } = this.data;
    const { geometry } = this.group.children[0] as Mesh<BufferGeometry>;
    const into = (g: BufferGeometry, name: string, fn: (out: Float32Array<ArrayBuffer>) => void) => {
      const a = g.getAttribute(name) as BufferAttribute;
      fn(a.array as Float32Array<ArrayBuffer>);
      a.needsUpdate = true;
    };
    into(geometry, 'position', (out) => pushed(at, form?.push, out));
    into(geometry, 'normal', (out) => normals(at, normal, 1 / 127, form?.push, out));
    into(geometry, 'aShut', (out) => ways(at, shut, form?.push, out));
    into(geometry, 'aSmile', (out) => ways(at, smile, form?.push, out));
    for (const [name, way] of this.moods) into(geometry, name, (out) => ways(at, way, form?.push, out));
    this.glance.mould(form);
    const [middle, side] = [[0, -0.0690, 0.0135], [0.0195, -0.0690, 0.0135]].map((p) => pushed(p, form?.push));
    this.own.uGap.value.set(middle[0], middle[1], middle[2], side[0] - middle[0]);
    this.own.uCorner.value = side[1] - middle[1];
    if (form?.outline || before?.outline) {
      if (this.back) into(this.back.mesh.geometry, 'position', (out) => pushed(this.back!.at, form?.outline, out));
      if (this.tresses && this.combed) this.lay(this.combed, this.tresses.geometry);
    }
    if (this.decked) this.deck(this.decked);
  }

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
    still(g);
    const cap = new Mesh(g, face.material);
    this.back = { mesh: cap, at };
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
    this.style++;
    if (this.decked) this.deck(this.decked);
  }
  private ribbons(t: Tresses) {
    const { knot, glow, knots, wide, spread } = t;
    this.own.uWide.value = wide;
    const n = knot.length / 3;
    const info = new Float32Array(n * 8);
    const more = new Float32Array(n * 2);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = i % knots;
      for (const side of [0, 1]) {
        const v = i * 2 + side;
        info.set([side * 2 - 1, j / (knots - 1), glow[i] / 255, (((i - j) / knots) * 0.618) % 1], v * 4);
        more[v] = spread ? spread[i] : 1;
      }
      if (j < knots - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new BufferGeometry();
    g.setIndex(index);
    for (const name of ['position', 'aWay']) g.setAttribute(name, new BufferAttribute(new Float32Array(n * 6), 3));
    this.lay(t, g);
    g.setAttribute('aInfo', new BufferAttribute(info, 4));
    g.setAttribute('aSpread', new BufferAttribute(more, 1));
    return g;
  }
  /** Where the locks lie: outside of the face, however wide that is. */
  private lay(t: Tresses, g: BufferGeometry) {
    this.combed = t;
    const { knots } = t;
    const knot = this.form?.outline ? pushed(t.knot, this.form.outline) : t.knot;
    const [at, way] = ['position', 'aWay'].map((name) => g.getAttribute(name) as BufferAttribute);
    for (let i = 0; i < knot.length / 3; i++) {
      const j = i % knots;
      const [a, b] = [j ? i - 1 : i, j < knots - 1 ? i + 1 : i];
      for (let c = 0; c < 3; c++) {
        at.array[i * 6 + c] = at.array[i * 6 + 3 + c] = knot[i * 3 + c];
        way.array[i * 6 + c] = way.array[i * 6 + 3 + c] = (knot[b * 3 + c] - knot[a * 3 + c]) * 100;
      }
    }
    at.needsUpdate = way.needsUpdate = true;
  }
  private shine(u: Record<string, IUniform>): ShaderMaterialParameters {
    return {
      // The edges of single hairs are finer than a pixel: they cover a part of it.
      glslVersion: GLSL3, side: DoubleSide, uniforms: u, alphaToCoverage: gpu.samples,
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        uniform float uWide, uOpen;
        in vec3 aWay; in vec4 aInfo; in float aSpread;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec3 vT; out vec4 vInfo;
        void main() {
          /* A turn of the head runs out in long hair; it does not break off at the neck. */
          vec3 p = mix(place(position), carried(EYES + 1.06 * mix(position, NECK + turned(position - NECK), smoothstep(-0.27, -0.03, position.y))), uOpen);
          /* What hangs free is left a little behind. */
          float hang = uOpen * (1.0 - smoothstep(-0.34, -0.06, position.y));
          p += vec3(uLag.x, 0.0, min(uLag.y, 0.02)) * hang * 0.55;
          p.xz += uOpen * vec2(sin(uGait.z * 1.7 + aInfo.w * 9.0), cos(uGait.z * 1.3 + aInfo.w * 7.0)) * (0.0012 + 0.010 * uWind) * (1.0 - smoothstep(-0.30, 0.05, position.y)) * aInfo.y;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vT = unit(mat3(modelMatrix) * aWay);
          vec3 V = unit(cameraPosition - vWorld), side = cross(vT, V);
          /* A lock that points at the viewer has no side of its own: it lies flat on the head. */
          vec3 flat_ = cross(mat3(modelMatrix) * unit(position - vec3(0.0, uOpen * min(0.0, position.y + 0.02), -0.080)), V);
          side = unit(side + flat_ * (dot(side, flat_) < 0.0 ? -1.0 : 1.0) * uOpen * (1.0 - smoothstep(0.30, 0.90, length(side))) + 1e-4);
          vWorld += side * aInfo.x * uWide * aSpread * 1.25;
          /* round like a head, not flat like a ribbon */
          vN = unit(mat3(modelMatrix) * (position - vec3(0.0, uOpen * min(0.0, position.y + 0.02), -0.080)) + side * aInfo.x * 0.05);
          vIn = p; vInfo = aInfo;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        in vec3 vT; in vec4 vInfo;
        float gloss(vec3 T, vec3 V, vec3 L, float k) { float s = dot(T, unit(V + L)); return pow(sqrt(max(0.0, 1.0 - s * s)), k); }
        void main() {
          /* A lock is five strands. Each has its own length and comes to a point. */
          float across = (vInfo.x * 0.5 + 0.5) * 5.0, lane = clamp(floor(across), 0.0, 4.0), px = fwidth(across);
          float own = fract(sin(lane * 12.99 + vInfo.w * 781.3) * 437.58), other = fract(own * 57.31 + vInfo.w * 13.7);
          float outer = abs(lane - 2.0) / 2.0;
          float end = 1.0 - 0.22 * own * own - 0.06 * outer;
          float thick = (1.0 - mix(smoothstep(-0.22, 0.0, vInfo.y - end), smoothstep(-0.27, 0.0, vInfo.y - end), uOpen)) * mix(1.0, 0.45 + 0.5 * other, outer * outer);
          /* Along the brow it leaves the skin as single hairs, not as a band. */
          float bare = uOpen * smoothstep(-0.005, 0.030, vIn.z);
          /* Elsewhere too no lock begins with a straight cut: each strand has its own root. */
          float root = mix(1.0, smoothstep(0.0, 0.05 + 0.03 * other, vInfo.y - 0.09 * own), uOpen);
          thick *= mix(root, smoothstep(-0.02, 0.05 + 0.07 * own, vInfo.y), bare);
          float cover = sat((thick - abs(across - lane - 0.5) * 2.0) / max(px * 2.0, 0.05) + 0.5 * step(0.98, thick));
          /* From afar only the sum of them is seen. */
          cover = mix(cover, thick, smoothstep(0.6, 1.4, px));
          /* What lies deep is a dense mass: nothing shines through it but at its ends. */
          cover = max(cover, (1.0 - smoothstep(0.55, 0.80, vInfo.z)) * (1.0 - mix(smoothstep(0.70, 0.88, vInfo.y), smoothstep(0.60, 0.82, vInfo.y), uOpen)) * mix(root, smoothstep(0.02, 0.10, vInfo.y), bare));
          /* Seen along its length a lock is a row of hairs behind one another. */
          cover = max(cover, uOpen * root * smoothstep(0.80, 0.95, abs(dot(unit(vT), unit(cameraPosition - vWorld)))) * (1.0 - smoothstep(0.60, 0.85, vInfo.y)) * (1.0 - smoothstep(0.45, 0.80, abs(vInfo.x) - 0.3 * own)));
          float worn = texture(uNoise, vec2(vInfo.w * 7.3 + vInfo.x * 0.035, vInfo.y * 0.12 + vInfo.w)).r;
          if (cover < ${gpu.samples ? '0.04' : '0.42'}) discard;
          vec3 T = unit(vT), V = unit(cameraPosition - vWorld), N = unit(vN);
          float streak = 0.5 * worn + 0.5 * mix(own, 0.5, smoothstep(0.5, 1.3, px));
          vec3 base = uHair * (0.45 + 1.1 * streak) * mix(1.0, mix(0.62, 1.0, smoothstep(0.0, 0.22, vInfo.y)), uOpen);
          float day = sunlit(), sun = day * smoothstep(-0.25, 0.45, dot(N, uSunDir));
          /* Light hair hands the light on from one to the next: its depths are not dark. */
          float open = mix(vInfo.z, sqrt(max(vInfo.z, 0.0)), 0.75 * min(1.0, luma(uHair) * 4.0) * uOpen);
          vec3 c = base * (sky(N) + SUN * sun * 1.6) * open;
          /* Light comes back from a hair twice: white from its surface, nearer the root, and in the colour of the hair from its far side, wider and nearer the tip.
             Both run in bands round the head, and every strand moves them a little. */
          float shift = (streak - 0.5) * 0.26;
          vec3 hue = uHair / max(luma(uHair), 0.030), up = vec3(0.0, 1.0, 0.0), Ta = unit(T + N * (shift - 0.05)), Tb = unit(T + N * (shift * 1.4 + 0.16));
          vec3 above = sky(vec3(0.0, 0.5, 0.0) + V * 0.4);
          float face = smoothstep(0.10, 0.85, dot(N, V)), own_ = 0.30 + 1.0 * streak;
          c += above * (gloss(Ta, V, unit(up + N * 0.35), 46.0) * (0.030 + 0.100 * uOpen) + 0.055 * uOpen * gloss(Ta, V, N, 11.0) * face) * own_ * open;
          c += above * hue * gloss(Tb, V, unit(up + N * 0.8), 9.0) * (0.020 + 0.034 * uOpen) * own_ * open;
          c += SUN * sun * (gloss(Ta, V, uSunDir, 70.0) * 0.15 + hue * gloss(Tb, V, uSunDir, 13.0) * 0.085) * own_ * open;
          /* With the sun behind them thin ends and the outline glow. */
          float thin = sq(1.0 - sat(abs(dot(N, V)))) + 0.35 * smoothstep(0.55, 1.0, vInfo.y);
          c += SUN * day * hue * pow(sat(dot(-V, uSunDir)), 3.0) * thin * open * open * (0.12 + 0.55 * min(luma(uHair) * 6.0, 1.0)) * (0.5 + streak) * uOpen;
          show(c);
          outColor.a = cover;
        }`,
    };
  }

  /** What is behind the lips when they part. */
  private mouth(u: Record<string, IUniform>) {
    return new Mesh(new CircleGeometry(1, 20), new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        uniform vec3 uMouth; uniform float uCorner; uniform vec4 uGap;   /* where the lips meet, and half the width behind them */
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec2 vAt;
        void main() {
          vAt = position.xy;
          vec3 p = place(uGap.xyz + vec3(position.x * uGap.w, uCorner * position.x * position.x - 0.004 * uMouth.z + position.y * (0.003 + 0.007 * uMouth.z), -0.006 * position.x * position.x));
          vIn = p; vWorld = (modelMatrix * vec4(p, 1.0)).xyz; vN = mat3(modelMatrix) * turned(vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        uniform vec3 uMouth; in vec2 vAt;
        void main() {
          vec3 c = vec3(0.050, 0.010, 0.010) * (0.4 + 0.6 * (1.0 - smoothstep(-0.8, 0.6, vAt.y)));
          show(c * (sky(unit(vN)) + SUN * sunlit() * 0.25));
        }`,
    }));
  }

  low: Matrix4 | null = null;
  private up = new Matrix4();
  private part: Act | null = null;
  act(part: Act | null) {
    // She is found as the scene begins, without having to get there.
    if (part && !this.part) this.head.set(0, -part.nod);
    this.part = part;
    this.own.uDusk.value = part?.veil ?? 0;
  }

  update(dt: number, time: number, p: Player, eye: Vector3) {
    const { part } = this;
    // Whoever comes round to the front and is near is looked at, and after a moment smiled at; but nobody is stared at.
    const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
    const { to, low: trunk } = this;
    /** Angles to a place, seen from the eyes: to the side, up. */
    const way = () => {
      const [x, z] = [to.x - p.x, to.z - p.z];
      to.set(x * c - z * s, to.y - p.y, x * s + z * c);
      // Whoever kneels sees everything from where her head is now.
      if (trunk) to.applyMatrix4(this.up.copy(trunk).invert()).z -= EYES.z;
      to.y -= EYES.y;
      return [Math.atan2(to.x, to.z), Math.atan2(to.y, Math.hypot(to.x, to.z)), to.length()];
    };
    to.copy(eye);
    const viewer = way();
    const sees = p.speed < 0.6 && viewer[2] < 11 && Math.abs(viewer[0]) < 1.25;
    this.met = sees && Math.abs(viewer[0]) < 0.9 ? Math.min(3, this.met + dt) : Math.max(0, this.met - dt * 2);

    this.turn -= dt;
    if (this.turn < 0 || (sees && !this.saw)) {
      // Eye contact lasts for some breaths; then the eyes rest elsewhere for a while.
      const before = this.look;
      this.look = trunk && (before !== 'dog' || Math.random() < 0.75) ? 'dog' : sees && (before !== 'viewer' || !this.saw) ? 'viewer' : p.speed < 0.6 && Math.random() < 0.55 ? 'dog' : 'far';
      this.turn = this.look === 'viewer' ? 4 + Math.random() * 4 : 1.8 + Math.random() * 2;
      this.aside = (Math.random() < 0.5 ? -1 : 1) * (0.16 + 0.16 * Math.random());
      if (before !== this.look && Math.random() < 0.6) this.next = Math.min(this.next, 0.05);
    }
    this.saw = sees;
    if (p.speed >= 0.6) this.look = 'far';
    // Before the mirror she looks at herself.
    if (this.posing && sees) this.look = 'viewer';
    if (part) [this.look, this.aside, this.turn] = [part.meet > 0.3 ? 'viewer' : 'far', 0, 1];
    const drift = Math.sin(time * 0.37) * 0.05 + Math.sin(time * 0.83 + 1) * 0.03;
    let [round, up] = this.look === 'viewer' ? viewer : [this.aside + drift, 0];
    if (this.look === 'dog') {
      const pup = shared.uPup.value;
      to.set(pup.x, pup.y + 0.35, pup.z);
      const dog = way();
      if (dog[2] < 5 && (trunk || Math.abs(dog[0]) < 1.1)) [round, up] = dog;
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
    let [hx, hy] = [this.posing ? clamp(round * 0.80, -0.55, 0.55) : clamp(round * 0.62, -0.34, 0.34), clamp(up * (trunk ? 0.86 : 0.72) + much * (mien?.nod ?? 0), trunk ? -0.62 : -0.24, 0.20)];
    if (part) [hx, hy] = [hx * 0.35 * part.meet, -part.nod];
    this.trinkets?.swing(dt, this.head, this.shares.uLag.value as Vector2);
    this.head.x += (hx + Math.sin(time * 0.61) * 0.012 + Math.sin(time * 0.29 + 2) * 0.014 - this.head.x) * k(2.4);
    this.head.y += (hy + Math.sin(time * 1.5 - 0.6) * 0.007 + Math.sin(time * 0.43) * 0.010 - this.head.y) * k(2.2);
    // Eyes are never quite still.
    this.jump -= dt;
    if (this.jump < 0) {
      this.jump = 0.35 + Math.random() * 1.1;
      this.dart.set((Math.random() - 0.5) * 0.045, (Math.random() - 0.5) * 0.022);
    }
    // Each eye finds its own way to whoever is looked at, from where the head has carried it.
    const { uAim } = this.glance.own;
    const calm = this.posing ? 0.3 : 1;
    let [aside, above] = [round - this.head.x, up - this.head.y];
    if (this.look === 'viewer' && p.speed < 0.6) {
      to.copy(eye);
      way();
      const ways = this.glance.ways(to.x / 1.06, to.y / 1.06, (to.z - (trunk ? 0 : EYES.z)) / 1.06, this.head);
      [aside, above] = [(ways[0][0] + ways[1][0]) / 2, (ways[0][1] + ways[1][1]) / 2];
      uAim.value.forEach((v, i) => v.lerp(this.pair.set(ways[i][0] - aside + (i ? -OUT : OUT), ways[i][1] - above), k(10)));
    } else uAim.value.forEach((v) => v.multiplyScalar(1 - k(6)));
    // Heavy lids over eyes that look up from below are uncanny: with them the eyes are cast down.
    above = mix(clamp(above, -0.20, 0.05), mien?.cast ?? above, mien?.cast ? much : 0);
    this.gaze.x += (clamp(aside, -0.34, 0.34) + this.dart.x * calm - this.gaze.x) * k(22);
    this.gaze.y += (above + this.dart.y * calm - this.gaze.y) * k(mien?.cast ? 7 : 22);

    // A smile comes slowly, is full for a moment and then stays as a trace.
    this.fresh += ((warm > 0.5 ? 0 : 1) - this.fresh) * k(warm > 0.5 ? 0.35 : 0.8);
    const glad = this.look === 'dog' ? 0.52 : mix(0.28, 0.5 + 0.28 * this.fresh, warm);
    this.smile += (mix(glad, mien?.smile ?? 0, much) + 0.05 * Math.sin(time * 0.47) - this.smile) * k(1.5);
    if (part) this.smile = 0.1 + 0.72 * part.smile;

    this.next -= dt;
    if (this.next < 0) {
      this.next = Math.random() < 0.14 ? 0.42 : 2 + Math.random() * 4.2;
      this.shut = 0;
    }
    // Whoever is about to nod off blinks slowly.
    const heavy = (mien?.heavy ?? 0) * much;
    this.shut = Math.min(1, this.shut + dt / (0.32 + 1.1 * heavy));
    const b = part ? 0 : this.shut < 0.3 ? this.shut / 0.3 : 1 - (this.shut - 0.3) / 0.7;
    this.resting -= dt;
    this.held = part ? 1 - part.open : this.held + ((this.resting > 0 ? 1 : 0) - this.held) * k(5);
    // The lids go with the eyes: up with them and down with them.
    const wide = OPEN - (this.form?.eye.open ?? 0) - this.gaze.y * 0.9;
    const shut = Math.max(b * b * (3 - 2 * b), this.held);
    // Before the mirror a wink comes again and again.
    const winks = mien?.lids?.[0] === 1 && this.posing && this.shown % 3.2 > 2.0 ? 0 : 1;
    const [l, r] = mien?.lids ?? [0, 0];
    const sink = heavy * 0.09 * Math.sin(time * 0.9);
    this.lids.x += ((l * winks + sink) * much - this.lids.x) * k(l === 1 ? 14 : 6);
    this.lids.y += ((r + sink) * much - this.lids.y) * k(6);
    const { uBlink, uSmile, uBrows, uMouth } = this.own;
    const near = (lid: number) => mix(Math.max(-0.5, wide + Math.min(lid, 0)), 1, Math.max(shut, lid));
    uBlink.value.set(near(this.lids.x), near(this.lids.y));
    uSmile.value = this.smile * (1 - 0.25 * shut);
    this.glance.set(uBlink.value.x, uBlink.value.y, uSmile.value);
    const to3 = (v: Vector3, a = 0, b = 0, c = 0) => v.lerp(this.to.set(a, b, c).multiplyScalar(much), k(7));
    to3(uBrows.value, mien?.raise, mien?.worry, mien?.joy);
    to3(uMouth.value, mien?.down, mien?.pout, mien?.gape);
    // Under closing lids the eyes sink as well.
    const low = this.gaze.y - 0.14 * shut;
    this.own.uGaze.value.set(Math.sin(this.gaze.x) * Math.cos(low), Math.sin(low), Math.cos(this.gaze.x) * Math.cos(low));
  }
}
