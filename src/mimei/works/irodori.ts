import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Camera, ConstantAlphaFactor, CustomBlending, DataTexture, DataUtils, DynamicDrawUsage, GLSL3, HalfFloatType,
  LinearFilter, LinearMipmapLinearFilter, LineSegments, Matrix4, Mesh, OneMinusConstantAlphaFactor, RGBAFormat, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { clamp } from '../core/director';
import type { View } from '../core/rig';
import { Pass } from '../core/engine';
import { gpu, plain, softly } from '../core/gpu';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import type { Playing } from '../core/sound';
import type { Save } from '../core/state';
import type { Stage } from '../stage';
import { IRODORI, axisAngle, onAxis } from '../world/plan';
import { Work } from './work';

const K = 2;
/** Side of the square of floor that the light is drawn on, in metres. */
const SPAN = 22;
const { hx: HX, hz: HZ } = IRODORI;
const AROUND = 4 * (HX + HZ);
const BINS = 640;
const FLUX = 1.7;

/** A convex piece of glass: the intersection of half-planes and discs. */
interface Glass {
  x: number;
  z: number;
  h: number;
  /** nx, nz, distance */
  planes: [number, number, number][];
  /** cx, cz, radius */
  discs: [number, number, number][];
  turn: number;
  spin: number;
  reach: number;
  /** The same shapes turned into room space; flat arrays for the tracer. */
  P: Float32Array;
  D: Float32Array;
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  glow: number;
}

const polygon = (n: number, d: number, from = 0): [number, number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = from + (i / n) * Math.PI * 2;
    return [Math.sin(a), Math.cos(a), d];
  });

const PIECES: { x: number; z: number; h: number; turn: number; planes?: [number, number, number][]; discs?: [number, number, number][] }[] = [
  { x: 0, z: 4.3, h: 3.5, turn: 0, planes: polygon(3, 0.66) },
  { x: -5.0, z: 1.1, h: 2.7, turn: 0.6, discs: [[-1.24, 0, 1.72], [1.24, 0, 1.72]] },
  { x: 4.9, z: 1.9, h: 3.0, turn: 0, discs: [[0, 0, 0.86]] },
  { x: 2.9, z: -4.5, h: 3.3, turn: 0.4, planes: [[1, 0, 0.34], [-1, 0, 0.34], [0, 1, 1.12], [0, -1, 1.12]] },
  { x: -3.3, z: -5.2, h: 2.4, turn: 0.2, planes: polygon(5, 0.76) },
  { x: 6.6, z: -6.6, h: 2.9, turn: -0.7, planes: [[0, -1, 0.12]], discs: [[0, 0, 1.08]] },
];

/* ------------------------------------------------------- colour of light */

/** Linear RGB of one wavelength (micrometres), scaled so that all of them together are white. */
const SPECTRUM = (() => {
  const n = 256;
  const table = new Float32Array(n * 3);
  const lobe = (x: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
  const sum = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const w = 395 + (i / (n - 1)) * 295;
    // Piecewise Gaussian fits of the colour matching functions.
    const X = 1.056 * lobe(w, 599.8, 0.0264, 0.0323) + 0.362 * lobe(w, 442, 0.0624, 0.0374) - 0.065 * lobe(w, 501.1, 0.049, 0.0382);
    const Y = 0.821 * lobe(w, 568.8, 0.0213, 0.0247) + 0.286 * lobe(w, 530.9, 0.0613, 0.0322);
    const Z = 1.217 * lobe(w, 437, 0.0845, 0.0278) + 0.681 * lobe(w, 459, 0.0385, 0.0725);
    const rgb = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
    const low = Math.min(...rgb, 0) * 0.55;
    rgb.forEach((v, c) => {
      const q = Math.max(0, v - low);
      table[i * 3 + c] = q;
      sum[c] += q / n;
    });
  }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) table[i * 3 + c] /= sum[c];
  return table;
})();
/** A denser glass than nature allows, so that the colours part within one room. */
const index = (w: number) => 1.375 + 0.036 / (w * w);

/* ------------------------------------------------------------ the glass */

const glassFragment = () => /* glsl */ `
${GLSL}
uniform sampler2D uSpectrum; uniform sampler2D uWall; uniform float uSpectrumPower; uniform mat4 uRoom;
${softly()}
uniform vec3 uPlanes[6]; uniform vec3 uDiscs[2]; uniform vec4 uShape; /* planes, discs, height, glow */ uniform float uSolid;
uniform vec4 uTop;
centroid in vec3 vWorld; centroid in vec3 vN; centroid in vec2 vEdge; out vec4 outColor;

const vec2 room = vec2(${HX.toFixed(2)}, ${HZ.toFixed(2)});
const float tall = ${(IRODORI.h).toFixed(2)};

vec3 floorLight(vec2 p, float lod) { return softly(p / ${SPAN.toFixed(1)} + 0.5, lod) * uSpectrumPower; }
vec3 wallLight(float u, float y) { return textureLod(uWall, vec2(u / ${AROUND.toFixed(1)}, 0.5), 0.0).rgb * uSpectrumPower * (1.0 - smoothstep(6.6, 8.1, y)); }

/* The hall as seen by a ray inside it; it is only a box, so this is exact. */
vec3 hall(vec3 o, vec3 d) {
  vec3 q = 1.0 / (abs(d) + 1e-5) * sign(d + 1e-6);
  float tx = ((d.x > 0.0 ? room.x : -room.x) - o.x) * q.x;
  float tz = ((d.z > 0.0 ? room.y : -room.y) - o.z) * q.z;
  float ty = ((d.y > 0.0 ? tall : 0.0) - o.y) * q.y;
  vec3 dim = floorLight(vec2(0.0), 8.0) * 0.45 + vec3(0.010, 0.012, 0.016);
  if (ty < tx && ty < tz) {
    vec3 p = o + d * ty;
    if (d.y > 0.0) return dim * 0.5;
    /* The lower the ray, the longer the strip of floor that one point of the picture has to answer for. */
    float strip = ty * 0.005 / max(-d.y, 0.012);
    return (floorLight(p.xz, max(0.7, log2(max(strip, 1e-6) * float(textureSize(uSpectrum, 0).x) / ${SPAN.toFixed(1)}))) + dim) * 0.46;
  }
  vec3 p = o + d * min(tx, tz);
  if (tz < tx) {
    if (d.z > 0.0) {
      if (abs(p.x) < 0.21 && p.y < 7.2) return vec3(5.5, 5.8, 6.2);
      return (wallLight(p.x + room.x, p.y) + dim) * 0.36;
    }
    if (abs(p.x) < 1.35 && p.y < 4.4) return atmosphere(unit((transpose(mat3(uRoom)) * d) * vec3(1.0, 0.4, 1.0)));
    return (wallLight(2.0 * (room.x + room.y) + room.x - p.x, p.y) + dim) * 0.36;
  }
  float u = d.x > 0.0 ? 2.0 * room.x + room.y - p.z : 4.0 * room.x + 2.0 * room.y + p.z + room.y;
  return (wallLight(u, p.y) + dim) * 0.36;
}

/* Way out of the glass from the inside. */
float leave(vec3 p, vec3 d, out vec3 n) {
  float t = 1e4; n = vec3(0.0, 1.0, 0.0);
  int planes = clamp(int(uShape.x + 0.5), 0, 6), discs = clamp(int(uShape.y + 0.5), 0, 2);
  for (int i = 0; i < planes; i++) {
    vec3 e = uPlanes[i];
    float k = dot(e.xy, d.xz);
    if (k > 1e-4) { float s = (e.z - dot(e.xy, p.xz)) / k; if (s < t) { t = s; n = vec3(e.x, 0.0, e.y); } }
  }
  for (int i = 0; i < discs; i++) {
    vec3 e = uDiscs[i];
    vec2 m = p.xz - e.xy;
    float a = dot(d.xz, d.xz) + 1e-6, b = dot(m, d.xz), c = dot(m, m) - e.z * e.z;
    float s = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
    if (s < t) { t = s; vec2 h = m + d.xz * s; n = vec3(h.x, 0.0, h.y) / max(e.z, 1e-4); }
  }
  float k = dot(uTop.xyz, d);
  if (k > 1e-4) { float s = (uTop.w - dot(uTop.xyz, p)) / k; if (s < t) { t = s; n = uTop.xyz; } }
  if (d.y < -1e-4) { float s = -p.y / d.y; if (s < t) { t = s; n = vec3(0.0, -1.0, 0.0); } }
  return max(t, 0.0);
}

vec3 through(vec3 p, vec3 d, vec3 n, float ior, out vec3 veil) {
  vec3 r = refract(d, n, 1.0 / ior);
  veil = vec3(0.0);
  float fade = 1.0;
  for (int hop = 0; hop < 3; hop++) {
    vec3 m;
    float t = leave(p, r, m);
    /* A chip thinner than a finger does not carry the whole window: it would only sparkle. */
    if (hop == 0) fade = smoothstep(0.0, 0.07, t);
    /* Light that crosses the glass makes its inside visible. */
    for (int i = 0; i < 5; i++) {
      vec3 q = p + r * t * (float(i) + 0.5) / 5.0;
      veil += floorLight(q.xz, 1.0) * (1.0 - smoothstep(0.0, 7.8, q.y)) * t * 0.2 * fade;
    }
    p += r * t;
    if (m.y < -0.5) return floorLight(p.xz, 0.0) * 0.5 * fade;
    vec3 outward = refract(r, -m, ior);
    if (dot(outward, outward) > 0.01) return hall(p, outward) * fade * 0.94;
    r = reflect(r, -m);
    p -= m * 0.002;
    fade *= 0.92;
  }
  return hall(p, r) * fade * 0.5;
}

void main() {
  vec3 p = (uRoom * vec4(vWorld, 1.0)).xyz;
  vec3 eye = (uRoom * vec4(cameraPosition, 1.0)).xyz;
  vec3 n = unit(mat3(uRoom) * vN);
  vec4 worn = texture(uNoise, vec2(p.x + p.z, p.y) * 0.55 + n.xz * 3.0, 3.0);
  vec4 fine = texture(uNoise, vec2(p.x + p.z, p.y) * 2.7 + n.xz * 5.0);
  /* Hand-ground faces, not optical ones: they wave a little, but never from one point of the picture to the next. */
  vec4 wave = texture(uNoise, vec2(p.x + p.z, p.y) * 2.7 + n.xz * 5.0, 3.0);
  if (uSolid < 0.999 && hash12(floor(gl_FragCoord.xy)) > uSolid) discard;
  n = unit(n + (vec3(worn.r, worn.g, worn.r) - 0.5) * 0.030 + (vec3(wave.g, wave.r, wave.g) - 0.5) * 0.014);
  vec3 d = unit(p - eye);
  float cosv = sat(-dot(d, n));
  float F = 0.04 + 0.96 * pow(1.0 - cosv, 5.0);
  vec3 vr, vg, vb;
  vec3 c = vec3(through(p, d, n, 1.450, vr).r, through(p, d, n, 1.482, vg).g, through(p, d, n, 1.530, vb).b);
  vec3 veil = vec3(vr.r, vg.g, vb.b);
  c = c * (1.0 - F) * vec3(0.93, 0.97, 0.955) + veil * 0.085;
  c += hall(p, reflect(d, n)) * F;
  /* Chipped edges scatter whatever light is near. */
  float edge = (1.0 - smoothstep(0.004, 0.030, vEdge.x + (fine.b - 0.5) * 0.02)) + 0.6 * (1.0 - smoothstep(0.003, 0.022, vEdge.y));
  vec3 around = floorLight(p.xz, 4.0) * 1.2 + floorLight(p.xz, 6.5) * 2.6 + vec3(0.075, 0.084, 0.098) + lampLight(vWorld, unit(vN)) * 0.7;
  c += edge * around * (0.6 + uShape.w * 2.4);
  /* Thick glass: what enters at an edge fades slowly towards the middle of the face. */
  c += (exp(-vEdge.x * 7.0) + 0.7 * exp(-vEdge.y * 5.0)) * around * vec3(0.80, 1.0, 1.02) * 0.22;
  c += uShape.w * uLampColor * 0.010;
  c += lampLight(vWorld, unit(vN)) * 0.02;
  outColor = vec4(develop(c, vWorld), 1.0);
}`;

/**
 * 2. Unravelling white.
 *
 * One ray of white light enters a dark hall. Every frame a fresh handful of
 * rays, each of a single colour, is sent through the glass and drawn on the
 * floor; the picture develops like a long exposure for as long as nothing
 * moves. The glass is rendered from the same drawing.
 */
export class Irodori extends Work {
  readonly k = K;
  firm = true;
  pace = 3.4;
  glow = 0.42;
  framing = { distance: 7.6, pitch: 0.46, rise: 1.0, fov: 50 };
  private pieces: Glass[] = [];
  private room = new Matrix4();
  private rays: number;
  private lines: LineSegments<BufferGeometry, ShaderMaterial>;
  private place: BufferAttribute;
  private color: BufferAttribute;
  private scene = new Scene();
  private camera = new Camera();
  private frame: WebGLRenderTarget;
  private exposure: WebGLRenderTarget;
  /** A small copy of it, where there are no mipmaps. */
  private soft: WebGLRenderTarget | null = null;
  private softPass: Pass | null = null;
  private blend: Pass;
  private wall = new Float32Array(BINS * 3);
  private wallNew = new Float32Array(BINS * 3);
  private wallTex: DataTexture;
  private weight = 0;
  private seed = 0.5;
  private calm = 0;
  private grabbed = -1;
  private hovered = -1;
  private lastFigure = [0, 0];
  private hum: Playing | null = null;
  private reached = 0;
  private long = 0;
  private played = 0;
  private idle = 0;
  private closing = false;
  private power = 0;
  private view: View = { eye: new Vector3(), at: new Vector3(), fov: 54 };
  private stand = new Vector3(NaN, 0, 0);

  constructor(s: Stage) {
    super(s);
    const [cx, cz] = onAxis(K, 0, IRODORI.z);
    this.room.makeRotationY(axisAngle(K)).setPosition(cx, IRODORI.y, cz).invert();
    const size = s.quality.mobile ? 640 : 1280;
    this.rays = s.quality.mobile ? 520 : 1500;
    const target = { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, magFilter: LinearFilter };
    this.frame = new WebGLRenderTarget(size, size, { ...target, minFilter: LinearFilter, generateMipmaps: false });
    this.exposure = new WebGLRenderTarget(size, size, { ...target, minFilter: gpu.mips ? LinearMipmapLinearFilter : LinearFilter, generateMipmaps: gpu.mips });
    if (!gpu.mips) {
      this.soft = new WebGLRenderTarget(40, 40, { ...target, minFilter: LinearFilter, generateMipmaps: false });
      this.softPass = new Pass(`${SAFE}precision highp float; uniform sampler2D uMap; in vec2 vUv; out vec4 o;
void main() { vec3 c = vec3(0.0); for (int i = 0; i < 64; i++) c += texture(uMap, vUv + (vec2(float(i % 8), float(i / 8)) - 3.5) / 320.0).rgb; o = vec4(c / 64.0, 1.0); }`, { uMap: { value: this.exposure.texture } });
    }
    this.wallTex = new DataTexture(new Uint16Array(BINS * 4), BINS, 1, RGBAFormat, HalfFloatType);
    this.wallTex.minFilter = this.wallTex.magFilter = LinearFilter;

    const max = this.rays * 13;
    const g = new BufferGeometry();
    this.lines = new LineSegments(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, uniforms: {},
      vertexShader: `${SAFE}in vec2 aPlace; in vec3 aColor; out vec3 vColor; void main() { vColor = aColor; gl_Position = vec4(aPlace, 0.0, 1.0); }`,
      fragmentShader: `${SAFE}precision highp float; in vec3 vColor; out vec4 o; void main() { o = vec4(vColor, 1.0); }`,
    }));
    this.place = new BufferAttribute(new Float32Array(max * 4), 2).setUsage(DynamicDrawUsage);
    this.color = new BufferAttribute(new Float32Array(max * 6), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('aPlace', this.place);
    g.setAttribute('aColor', this.color);
    plain(this.lines.material as ShaderMaterial);
    this.lines.frustumCulled = false;
    this.scene.add(this.lines);
    this.blend = new Pass(`${SAFE}precision highp float; uniform sampler2D uMap; in vec2 vUv; out vec4 o; void main() { o = vec4(texture(uMap, vUv).rgb, 1.0); }`, { uMap: { value: this.frame.texture } });
    const m = this.blend.material;
    m.transparent = true;
    m.blending = CustomBlending;
    m.blendSrc = ConstantAlphaFactor;
    m.blendDst = OneMinusConstantAlphaFactor;

    const u = s.stone.uniforms;
    u.uSpectrum.value = this.exposure.texture;
    u.uSoft.value = this.soft?.texture ?? null;
    u.uWall.value = this.wallTex;
    u.uSpectrumFrame.value = this.room;
    const d = s.dust.uniforms;
    d.uSpectrum.value = this.exposure.texture;
    d.uRoom.value = this.room;

    PIECES.forEach((p, i) => this.pieces.push(this.make(p, s.save.glass[i])));
    for (const p of this.pieces) {
      const [x, z] = onAxis(K, p.x, IRODORI.z + p.z);
      s.world.kit.colliders.push({ kind: 'cyl', x, z, r: Math.min(0.95, p.reach * 0.82), y0: IRODORI.y, y1: IRODORI.y + p.h });
    }
  }
  private make(p: (typeof PIECES)[number], turn?: number): Glass {
    const planes = p.planes ?? [];
    const discs = p.discs ?? [];
    // Outline by looking outwards from the middle: which boundary is nearest?
    const look = (a: number): { r: number; id: number } => {
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      let best = { r: 1e9, id: -1 };
      planes.forEach(([nx, nz, d], i) => {
        const k = nx * dx + nz * dz;
        if (k > 1e-6 && d / k < best.r) best = { r: d / k, id: i };
      });
      discs.forEach(([x, z, R], i) => {
        const b = -(x * dx + z * dz);
        const r = -b + Math.sqrt(Math.max(0, b * b - (x * x + z * z - R * R)));
        if (r < best.r) best = { r, id: 100 + i };
      });
      return best;
    };
    const steps = 96;
    const cuts: { a: number; before: number; after: number }[] = [];
    for (let i = 0; i < steps; i++) {
      let a = (i / steps) * Math.PI * 2;
      let b = ((i + 1) / steps) * Math.PI * 2;
      const from = look(a).id;
      const to = look(b).id;
      cuts.push({ a, before: from, after: from });
      if (from !== to) {
        for (let q = 0; q < 30; q++) {
          const m = (a + b) / 2;
          if (look(m).id === from) a = m;
          else b = m;
        }
        cuts.push({ a: b, before: from, after: to });
      }
    }
    const slope = [0.16, 0.1];
    const pos: number[] = [];
    const nrm: number[] = [];
    const edge: number[] = [];
    const idx: number[] = [];
    const at = (a: number) => {
      const { r } = look(a - 1e-7);
      return [Math.sin(a) * r, Math.cos(a) * r];
    };
    const top = (x: number, z: number) => p.h - slope[0] * x - slope[1] * z;
    const corners = cuts.filter((c) => c.before !== c.after).map((c) => at(c.a));
    const toCorner = (x: number, z: number) => Math.min(9, ...corners.map(([u, v]) => Math.hypot(x - u, z - v)));
    const normalOf = (id: number, x: number, z: number) => {
      if (id < 100) return [planes[id][0], planes[id][1]];
      const [u, v, R] = discs[id - 100];
      return [(x - u) / R, (z - v) / R];
    };
    let reach = 0;
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i];
      const n = cuts[(i + 1) % cuts.length];
      const [x0, z0] = at(c.a);
      const [x1, z1] = at(n.a);
      if (Math.hypot(x1 - x0, z1 - z0) < 1e-6) continue;
      reach = Math.max(reach, Math.hypot(x0, z0));
      const o = pos.length / 3;
      for (const [x, z] of [[x0, z0], [x1, z1]]) {
        const [nx, nz] = normalOf(c.after, x, z);
        for (const y of [0, top(x, z)]) {
          pos.push(x, y, z);
          nrm.push(nx, 0, nz);
          edge.push(toCorner(x, z), y ? 0 : 9);
        }
      }
      idx.push(o, o + 2, o + 3, o, o + 3, o + 1);
    }
    const o = pos.length / 3;
    const nl = Math.hypot(slope[0], 1, slope[1]);
    pos.push(0, p.h, 0);
    nrm.push(slope[0] / nl, 1 / nl, slope[1] / nl);
    edge.push(9, 9);
    cuts.forEach((c) => {
      const [x, z] = at(c.a);
      pos.push(x, top(x, z), z);
      nrm.push(slope[0] / nl, 1 / nl, slope[1] / nl);
      edge.push(9, 0);
    });
    for (let i = 0; i < cuts.length; i++) idx.push(o, o + 1 + i, o + 1 + ((i + 1) % cuts.length));
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
    g.setAttribute('aEdge', new BufferAttribute(new Float32Array(edge), 2));
    g.setIndex(idx);
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: uniforms({
        uSpectrum: { value: this.exposure.texture }, uSoft: { value: this.soft?.texture ?? null }, uWall: { value: this.wallTex }, uSpectrumPower: this.s.stone.uniforms.uSpectrumPower,
        uRoom: { value: this.room }, uShape: { value: new Vector4(planes.length, discs.length, p.h, 0) }, uTop: { value: new Vector4() }, uSolid: { value: 1 },
        uPlanes: { value: Array.from({ length: 6 }, () => new Vector3()) }, uDiscs: { value: Array.from({ length: 2 }, () => new Vector3()) },
      }),
      vertexShader: /* glsl */ `${SAFE}
        in vec2 aEdge; centroid out vec3 vWorld; centroid out vec3 vN; centroid out vec2 vEdge;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = mat3(modelMatrix) * normal; vEdge = aEdge; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: glassFragment(),
    });
    const mesh = new Mesh(g, material);
    const [wx, wz] = onAxis(K, p.x, IRODORI.z + p.z);
    mesh.position.set(wx, IRODORI.y + 0.004, wz);
    this.group.add(mesh);
    return {
      x: p.x, z: p.z, h: p.h, planes, discs, turn: turn ?? p.turn, spin: 0, reach: reach + 0.02,
      P: new Float32Array(planes.length * 3), D: new Float32Array(discs.length * 3), mesh, glow: 0,
    };
  }

  /** Turn the shapes of one piece into room space. */
  private set(p: Glass) {
    const c = Math.cos(p.turn);
    const s = Math.sin(p.turn);
    const u = p.mesh.material.uniforms;
    p.planes.forEach(([nx, nz, d], i) => {
      const x = nx * c + nz * s;
      const z = -nx * s + nz * c;
      const o = d + x * p.x + z * p.z;
      p.P.set([x, z, o], i * 3);
      u.uPlanes.value[i].set(x, z, o);
    });
    p.discs.forEach(([dx, dz, R], i) => {
      const x = p.x + dx * c + dz * s;
      const z = p.z - dx * s + dz * c;
      p.D.set([x, z, R], i * 3);
      u.uDiscs.value[i].set(x, z, R);
    });
    // The slanted top turns with the piece.
    const [sx, sz] = [0.16, 0.1];
    const l = Math.hypot(sx, 1, sz);
    const tx = (sx * c + sz * s) / l;
    const tz = (-sx * s + sz * c) / l;
    u.uTop.value.set(tx, 1 / l, tz, p.h / l + tx * p.x + tz * p.z);
    p.mesh.rotation.y = axisAngle(K) + p.turn;
  }

  /* ------------------------------------------------------------- tracing */

  private trace(count: number) {
    const place = this.place.array as Float32Array;
    const color = this.color.array as Float32Array;
    const wall = this.wallNew;
    wall.fill(0);
    let v = 0;
    const cap = place.length / 4;
    const f = new Vector3(this.s.player.x, 0, this.s.player.z).applyMatrix4(this.room);
    const near = Math.abs(f.x) < HX + 1 && Math.abs(f.z) < HZ + 2;
    const pieces = this.pieces;
    const px = SPAN / this.frame.width;
    const gain = (FLUX / count) / px;
    const wallGain = (FLUX / count) / (AROUND / BINS);
    this.seed = (this.seed + 0.61803398875) % 1;

    for (let i = 0; i < count; i++) {
      const w01 = (i * 0.61803398875 + this.seed) % 1;
      const ci = Math.min(255, Math.floor(w01 * 256)) * 3;
      const w = 0.395 + w01 * 0.295;
      const ior = index(w);
      let x = (((i + this.seed) / count) * 2 - 1) * 0.17 + (Math.random() - 0.5) * 0.004;
      let z = HZ;
      const a = (Math.random() - 0.5) * 0.012;
      let dx = Math.sin(a);
      let dz = -Math.cos(a);
      let inside = -1;
      let power = 1;
      for (let hop = 0; hop < 12 && v < cap; hop++) {
        // The walls (and the open door) end every ray.
        const tx = dx > 1e-9 ? (HX - x) / dx : dx < -1e-9 ? (-HX - x) / dx : 1e9;
        const tz = dz > 1e-9 ? (HZ - z) / dz : dz < -1e-9 ? (-HZ - z) / dz : 1e9;
        let t = Math.min(tx, tz);
        let hit = -1;
        let nx = 0;
        let nz = 0;
        if (inside >= 0) {
          const p = pieces[inside];
          for (let q = 0; q < p.P.length; q += 3) {
            const k = p.P[q] * dx + p.P[q + 1] * dz;
            if (k > 1e-9) {
              const s = (p.P[q + 2] - p.P[q] * x - p.P[q + 1] * z) / k;
              if (s < t) { t = s; hit = inside; nx = p.P[q]; nz = p.P[q + 1]; }
            }
          }
          for (let q = 0; q < p.D.length; q += 3) {
            const mx = x - p.D[q];
            const mz = z - p.D[q + 1];
            const b = mx * dx + mz * dz;
            const s = -b + Math.sqrt(Math.max(0, b * b - (mx * mx + mz * mz - p.D[q + 2] ** 2)));
            if (s < t) { t = s; hit = inside; nx = (mx + dx * s) / p.D[q + 2]; nz = (mz + dz * s) / p.D[q + 2]; }
          }
          if (t < 0) t = 0;
        } else {
          for (let j = 0; j < pieces.length; j++) {
            const p = pieces[j];
            const mx = x - p.x;
            const mz = z - p.z;
            const b = mx * dx + mz * dz;
            const c = mx * mx + mz * mz - p.reach * p.reach;
            if (b * b < c || (c > 0 && b > 0)) continue;
            // Convex: the last way in must come before the first way out.
            let into = 1e-6;
            let out = 1e9;
            let ex = 0;
            let ez = 0;
            for (let q = 0; q < p.P.length && into < out; q += 3) {
              const k = p.P[q] * dx + p.P[q + 1] * dz;
              const o = p.P[q + 2] - p.P[q] * x - p.P[q + 1] * z;
              if (k < -1e-9) {
                if (o / k > into) { into = o / k; ex = p.P[q]; ez = p.P[q + 1]; }
              } else if (k > 1e-9) out = Math.min(out, o / k);
              else if (o < 0) out = -1;
            }
            for (let q = 0; q < p.D.length && into < out; q += 3) {
              const ux = x - p.D[q];
              const uz = z - p.D[q + 1];
              const R = p.D[q + 2];
              const e = ux * dx + uz * dz;
              const h = e * e - (ux * ux + uz * uz - R * R);
              if (h < 0) { out = -1; break; }
              const root = Math.sqrt(h);
              if (-e - root > into) { into = -e - root; ex = (ux + dx * into) / R; ez = (uz + dz * into) / R; }
              out = Math.min(out, -e + root);
            }
            if (into < out && into < t && (ex || ez)) { t = into; hit = j; nx = ex; nz = ez; }
          }
          if (near) {
            // The visitor stands in the light and throws a shadow.
            const mx = x - f.x;
            const mz = z - f.z;
            const b = mx * dx + mz * dz;
            const h = b * b - (mx * mx + mz * mz - 0.075);
            if (h > 0 && -b - Math.sqrt(h) > 0 && -b - Math.sqrt(h) < t) { t = -b - Math.sqrt(h); hit = -2; }
          }
        }
        const x1 = x + dx * t;
        const z1 = z + dz * t;
        // One-pixel lines get brighter when they run diagonally; undo that.
        const g = (gain * power) / Math.max(Math.abs(dx), Math.abs(dz));
        place[v * 4] = (x / SPAN) * 2;
        place[v * 4 + 1] = (z / SPAN) * 2;
        place[v * 4 + 2] = (x1 / SPAN) * 2;
        place[v * 4 + 3] = (z1 / SPAN) * 2;
        for (let c = 0; c < 3; c++) color[v * 6 + c] = color[v * 6 + 3 + c] = SPECTRUM[ci + c] * g;
        v++;
        if (hit === -2) break;
        if (hit < 0) {
          let u: number;
          if (tz < tx) u = dz > 0 ? x1 + HX : 2 * (HX + HZ) + HX - x1;
          else u = dx > 0 ? 2 * HX + HZ - z1 : 4 * HX + 2 * HZ + z1 + HZ;
          if (!(tz < tx && dz < 0 && Math.abs(x1) < 1.35)) {
            const bin = Math.max(0, Math.min(BINS - 1, Math.floor((u / AROUND) * BINS))) * 3;
            for (let c = 0; c < 3; c++) wall[bin + c] += SPECTRUM[ci + c] * wallGain * power;
          }
          break;
        }
        // Fresnel decides, by chance, between passing and turning back.
        if (inside >= 0) { nx = -nx; nz = -nz; }
        const n1 = inside >= 0 ? ior : 1;
        const n2 = inside >= 0 ? 1 : ior;
        const cos1 = -(dx * nx + dz * nz);
        const r = n1 / n2;
        const sin2 = r * r * (1 - cos1 * cos1);
        let reflectance = 1;
        let cos2 = 0;
        if (sin2 < 1) {
          cos2 = Math.sqrt(1 - sin2);
          const rs = (n1 * cos1 - n2 * cos2) / (n1 * cos1 + n2 * cos2);
          const rp = (n1 * cos2 - n2 * cos1) / (n1 * cos2 + n2 * cos1);
          reflectance = (rs * rs + rp * rp) / 2;
        }
        if (Math.random() < reflectance) {
          dx += 2 * cos1 * nx;
          dz += 2 * cos1 * nz;
          x = x1 + nx * 1e-5;
          z = z1 + nz * 1e-5;
        } else {
          dx = r * dx + (r * cos1 - cos2) * nx;
          dz = r * dz + (r * cos1 - cos2) * nz;
          x = x1 - nx * 1e-5;
          z = z1 - nz * 1e-5;
          inside = inside >= 0 ? -1 : hit;
        }
        const l = 1 / Math.hypot(dx, dz);
        dx *= l;
        dz *= l;
        power *= 0.985;
      }
    }
    this.lines.geometry.setDrawRange(0, v * 2);
    this.place.clearUpdateRanges();
    this.color.clearUpdateRanges();
    this.place.addUpdateRange(0, v * 4);
    this.color.addUpdateRange(0, v * 6);
    this.place.needsUpdate = this.color.needsUpdate = true;
  }

  /** Its pictures are given back to the graphics card, and develop anew when somebody comes near. */
  giveBack() {
    this.frame.dispose();
    this.exposure.dispose();
    this.soft?.dispose();
    this.weight = 0;
  }

  private expose(alpha: number) {
    const { gl } = this.s.engine;
    gl.setRenderTarget(this.frame);
    gl.clear(true, false, false);
    gl.render(this.scene, this.camera);
    this.blend.material.blendAlpha = alpha;
    this.blend.render(gl, this.exposure);
    if (this.soft) this.softPass?.render(gl, this.soft);
    const data = this.wallTex.image.data as Uint16Array;
    let lit = 0;
    for (let i = 0; i < BINS; i++) {
      let sum = 0;
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c;
        this.wall[q] += (this.wallNew[q] - this.wall[q]) * alpha;
        sum += this.wall[q];
        data[i * 4 + c] = DataUtils.toHalfFloat(this.wall[q]);
      }
      if (sum > 0.035) lit++;
    }
    this.wallTex.needsUpdate = true;
    this.reached = lit / BINS;
  }

  /* ------------------------------------------------------------ handling */

  private pick(x: number, y: number) {
    const { o, d } = this.s.ray(x, y);
    o.applyMatrix4(this.room);
    d.transformDirection(this.room);
    let best = -1;
    let near = 1e9;
    this.pieces.forEach((p, i) => {
      const mx = o.x - p.x;
      const mz = o.z - p.z;
      const r = p.reach + 0.15;
      const a = d.x * d.x + d.z * d.z;
      const b = mx * d.x + mz * d.z;
      const h = b * b - a * (mx * mx + mz * mz - r * r);
      if (h < 0) return;
      const t = (-b - Math.sqrt(h)) / a;
      const y0 = o.y + d.y * t;
      const t1 = (-b + Math.sqrt(h)) / a;
      const y1 = o.y + d.y * t1;
      if (t > 0 && Math.max(y0, y1) > 0 && Math.min(y0, y1) < p.h + 0.2 && t < near) {
        near = t;
        best = i;
      }
    });
    return best;
  }
  claims(x: number, y: number) {
    if (this.closing) return false;
    this.grabbed = this.pick(x, y);
    if (this.grabbed < 0) return false;
    // Taller glass answers lower.
    const tall = [...this.pieces].sort((a, b) => b.h - a.h).indexOf(this.pieces[this.grabbed]);
    this.s.sound.note('glass', [62, 65, 69, 74, 77, 81, 86][tall % 7], { gain: 0.16, echo: 1.1 });
    return true;
  }

  /** Towards the door, but only from the half of the hall that lies before it. */
  outward(x: number, z: number): [number, number] {
    const f = new Vector3(x, 0, z).applyMatrix4(this.room);
    if (f.z > -1.5) return [0, 0];
    const [dx, dz] = onAxis(K, 0, IRODORI.z - HZ);
    const r = Math.hypot(dx - x, dz - z) || 1;
    return [(dx - x) / r, (dz - z) / r];
  }

  enter() {
    this.s.sound.preload('turn', 'bloom');
    this.s.sound.preloadInstrument('glass');
  }
  leave() {
    this.grabbed = this.hovered = -1;
    this.hum?.level(0, 0.5);
  }
  remember(save: Save) {
    save.glass = this.pieces.map((p) => Math.round(p.turn * 1000) / 1000);
  }

  update(dt: number, here: boolean) {
    const { s } = this;
    const [cx, cz] = onAxis(K, 0, IRODORI.z);
    const away = Math.hypot(s.player.x - cx, s.player.z - cz);
    const near = away < 34 || this.closing;
    this.group.visible = near;
    s.dust.uniforms.uSpectrumPower.value = near ? this.power : 0;
    s.stone.uniforms.uSpectrumPower.value = near || away < 90 ? this.power : 0;
    if (!near) return;
    this.power += (1 - this.power) * (1 - Math.exp(-dt * 0.9));

    if (here && s.walking && !s.director.playing) {
      // Look down from behind and above, but never through the beams or walls.
      const f = new Vector3(s.player.x, 0, s.player.z).applyMatrix4(this.room);
      if (Number.isNaN(this.stand.x)) this.stand.copy(f);
      this.stand.lerp(f, 1 - Math.exp(-dt * 2.2));
      const { x, z } = this.stand;
      const out = (lx: number, y: number, lz: number, v: Vector3) => {
        const [wx, wz] = onAxis(K, lx, IRODORI.z + lz);
        v.set(wx, IRODORI.y + y, wz);
      };
      // An upright screen sees a narrow strip: look down more steeply and go along sideways.
      const tall = clamp((1 - s.engine.camera.aspect) / 0.5);
      out(clamp(x * (0.6 + 0.35 * tall), -6.5, 6.5), 6.1 + 1.6 * tall, clamp(z - 9.2, -9.7, 1), this.view.eye);
      out(x * (0.7 + 0.25 * tall), 0.4, clamp(z * 0.62 + 1.6, -5, 6), this.view.at);
      this.view.fov = 54 + 10 * tall;
      s.rig.view = this.view;
    }
    const { input } = s;
    if (!input.held) this.grabbed = -1;
    this.hovered = here && !input.touch && input.pointer.active && s.walking ? this.pick(input.pointer.x, input.pointer.y) : -1;
    let work = -1;
    if (here && input.held && this.grabbed >= 0) {
      work = this.grabbed;
      const p = this.pieces[work];
      const pull = input.held.dx * 7.5;
      p.spin += (pull / Math.max(dt, 1e-3) - p.spin) * (1 - Math.exp(-dt * 9));
    } else if (here && input.action) {
      const f = new Vector3(s.player.x, 0, s.player.z).applyMatrix4(this.room);
      let d = 1e9;
      this.pieces.forEach((p, i) => {
        const q = Math.hypot(p.x - f.x, p.z - f.z);
        if (q < d) {
          d = q;
          work = i;
        }
      });
      const p = this.pieces[work];
      p.spin += (0.7 - p.spin) * (1 - Math.exp(-dt * 4));
    }
    const lit = work >= 0 ? work : this.hovered;
    if (lit >= 0) {
      const p = this.pieces[lit];
      // The light touches the face of the glass that is being held.
      const { o } = s.ray(input.pointer.x, input.pointer.y);
      o.applyMatrix4(this.room);
      const a = Math.atan2(o.x - p.x, o.z - p.z);
      const [wx, wz] = onAxis(K, p.x + Math.sin(a) * (p.reach + 0.22), IRODORI.z + p.z + Math.cos(a) * (p.reach + 0.22));
      s.lamp.target = new Vector3(wx, IRODORI.y + Math.min(p.h * 0.62, 1.9), wz);
      if (work >= 0) s.lamp.press = Math.min(1, s.lamp.press + dt * 7);
    }
    // Until one of them has been touched, the pieces glimmer in turn.
    this.idle = work >= 0 || this.played > 0.25 ? 0 : this.idle + dt;
    const calls = here && this.idle > 2.5 ? (this.idle - 2.5) / 0.9 : -1;
    let motion = 0;
    const eye = s.rig.eye.clone().applyMatrix4(this.room);
    this.pieces.forEach((p, i) => {
      p.spin *= Math.exp(-dt * (i === work ? 0.4 : 1.9));
      if (Math.abs(p.spin) < 0.002) p.spin = 0;
      const step = Math.max(-0.16, Math.min(0.16, p.spin * dt));
      p.turn += step;
      motion += Math.abs(step);
      const call = calls >= 0 && Math.floor(calls) % (this.pieces.length + 3) === i ? 0.9 * Math.sin(Math.PI * (calls % 1)) : 0;
      p.glow += ((i === lit ? 1 : call) - p.glow) * (1 - Math.exp(-dt * 7));
      p.mesh.material.uniforms.uShape.value.w = p.glow;
      // Glass right in front of the camera gives way.
      p.mesh.material.uniforms.uSolid.value = 0.12 + 0.88 * clamp((Math.hypot(p.x - eye.x, p.z - eye.z) - p.reach - 0.9) / 1.6);
      this.set(p);
    });
    this.played += motion;
    const speed = motion / Math.max(dt, 1e-3);
    if (speed > 0.02 && !this.hum && s.sound.has('turn')) this.hum = s.sound.play('turn', { gain: 0, loop: true, echo: 0.6 });
    this.hum?.level(clamp(speed * 0.5) * 0.32, 0.12);
    this.hum?.rate(0.8 + clamp(speed * 0.3) * 0.5, 0.2);

    const f = [s.player.x, s.player.z];
    const walked = Math.hypot(f[0] - this.lastFigure[0], f[1] - this.lastFigure[1]);
    this.lastFigure = f;
    const still = motion < 1e-5 && walked < 0.002;
    this.calm = still ? this.calm + dt : 0;
    // A still scene keeps developing; a moving one forgets quickly.
    this.weight = still ? this.weight + 1 : Math.min(this.weight, motion > 1e-5 ? 5 : 16) + 1;
    if (this.weight < 900) {
      this.trace(this.rays);
      this.expose(1 / Math.min(this.weight, 420));
    }

    if (!this.awake && !this.closing && here) {
      this.long += motion > 1e-4 ? dt : 0;
      // The longer someone plays, the less it takes.
      const wanted = Math.max(0.2, 0.42 - this.long * 0.008);
      const progress = this.played < 0.25 ? 0 : clamp((this.reached - 0.05) / (wanted - 0.05));
      const c = shared.uChroma.value;
      if (c.w < 1) {
        c.x = cx;
        c.y = cz;
        c.z += (24 * progress - c.z) * (1 - Math.exp(-dt * 0.8));
      }
      if (this.reached > wanted && this.played > 2.2) void this.finish();
    }
  }

  private async finish() {
    const { s } = this;
    this.closing = true;
    s.input.held = null;
    s.sound.play('bloom', { gain: 0.8, echo: 1 });
    [57, 62, 65, 69, 74, 77, 81].forEach((n, i) => s.sound.note('glass', n + 12, { gain: 0.3, when: s.sound.now + i * 0.16, echo: 1.4 }));
    const from = shared.uChroma.value.z;
    // All pieces turn once more by themselves, and the hall fills with colour.
    await s.director.to(3.4, (t) => {
      const e = Math.sin(Math.PI * t);
      this.pieces.forEach((p, i) => (p.spin = e * (i % 2 ? -0.55 : 0.45)));
      shared.uChroma.value.z = from + (30 - from) * t;
    });
    await s.awaken(K);
    this.closing = false;
  }
}
