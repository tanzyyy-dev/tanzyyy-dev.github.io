import { BufferAttribute, BufferGeometry, DynamicDrawUsage, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { GLSL, uniforms } from '../core/shared';
import { mulberry } from '../world/kit';
import { OPEN_AIR } from '../world/loose';
import { trunk, type Pad } from './course';

const { sin, cos, PI, max, min } = Math;

/** Old wood: ridges along it, moss where the sky falls on it, and light that rises in its cracks. */
const BARK = /* glsl */ `
uniform float uSap, uCarry;
vec3 bark(vec3 world, vec3 N, vec2 uv, float old) {
  vec3 V = normalize(cameraPosition - world);
  float close = smoothstep(30.0, 4.0, distance(cameraPosition, world));
  vec4 a = texture(uNoise, uv * vec2(0.62, 0.085));
  vec4 b = texture(uNoise, uv * vec2(1.9, 0.30));
  vec4 f = texture(uNoise, uv * vec2(4.2, 1.7));
  vec3 T = normalize(cross(vec3(0.03, 1.0, 0.02), N));
  vec3 n = normalize(N - (T * ((a.r - 0.5) * 1.3 + (b.r - 0.5) * 1.1) + vec3(0.0, 1.0, 0.0) * (f.g - 0.5) * 0.7 * close) * old);
  float crack = smoothstep(0.40, 0.24, a.b * 0.55 + b.b * 0.5);
  vec3 albedo = mix(vec3(0.150, 0.126, 0.112), vec3(0.205, 0.182, 0.160), b.b) * (0.7 + 0.6 * f.b) * (1.0 - 0.72 * crack * old);
  vec4 g = texture(uNoise, world.xz * 0.9 + world.y * 0.31);
  float moss = smoothstep(0.50, 0.86, texture(uNoise, uv * vec2(0.30, 0.17)).b + 0.40 * n.y + 0.28 * (f.b - 0.5) + 0.2 * (g.b - 0.5)) * old;
  albedo = mix(albedo, mix(vec3(0.062, 0.078, 0.048), vec3(0.120, 0.142, 0.082), g.b) * (0.6 + 0.8 * f.b), moss * 0.8);
  vec3 E = openSky(n) * 0.82 + openSun(n) + lampLight(world, n);
  vec3 c = albedo * E;
  c += atmosphere(reflect(-V, n)) * 0.07 * pow(1.0 - sat(dot(N, V)), 3.0);
  /* What the tree drinks rises to its tip. */
  float d = world.y - uSap;
  float wave = exp(-d * d * (d > 0.0 ? 0.5 : 0.022)) * uCarry;
  float line = a.b * 0.6 + b.b * 0.46;
  float thin = smoothstep(0.022, 0.0, abs(line - 0.40)) + 0.22 * smoothstep(0.09, 0.0, abs(line - 0.40));
  thin *= smoothstep(0.35, 0.65, texture(uNoise, uv * vec2(0.5, 0.05) - vec2(0.0, uTime * 0.05)).b);
  c += vec3(1.0, 0.80, 0.48) * thin * (wave * 1.5 + 0.03) * old;
  return c;
}`;

/** The trunk: as high as it has grown, and pointed where it still grows. */
function stem(top: number, own: ReturnType<typeof juice>, mobile: boolean) {
  const [around, rows] = mobile ? [40, 110] : [72, 190];
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    // Closer together near the roots.
    const y = -0.6 + (top + 0.6) * (t * 0.8 + 0.2 * t * t);
    for (let i = 0; i <= around; i++) pos.push((i / around) * 2 * PI, y, 0);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    idx.push(a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  const mesh = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, uniforms: own,
    vertexShader: /* glsl */ `
      ${GLSL}
      uniform float uGrow;
      out vec3 vWorld, vN; out vec2 vUv; out float vR;
      vec3 at(float a, float y) {
        /* A seedling is slender; only what has grown high is stout as well. */
        float taper = pow(sat((uGrow - y) / 9.0), 0.7) * mix(0.10, 1.0, smoothstep(2.0, 9.0, uGrow));
        float h = min(y, uGrow), low = max(h, 0.0);
        float r = 1.15 + 1.75 * exp(-low / 26.0) + 1.5 * exp(-low / 1.6);
        float w = a + low * 0.045;
        float ridge = 0.075 * sin(w * 5.0 + 0.8 * sin(low * 0.21)) + 0.045 * sin(w * 9.0 - low * 0.12) + 0.03 * sin(w * 14.0 + low * 0.3);
        r *= 1.0 + ridge - 0.04;
        /* Roots stand out like the feet of a tent. */
        r += 1.9 * exp(-low / 0.75) * pow(sat(0.5 + 0.5 * sin(a * 7.0 + 1.5)), 3.0) + step(h, 0.0) * 0.8;
        r *= taper;
        return vec3(sin(a) * r, h, cos(a) * r);
      }
      void main() {
        float a = position.x, y = position.y;
        vec3 p = at(a, y), q = at(a + 0.03, y), u = at(a, y + 0.12);
        vN = normalize(cross(q - p, u - p) + vec3(sin(a), 0.0, cos(a)) * 1e-5);
        vR = length(p.xz); vWorld = p; vUv = vec2(a * 2.2, y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      ${BARK}
      uniform float uGrow;
      in vec3 vWorld, vN; in vec2 vUv; in float vR; out vec4 outColor;
      void main() {
        float tip = smoothstep(7.0, 0.0, uGrow - vWorld.y) * uCarry;
        vec3 c = bark(vWorld, normalize(vN), vUv, smoothstep(0.03, 0.5, vR));
        c += vec3(0.80, 0.92, 0.52) * tip * tip * 0.5;
        /* Wet where the sea reaches it. */
        c *= mix(0.45, 1.0, smoothstep(0.05, 0.55, vWorld.y));
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

export const juice = () => uniforms({ uGrow: { value: 0 }, uSap: { value: -9 }, uCarry: { value: 0 }, uCrown: { value: 0 } });

/** A tube bent once between two places; thousands of vertices for one call. */
export function tubes(own: ReturnType<typeof juice>, count: number, along: number, around: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= along; j++) for (let i = 0; i <= around; i++) pos.push(j / along, i / around, 0);
  for (let j = 0; j < along; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    idx.push(a, a + around + 1, a + 1, a + 1, a + around + 1, a + around + 2);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  const at = (n: number) => new InstancedBufferAttribute(new Float32Array(count * n), n).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  const [from, bend, to] = [at(4), at(4), at(4)];
  g.setAttribute('aFrom', from);
  g.setAttribute('aBend', bend);
  g.setAttribute('aTo', to);
  g.instanceCount = count;
  const mesh = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, uniforms: own,
    vertexShader: /* glsl */ `
      ${GLSL}
      in vec4 aFrom, aBend, aTo; /* place and thickness; place and moment (0 to 1) or how far it has grown (2 and more); place and thickness */
      uniform float uCrown;
      out vec3 vWorld, vN; out vec2 vUv; out float vR;
      void main() {
        float grown = aBend.w >= 2.0 ? aBend.w - 2.0 : sat((uCrown - aBend.w) * 7.0);
        float t = position.x * grown, a = position.y * 6.2831853;
        vec3 p = mix(mix(aFrom.xyz, aBend.xyz, t), mix(aBend.xyz, aTo.xyz, t), t);
        vec3 d = normalize(mix(aBend.xyz - aFrom.xyz, aTo.xyz - aBend.xyz, t) + vec3(1e-4, 2e-4, 0.0));
        vec3 u = normalize(cross(d, abs(d.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), v = cross(u, d);
        float r = mix(aFrom.w, aTo.w, t) * sat(grown * 3.0) * (1.0 + 0.10 * sin(a * 3.0 + aFrom.x * 7.0 + t * 2.0));
        r *= mix(1.0, 0.25, smoothstep(0.8, 1.0, position.x) * (1.0 - step(0.999, grown)));
        vN = u * cos(a) + v * sin(a);
        vWorld = p + vN * r; vR = r;
        vUv = vec2(position.y * max(r, 0.05) * 14.0, t * distance(aFrom.xyz, aTo.xyz) + aFrom.y);
        gl_Position = grown > 0.0 ? projectionMatrix * viewMatrix * vec4(vWorld, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      ${BARK}
      in vec3 vWorld, vN; in vec2 vUv; in float vR; out vec4 outColor;
      void main() {
        vec3 c = bark(vWorld, normalize(vN), vUv, smoothstep(0.02, 0.22, vR));
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, from, bend, to };
}

export interface Tip { x: number; y: number; z: number; dx: number; dy: number; dz: number }

/** The boughs above the last knot, each with the moment at which it leaves the one before. */
function crown(top: number) {
  const rnd = mulberry(4711);
  const parts: { from: Vector3; bend: Vector3; to: Vector3; r0: number; r1: number; born: number }[] = [];
  const tips: Tip[] = [];
  const spread = (from: Vector3, way: Vector3, long: number, r: number, born: number, depth: number) => {
    const side = new Vector3(rnd() - 0.5, rnd() * 0.5 - 0.1, rnd() - 0.5).multiplyScalar(0.5);
    const to = from.clone().addScaledVector(way, long).addScaledVector(side, long * 0.45);
    const bend = from.clone().addScaledVector(way, long * 0.5).addScaledVector(side, -long * 0.18);
    const thin = r * (depth ? 0.62 : 0.3);
    parts.push({ from, bend, to, r0: r, r1: thin, born });
    const on = to.clone().sub(bend).normalize();
    // Blossom sits along the outer half of the thin ones.
    if (depth < 3) for (const t of depth ? [0.7] : [0.35, 0.68, 1]) {
      const p = from.clone().lerp(bend, t).lerp(bend.clone().lerp(to, t), t);
      tips.push({ x: p.x, y: p.y, z: p.z, dx: on.x, dy: on.y + 0.35, dz: on.z });
    }
    if (!depth) return;
    const n = depth > 3 ? 3 : 2 + (rnd() < 0.55 ? 1 : 0);
    const turn = rnd() * PI * 2;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * PI * 2;
      const wide = 0.5 + rnd() * 0.45;
      const u = new Vector3(0, 1, 0).cross(on).normalize();
      const v = on.clone().cross(u);
      const next = on.clone().multiplyScalar(cos(wide)).addScaledVector(u, sin(wide) * cos(a)).addScaledVector(v, sin(wide) * sin(a));
      // The strong ones rise, the thin ones hang.
      next.y += depth > 3 ? 0.16 : -0.22;
      next.normalize();
      spread(to.clone(), next, long * (0.68 + rnd() * 0.16), thin * 0.92, born + 0.13, depth - 1);
    }
  };
  for (let i = 0; i < 9; i++) {
    const y = top + 3.6 + i * 1.25;
    const a = i * 2.4 + 1.1;
    const steep = 0.10 + i * 0.09;
    const r = trunk(y) * 0.1;
    spread(new Vector3(sin(a) * r, y, cos(a) * r), new Vector3(sin(a) * cos(steep), sin(steep), cos(a) * cos(steep)), 8.4 - i * 0.5, 0.62 - i * 0.032, 0.02 * i, 4);
  }
  return { parts, tips };
}

/** Where the light of a knot hangs. */
export const lantern = (p: Pad) => {
  const r = p.r - p.wide * 0.68;
  return { x: sin(p.a + 0.1) * r, y: p.y + 1.05, z: cos(p.a + 0.1) * r };
};

const THICK: Record<Pad['kind'], [number, number]> = { shelf: [0.42, 0.36], leaf: [0.17, 0.09], bud: [0.24, 0.2], bough: [0.5, 0.42], knot: [0.62, 0.55], down: [0, 0] };

export class Wood {
  group = new Group();
  tips: Tip[];
  uniforms = juice();
  private stalks;
  readonly height: number;

  constructor(pads: Pad[], top: number, mobile: boolean) {
    this.height = top + 15;
    this.stalks = tubes(this.uniforms, pads.length + pads.filter((p) => p.kind === 'knot').length, 9, mobile ? 6 : 9);
    const { parts, tips } = crown(top);
    this.tips = tips;
    const keep = mobile ? parts.filter((p) => p.r0 > 0.035) : parts;
    const boughs = tubes(this.uniforms, keep.length, 3, mobile ? 4 : 6);
    keep.forEach((p, i) => {
      boughs.from.setXYZW(i, p.from.x, p.from.y, p.from.z, p.r0);
      boughs.bend.setXYZW(i, p.bend.x, p.bend.y, p.bend.z, min(0.85, p.born));
      boughs.to.setXYZW(i, p.to.x, p.to.y, p.to.z, p.r1);
    });
    this.group.add(stem(this.height, this.uniforms, mobile), this.stalks.mesh, boughs.mesh);
  }

  /** The stalks follow what they carry. */
  update(pads: Pad[]) {
    const { from, bend, to } = this.stalks;
    pads.forEach((p, i) => {
      const [r0, r1] = THICK[p.kind];
      const sag = p.kind === 'leaf' ? 1.7 : 1.1;
      const a = p.a - 0.22;
      const r = trunk(p.rest - sag) * 0.45;
      const deep = p.kind === 'leaf' ? 0.13 * p.wide : p.kind === 'bough' ? 0.4 : 0.36;
      from.setXYZW(i, sin(a) * r, p.rest - sag - 0.5, cos(a) * r, r0 * 1.25);
      bend.setXYZW(i, sin(p.a - 0.04) * p.r * 0.72, p.rest - sag - 0.25, cos(p.a - 0.04) * p.r * 0.72, r0 && p.id ? 2 + min(1, p.grown * 1.6) : 2);
      to.setXYZW(i, p.x, p.y - deep, p.z, r1);
      if (p.id) return;
      // The first one has a root of its own.
      from.setXYZW(i, p.x * 0.8, -1, p.z * 0.8, 0.9);
      bend.setXYZW(i, p.x * 0.96, 0, p.z * 0.96, 3);
    });
    // Every knot holds its light on a thin shoot.
    pads.filter((p) => p.kind === 'knot').forEach((p, k) => {
      const i = pads.length + k;
      const l = lantern(p);
      const [ox, oz] = [sin(p.a), cos(p.a)];
      from.setXYZW(i, l.x - ox * 0.24, p.y - 0.1, l.z - oz * 0.24, 0.05);
      bend.setXYZW(i, l.x - ox * 0.5, l.y + 0.5, l.z - oz * 0.5, p.id ? 2 + max(0, p.grown * 2 - 1) : 3);
      to.setXYZW(i, l.x, l.y + 0.1, l.z, 0.014);
    });
    from.needsUpdate = bend.needsUpdate = to.needsUpdate = true;
  }
}
