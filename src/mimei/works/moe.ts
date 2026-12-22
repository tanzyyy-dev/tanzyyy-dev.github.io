import {
  AdditiveBlending, BufferAttribute, CylinderGeometry, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, ShaderMaterial, Sphere, Vector3,
} from 'three';
import type { View } from '../core/rig';
import type { Playing } from '../core/sound';
import type { Save } from '../core/state';
import { clamp, ease } from '../core/director';
import { GLSL, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { mulberry } from '../world/kit';
import { OPEN_AIR } from '../world/loose';
import { MOE, onAxis } from '../world/plan';
import { CROWN, Tree } from './tree';
import { Work } from './work';

const K = 6;
const BED = MOE.y + 0.09;
/** The tree wakes when it has this share of its segments and stands this high. */
const NEED = 0.3;
const TALL = 3.4;
const SCALE = [0, 2, 3, 7, 8];
/** Glass rings on for seconds, so it only gets notes that can hang in the air together. */
const GLASS = [69, 74, 77, 81, 86, 88, 93];

/** Everything that hangs on the tree moves with it. */
const sway = /* glsl */ `
/* Wind needs both flow and time; without them the tree stands like a drawing. */
vec3 sway(vec3 p) {
  float h = max(0.0, p.y - 0.6) / 6.0;
  float t = uFlowTime;
  vec3 w = vec3(sin(t * 0.83 + p.x * 0.5 + p.y * 0.35), 0.35 * sin(t * 1.3 + p.x * 0.9 + p.z), cos(t * 0.67 + p.z * 0.6 + p.y * 0.3));
  w += 0.45 * vec3(sin(t * 2.3 + p.z * 2.1), 0.0, sin(t * 2.7 + p.x * 1.9));
  return p + w * h * h * (0.03 + 0.10 * uFlow);
}`;
/** Frame that carries +y onto d without twisting along a gently curving branch. */
const frame = /* glsl */ `
void frame(vec3 d, out vec3 u, out vec3 v) {
  float k = 1.0 / (1.0 + max(d.y, -0.96));
  u = vec3(1.0 - d.x * d.x * k, -d.x, -d.x * d.z * k);
  v = vec3(-d.x * d.z * k, -d.z, 1.0 - d.z * d.z * k);
}`;

/** One blossom cluster: every vertex is (along the petal, across it, petal number). */
function blossoms(flowers: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  const outline = [[0, 0], [0.52, -0.40], [0.52, 0.40], [0.98, -0.23], [0.98, 0.23], [0.85, 0]];
  for (let p = 0; p < flowers * 5; p++) {
    const o = pos.length / 3;
    for (const [a, b] of outline) pos.push(a, b, p);
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 5, o + 1, o + 5, o + 3, o + 2, o + 4, o + 5);
  }
  return { pos: new Float32Array(pos), idx };
}

/**
 * 6. The tree that follows the light.
 *
 * A seed in a roofless court. Whatever the visitor lights, the tree reaches
 * for; walking round it moves the light into its depth. When it is tall enough
 * it blossoms, and from then on things grow where the visitor has walked.
 */
export class Moe extends Work {
  readonly k = K;
  pace = 2.8;
  glow = 1.5;
  framing = { distance: 6.6, pitch: 0.03, rise: 2.3, fov: 52 };
  hue: [number, number, number] = [1, 0.86, 0.88];
  tree: Tree;
  private centre: Vector3;
  private view: View = { eye: new Vector3(), at: new Vector3(), fov: 57 };
  private bearing = NaN;
  private closing = false;
  /** Seconds since the first blossom opened. */
  private bloom = -1;
  private flowered = 0;
  private sites = 0;
  private readonly most: number;
  private wood: { from: InstancedBufferAttribute; to: InstancedBufferAttribute; d0: InstancedBufferAttribute; d1: InstancedBufferAttribute; r: InstancedBufferAttribute };
  private geometries: InstancedBufferGeometry[] = [];
  private shown = 0;
  private restless = 0;
  private lastNote = 0;
  private creak: Playing | null = null;
  private rustle: Playing | null = null;
  private sap = 0;
  private site: InstancedBufferAttribute;
  private face: InstancedBufferAttribute;
  private flowers: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private fall: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private fallFrom: InstancedBufferAttribute;
  private rnd = mulberry(909);
  private own = uniforms({
    uBloom: { value: -1 },
    uHeart: { value: new Vector3(0, 3, 0) },
    uReach: { value: 1 },
    uAim: { value: 0 },
  });

  constructor(s: Stage) {
    super(s);
    const { mobile } = s.quality;
    this.tree = new Tree(mobile ? 2200 : 3400);
    this.most = mobile ? 1500 : 3000;
    const [cx, cz] = onAxis(K, 0, MOE.z);
    this.centre = new Vector3(cx, BED, cz);
    this.group.position.copy(this.centre);
    const n = this.tree.max;
    const store = (size: number, count = n) => new InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    const bounds = new Sphere(new Vector3(0, 3.6, 0), 7.5);

    // Wood: one tapering tube per segment.
    this.wood = { from: store(4), to: store(4), d0: store(3), d1: store(3), r: store(2) };
    const tube = new CylinderGeometry(1, 1, 1, mobile ? 6 : 9, 1, true);
    const wood = new InstancedBufferGeometry();
    wood.index = tube.index;
    wood.setAttribute('position', tube.getAttribute('position'));
    wood.setAttribute('aFrom', this.wood.from);
    wood.setAttribute('aTo', this.wood.to);
    wood.setAttribute('aD0', this.wood.d0);
    wood.setAttribute('aD1', this.wood.d1);
    wood.setAttribute('aR', this.wood.r);
    wood.boundingSphere = bounds;
    const bark = new Mesh(wood, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own,
      vertexShader: /* glsl */ `
        ${GLSL}
        ${sway}
        ${frame}
        in vec4 aFrom, aTo; in vec3 aD0, aD1; in vec2 aR;
        uniform float uAim;
        out vec3 vWorld, vN; out vec2 vUv; out float vR;
        void main() {
          float t = position.y + 0.5;
          float grown = clamp((uTime - aTo.w) / 0.16, 0.0, 1.0);
          vec3 axis = normalize(mix(aD0, aD1, t));
          vec3 u, v; frame(axis, u, v);
          float r = mix(aR.x, mix(aR.x * 0.6, aR.y, grown), t);
          vec3 n = u * position.x + v * position.z;
          vec3 p = mix(aFrom.xyz, mix(aFrom.xyz, aTo.xyz, grown), t);
          /* The finest twigs lean towards the light in the visitor's hand. */
          vec3 l = (inverse(modelMatrix) * vec4(uLamp, 1.0)).xyz - p;
          float near = smoothstep(2.6, 0.2, length(l)) * smoothstep(0.03, 0.004, r) * uAim;
          p = sway(p + normalize(l + 1e-4) * near * 0.07) + n * r;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz; vN = n; vR = r;
          vUv = vec2(atan(position.x, position.z) * max(r, 0.02) * 6.0, aFrom.w + t * 0.125);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        uniform vec3 uLocal[16];
        in vec3 vWorld, vN; in vec2 vUv; in float vR; out vec4 outColor;
        void main() {
          vec3 N = normalize(vN);
          vec3 V = normalize(cameraPosition - vWorld);
          /* Bark: rings across, cracks along, only where the wood is old. */
          float old = smoothstep(0.02, 0.09, vR);
          vec4 a = texture(uNoise, vec2(vUv.x * 0.9, vUv.y * 0.32));
          vec4 b = texture(uNoise, vec2(vUv.x * 0.35, vUv.y * 2.1));
          vec3 T = normalize(cross(vec3(0.03, 1.0, 0.02), N));
          vec3 n = normalize(N - (T * (a.r - 0.5) * 1.5 + vec3(0.0, 1.0, 0.0) * (b.g - 0.5) * 0.7) * old);
          vec3 albedo = mix(vec3(0.150, 0.118, 0.105), vec3(0.120, 0.106, 0.098), old);
          albedo *= 0.65 + 0.8 * mix(0.5, a.b, old) ;
          albedo = mix(albedo, vec3(0.080, 0.112, 0.056), uLife * old * 0.8 * smoothstep(0.5, 0.8, texture(uNoise, vUv * vec2(0.5, 0.35)).b + 0.3 * n.y));
          float low = smoothstep(0.0, 3.4, vWorld.y - 1.1);
          vec3 E = openSky(n) * mix(0.42, 0.9, low) + openSun(n) * smoothstep(1.5, 5.5, vWorld.y);
          E += lampLight(vWorld, n) + uLocal[7] * 0.8;
          vec3 c = albedo * E;
          c += atmosphere(vec3(0.0, 0.05, -1.0)) * 0.10 * pow(1.0 - sat(dot(N, V)), 3.0) * low;
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));

    // A spark on every fresh tip.
    const quad = new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
    const tips = new InstancedBufferGeometry();
    tips.setAttribute('position', quad);
    tips.setIndex([0, 1, 2, 0, 2, 3]);
    tips.setAttribute('aTo', this.wood.to);
    tips.boundingSphere = bounds;
    const spark = new Mesh(tips, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        ${GLSL}
        ${sway}
        in vec4 aTo; out vec2 vQ; out float vA; out vec3 vWorld;
        void main() {
          float age = uTime - aTo.w;
          vA = smoothstep(0.0, 0.1, age) * exp(-age * 1.9);
          vec4 w = modelMatrix * vec4(sway(aTo.xyz), 1.0);
          vWorld = w.xyz; vQ = position.xy;
          vec4 p = viewMatrix * w;
          p.xy += position.xy * (0.03 + 0.05 * vA);
          gl_Position = vA > 0.004 ? projectionMatrix * p : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec2 vQ; in float vA; in vec3 vWorld; out vec4 outColor;
        void main() {
          float d = length(vQ);
          float g = smoothstep(0.28, 0.0, d) * 2.4 + pow(max(0.0, 1.0 - d), 3.0) * 0.5;
          outColor = vec4(develop(vec3(1.0, 0.90, 0.70) * g * vA, vWorld), 1.0);
        }`,
    }));
    spark.renderOrder = 7;

    // Blossom.
    const { pos, idx } = blossoms(mobile ? 2 : 4);
    this.site = store(4, this.most);
    this.face = store(4, this.most);
    const cluster = new InstancedBufferGeometry();
    cluster.setAttribute('position', new BufferAttribute(pos, 3));
    cluster.setIndex(idx);
    cluster.setAttribute('aSite', this.site);
    cluster.setAttribute('aFace', this.face);
    cluster.instanceCount = 0;
    cluster.boundingSphere = bounds;
    const petalLight = /* glsl */ `
      ${OPEN_AIR}
      uniform vec3 uLocal[16]; uniform vec3 uHeart; uniform float uReach;
      vec3 petal(vec3 world, vec3 local, vec3 n, float along, float tone) {
        vec3 V = normalize(cameraPosition - world);
        if (dot(n, V) < 0.0) n = -n;
        vec3 away = local - uHeart;
        vec3 crown = normalize(away + 1e-4);
        float deep = smoothstep(0.15, 1.0, length(away) / uReach);
        vec3 m = normalize(n * 0.55 + crown * 0.8);
        vec3 E = openSky(m) * mix(0.36, 1.0, deep) * 0.9;
        /* Petals are thin: sun and lamp also shine through them. */
        E += (openSun(m) * 0.7 + openSun(-m) * 0.35) * mix(0.35, 1.0, deep) * smoothstep(1.5, 5.0, world.y);
        E += lampLight(world, m) * 0.7 + lampLight(world, -m) * 0.4 + uLocal[7] * 0.55;
        vec3 albedo = mix(vec3(0.80, 0.36, 0.46), vec3(0.90, 0.745, 0.785), smoothstep(0.02, 0.55, along)) * tone;
        return albedo * E;
      }`;
    this.flowers = new Mesh(cluster, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own, side: DoubleSide,
      vertexShader: /* glsl */ `
        ${GLSL}
        ${sway}
        ${frame}
        in vec4 aSite, aFace; /* place, size; facing, moment of opening */
        uniform float uBloom;
        out vec3 vWorld, vLocal, vN; out vec2 vInfo;
        void main() {
          float open = smoothstep(0.0, 1.7, uBloom - aFace.w);
          float flower = floor(position.z / 5.0);
          float number = mod(position.z, 5.0);
          vec3 h = hash31(aSite.x * 91.7 + aSite.z * 47.3 + flower * 7.7) - 0.5;
          vec3 axis = normalize(aFace.xyz + h * 1.5);
          vec3 u, v; frame(axis, u, v);
          float turn = (number + h.x) * 1.25663706;
          vec3 out1 = u * cos(turn) + v * sin(turn);
          vec3 side = cross(axis, out1);
          float size = aSite.w * (0.8 + 0.5 * (h.y + 0.5)) * mix(0.35, 1.0, open);
          /* A bud holds its petals up; an open flower lays them down. */
          float lift = mix(1.38, 0.34 + 0.22 * h.z, open);
          vec3 along = out1 * cos(lift) + axis * sin(lift);
          vec3 bent = along - axis * position.x * 0.30 * open;
          vec3 p = aSite.xyz + h * vec3(0.17, 0.13, 0.17) * step(0.5, flower + 0.5) * (flower > 0.0 ? 1.0 : 0.35);
          p += (bent * position.x + side * position.y * mix(0.45, 1.0, open)) * size;
          vLocal = p;
          vN = normalize(axis * cos(lift) - out1 * sin(lift) + side * position.y * 0.6);
          vec4 w = modelMatrix * vec4(sway(p), 1.0);
          vWorld = w.xyz;
          vInfo = vec2(position.x, 0.88 + 0.24 * (h.z + 0.5));
          gl_Position = open > 0.0 ? projectionMatrix * viewMatrix * w : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${petalLight}
        in vec3 vWorld, vLocal, vN; in vec2 vInfo; out vec4 outColor;
        void main() {
          vec3 c = petal(vWorld, vLocal, normalize(vN), vInfo.x, vInfo.y);
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));

    // Falling petals. While time sleeps they simply hang there.
    const drops = mobile ? 260 : 640;
    this.fallFrom = store(4, drops);
    const loose = new InstancedBufferGeometry();
    loose.setAttribute('position', quad);
    loose.setIndex([0, 1, 2, 0, 2, 3]);
    loose.setAttribute('aFrom', this.fallFrom);
    loose.boundingSphere = new Sphere(new Vector3(0, 3, 0), 12);
    this.fall = new Mesh(loose, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own, side: DoubleSide,
      vertexShader: /* glsl */ `
        ${GLSL}
        in vec4 aFrom; uniform float uBloom;
        out vec3 vWorld, vLocal, vN; out vec2 vQ; out float vTone;
        void main() {
          vec3 h = hash31(aFrom.w * 517.0);
          float cycle = 15.0 + 9.0 * h.x;
          float t = mod(uFlowTime + aFrom.w * 97.0, cycle);
          float speed = 0.42 + 0.22 * h.y;
          float drop = speed * t;
          float height = aFrom.y - drop;
          float ground = length(aFrom.xz) < 4.6 ? 0.05 : -0.07;
          float landed = step(height, ground + 0.02);
          float air = min(t, (aFrom.y - ground) / speed);
          vec3 p = vec3(aFrom.x, max(height, ground + 0.015), aFrom.z);
          p.x += sin(air * 1.1 + h.z * 6.3) * 0.34 + air * (0.05 + 0.20 * uFlow);
          p.z += cos(air * 0.9 + h.x * 6.3) * 0.34 - air * 0.07 * uFlow;
          float s = air * (1.6 + h.y * 1.7) + h.x * 20.0;
          vec3 a = normalize(vec3(cos(s), 0.55 * sin(s * 0.7), sin(s)));
          vec3 b = normalize(cross(a, vec3(sin(s * 0.6 + h.z * 9.0), 1.0, 0.3)));
          a = mix(a, vec3(cos(h.x * 6.3), 0.0, sin(h.x * 6.3)), landed);
          b = mix(b, vec3(-sin(h.x * 6.3), 0.03, cos(h.x * 6.3)), landed);
          float fade = smoothstep(0.0, 0.6, t) * smoothstep(cycle, cycle - 1.2, t) * smoothstep(1.0, 5.0, uBloom);
          float size = 0.036 * (0.8 + 0.5 * h.z) * fade;
          p += a * position.x * size * 0.72 + b * position.y * size;
          vLocal = p; vN = normalize(cross(a, b)); vQ = position.xy; vTone = 0.9 + 0.2 * h.y;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz;
          gl_Position = fade > 0.0 ? projectionMatrix * viewMatrix * w : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${petalLight}
        in vec3 vWorld, vLocal, vN; in vec2 vQ; in float vTone; out vec4 outColor;
        void main() {
          /* A petal: narrow below, a notch above. */
          float y = vQ.y * 0.5 + 0.5;
          float wide = sqrt(max(0.0, y * (1.06 - y))) * 1.9 - 0.32 * smoothstep(0.86, 1.0, y) * smoothstep(0.35, 0.0, abs(vQ.x));
          if (abs(vQ.x) > wide) discard;
          vec3 c = petal(vWorld, vLocal, normalize(vN), y, vTone);
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    this.fall.visible = false;
    this.geometries.push(wood, tips);
    this.group.add(bark, spark, this.flowers, this.fall);

    this.tree.onFork = (i) => this.sing(i);
    this.tree.load(s.save.tree);
    if (s.save.awake.includes(K)) this.bloom = 999;
    this.upload();
  }

  enter() {
    this.s.sound.preload('bloom', 'grow', 'leaves');
    this.s.sound.preloadInstrument('pluck', 'glass');
  }
  leave() {
    this.bearing = NaN;
    this.creak?.level(0, 1);
    this.rustle?.level(0, 3);
  }

  /** Bark that stretches while the tree grows; later, leaves in the wind. */
  private voices(dt: number, growing: boolean, here: boolean, away: number) {
    const { sound } = this.s;
    this.sap += ((growing ? 1 : 0) - this.sap) * (1 - Math.exp(-dt * (growing ? 5 : 2)));
    if (!here) return;
    if (!this.creak && sound.has('grow')) this.creak = sound.play('grow', { loop: true, gain: 0, echo: 0.5 });
    if (!this.rustle && this.bloom > 0 && sound.has('leaves')) this.rustle = sound.play('leaves', { loop: true, gain: 0, echo: 0.3 });
    const near = 1 / (1 + (away / 9) ** 2);
    this.creak?.level(0.4 * near * this.sap, 0.2);
    this.rustle?.level(0.22 * near * ease(clamp(this.bloom / 9)) * (0.75 + 0.25 * Math.sin(this.s.time * 0.37) * Math.sin(this.s.time * 0.61)), 0.6);
  }
  remember(save: Save) {
    if (this.tree.count > 1) save.tree = this.tree.save();
  }

  /** A fork is a note; the higher the branch, the higher it sounds. */
  private sing(i: number) {
    const { s } = this;
    const y = this.tree.p[i * 3 + 1];
    const high = y > 4;
    if (s.time - this.lastNote < (high ? 0.38 : 0.17)) return;
    this.lastNote = s.time;
    const step = Math.max(0, Math.round((y / CROWN.high) * 11 + (this.rnd() - 0.5) * 2.4));
    const pane = Math.floor(clamp((y - 4) / (CROWN.high - 4) + (this.rnd() - 0.5) * 0.45, 0, 0.99) * GLASS.length);
    const midi = high ? GLASS[pane] : 62 + 12 * Math.floor(step / 5) + SCALE[step % 5];
    const at = { x: this.centre.x + this.tree.p[i * 3], y: BED + y, z: this.centre.z + this.tree.p[i * 3 + 2] };
    s.sound.note(high ? 'glass' : 'pluck', midi, { gain: high ? 0.15 : 0.2, at, reach: 12, echo: 1.1 });
  }

  /** Send what has grown since last time to the graphics card. */
  private upload() {
    const { tree, wood } = this;
    const { p, d, parent } = tree;
    if (this.shown > tree.count) this.shown = 0;
    const from = this.shown;
    for (let i = from; i < tree.count; i++) {
      const q = Math.max(0, parent[i]);
      const lead = tree.leader[i] ? q : i;
      wood.from.array.set([p[q * 3], p[q * 3 + 1], p[q * 3 + 2], tree.way[q]], i * 4);
      wood.to.array.set([p[i * 3], p[i * 3 + 1], p[i * 3 + 2], tree.born[i]], i * 4);
      wood.d0.array.set([d[lead * 3], d[lead * 3 + 1], d[lead * 3 + 2]], i * 3);
      wood.d1.array.set([d[i * 3], d[i * 3 + 1], d[i * 3 + 2]], i * 3);
    }
    if (tree.count > from) {
      for (const [a, size] of [[wood.from, 4], [wood.to, 4], [wood.d0, 3], [wood.d1, 3]] as const) {
        a.addUpdateRange(from * size, (tree.count - from) * size);
        a.needsUpdate = true;
      }
    }
    this.shown = tree.count;
    for (let i = 0; i < tree.count; i++) {
      const q = Math.max(0, parent[i]);
      wood.r.array[i * 2] = tree.leader[i] ? tree.r[q] : Math.min(tree.r[i] * 1.15, tree.r[q]);
      wood.r.array[i * 2 + 1] = tree.r[i];
    }
    wood.r.addUpdateRange(0, tree.count * 2);
    wood.r.needsUpdate = true;
    for (const g of this.geometries) g.instanceCount = tree.count;
  }

  /** Give blossom to every thin twig that has none yet. */
  private blossom() {
    const { tree } = this;
    const from = this.sites;
    // With fewer places than twigs, thin them out evenly.
    let twigs = 0;
    for (let i = this.flowered; i < tree.count; i++) if (tree.twig(i)) twigs++;
    const share = this.flowered ? 0.8 : Math.min(1, (this.most * 0.8) / Math.max(1, twigs));
    const heart = new Vector3();
    for (let i = this.flowered; i < tree.count && this.sites < this.most; i++) {
      if (!tree.twig(i) || this.rnd() > share) continue;
      const o = i * 3;
      const [x, y, z] = [tree.p[o], tree.p[o + 1], tree.p[o + 2]];
      const s = this.sites++;
      this.site.array.set([x, y, z, 0.045 + this.rnd() * 0.028], s * 4);
      const n = new Vector3(tree.d[o] * 0.5 + this.rnd() - 0.5, tree.d[o + 1] * 0.5 + this.rnd() - 0.2, tree.d[o + 2] * 0.5 + this.rnd() - 0.5).normalize();
      const opens = this.bloom < 0 || this.bloom > 900 && !this.flowered ? tree.way[i] * 0.5 + this.rnd() * 1.4 : this.bloom + 0.8 + this.rnd() * 1.6;
      this.face.array.set([n.x, n.y, n.z, opens], s * 4);
    }
    this.flowered = tree.count;
    if (this.sites === from) return;
    for (const a of [this.site, this.face]) {
      a.addUpdateRange(from * 4, (this.sites - from) * 4);
      a.needsUpdate = true;
    }
    this.flowers.geometry.instanceCount = this.sites;
    for (let i = 0; i < this.sites; i++) heart.add(new Vector3(...(this.site.array.slice(i * 4, i * 4 + 3) as unknown as [number, number, number])));
    heart.divideScalar(this.sites);
    let far = 0.5;
    for (let i = 0; i < this.sites; i++) far += Math.hypot(this.site.array[i * 4] - heart.x, this.site.array[i * 4 + 1] - heart.y, this.site.array[i * 4 + 2] - heart.z) / this.sites;
    this.own.uHeart.value.copy(heart).setY(heart.y - 0.5);
    this.own.uReach.value = far * 1.35;
    const { count } = this.fallFrom;
    for (let i = 0; i < count; i++) {
      const s = Math.floor(this.rnd() * this.sites) * 4;
      this.fallFrom.array.set([this.site.array[s], this.site.array[s + 1], this.site.array[s + 2], (i + this.rnd()) / count], i * 4);
    }
    this.fallFrom.needsUpdate = true;
    this.fall.visible = true;
  }

  /** Where a point of the screen lies in the upright plane through the trunk. */
  private reach(x: number, y: number, hold: boolean) {
    const { o, d } = this.s.ray(x, y);
    const n = new Vector3(o.x - this.centre.x, 0, o.z - this.centre.z).normalize();
    const t = (n.x * (this.centre.x - o.x) + n.z * (this.centre.z - o.z)) / (n.x * d.x + n.z * d.z);
    if (!(t > 0)) return null;
    const p = o.addScaledVector(d, t).sub(this.centre);
    const far = Math.hypot(p.x, p.z);
    const inside = far < CROWN.wide + 0.3 && p.y > 0.45 && p.y < CROWN.high + 0.4;
    if (!inside && !hold) return null;
    const k = Math.min(1, (CROWN.wide - 0.35) / (far || 1));
    return new Vector3(p.x * k, clamp(p.y, 0.5, CROWN.high - 0.3), p.z * k);
  }
  claims(x: number, y: number) {
    return !this.closing && !!this.reach(x, y, false);
  }
  outward(x: number, z: number): [number, number] {
    const r = Math.hypot(x - this.centre.x, z - this.centre.z) || 1;
    return [(x - this.centre.x) / r, (z - this.centre.z) / r];
  }

  update(dt: number, here: boolean) {
    const { s, tree } = this;
    const { input, player } = s;
    const dx = player.x - this.centre.x;
    const dz = player.z - this.centre.z;
    const away = Math.hypot(dx, dz);

    const size = tree.count;
    let aim: Vector3 | null = null;
    if (here && s.walking && !s.director.playing) {
      const b = Math.atan2(dx, dz);
      if (Number.isNaN(this.bearing)) this.bearing = b;
      this.bearing += Math.atan2(Math.sin(b - this.bearing), Math.cos(b - this.bearing)) * (1 - Math.exp(-dt * 1.8));
      if (away < 8.2) {
        const grown = clamp(tree.top / 6);
        const r = clamp(away + 5.6, 8.6, 10.6);
        // Stand a little aside, so that the visitor never hides the trunk.
        const side = this.bearing + 0.3 * Math.min(1, s.engine.camera.aspect / 1.3);
        this.view.eye.set(this.centre.x + Math.sin(side) * r, BED + 2.1 - 0.7 * grown, this.centre.z + Math.cos(side) * r);
        this.view.at.set(this.centre.x, BED + 2.2 + 1.5 * grown, this.centre.z);
        s.rig.view = this.view;
      }
      if (input.held) aim = this.reach(input.held.x, input.held.y, true);
      else if (input.action) {
        // For the keyboard: a slow spiral just above whatever has grown.
        const a = s.time * 0.55;
        const q = 1.1 + 0.9 * Math.sin(s.time * 0.23);
        aim = new Vector3(Math.cos(a) * q, clamp(1.6 + tree.top * 0.75 + 0.9 * Math.sin(s.time * 0.61), 1, CROWN.high - 0.6), Math.sin(a) * q);
      } else if (!input.touch && input.pointer.active) aim = this.reach(input.pointer.x, input.pointer.y, false);
      if (aim) {
        const pressed = !!input.held || input.action;
        s.lamp.target = aim.clone().add(this.centre);
        if (pressed) s.lamp.press = Math.min(1, s.lamp.press + dt * 8);
        if (!this.closing && tree.grow(aim, pressed ? 1 : 0.45, dt, s.time)) this.restless = 2.5;
      }
    }
    this.own.uAim.value += ((aim ? 1 : 0) - this.own.uAim.value) * (1 - Math.exp(-dt * 3));
    if (!aim && !tree.full && this.restless > 0 && tree.grow(null, 1, dt, s.time)) this.restless = Math.max(this.restless, 0.6);
    if (this.restless > 0) {
      this.restless -= dt;
      tree.thicken(1 - Math.exp(-dt * 2.4));
      this.upload();
    }
    if (this.bloom >= 0) {
      this.bloom += dt;
      if (tree.count - this.flowered > 40 || (!aim && tree.count > this.flowered) || !this.sites) this.blossom();
    }
    this.voices(dt, tree.count > size, here, away);
    this.own.uBloom.value = this.bloom;
    this.light = 0.62 * ease(clamp(this.bloom / 7));

    if (here && !this.awake && !this.closing && tree.count >= NEED * tree.max && tree.top > TALL) void this.finish();
  }

  /** From the trunk outwards, everything opens. */
  private async finish() {
    const { s } = this;
    this.closing = true;
    s.input.held = null;
    await s.director.wait(0.9);
    this.blossom();
    this.bloom = 0;
    s.sound.play('bloom', { gain: 0.75, at: this.centre, reach: 18, echo: 1 });
    [50, 57, 62, 65, 69, 74, 77, 81].forEach((n, i) => s.sound.note(i < 4 ? 'pluck' : 'glass', n, { gain: 0.36, when: s.sound.now + 0.3 + i * 0.52, at: { x: this.centre.x, y: BED + 1 + i * 0.7, z: this.centre.z }, reach: 14, echo: 1.2 }));
    await s.director.wait(7.4);
    this.awake = true;
    this.closing = false;
    await s.awaken(K);
  }

  mirror(on: boolean) {
    this.group.visible = !on;
  }
}
