import {
  BufferAttribute, BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4,
  Mesh, NearestFilter, Quaternion, RedFormat, ShaderMaterial, Vector3, type IUniform,
} from 'three';
import { juice, tubes } from '../climb/wood';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import { block, geometry, hew, limb, open, surface, type Field, type P } from '../world/carve';
import { mulberry } from '../world/kit';
import { OPEN_AIR } from '../world/loose';
import { weathered } from '../world/masonry';
import { ARCH, HOME, LAND, LOGS, PILLARS, ROUND, SLAB, TREE, inland, land, slab } from './place';
import type { Fly } from './play';

const { sin, cos, PI, hypot, atan2, max, min, abs, floor } = Math;
/** Middle of the crown, and its size. */
const CROWN = new Vector3(TREE.x + 0.3, land(TREE.x, TREE.z) + 4.5, TREE.z - 0.1);
const WIDE = new Vector3(2.9, 1.75, 2.8);

/** What the low sun does not reach: long shadows of the tree, the pillars, the visitor and the dog. */
const SHADE = /* glsl */ `
const vec4 ROUND[${PILLARS.length}] = vec4[](${PILLARS.map((p) => `vec4(${p.x.toFixed(3)}, ${p.z.toFixed(3)}, ${p.r.toFixed(3)}, ${(land(p.x, p.z) + 2.6).toFixed(3)})`).join(', ')});
float pole(vec3 p, vec2 at, float r, float low, float top) {
  vec2 s = unit(uSunDir.xz), d = at - p.xz;
  float along = dot(d, s);
  float side = abs(d.x * s.y - d.y * s.x);
  float h = p.y + along * uSunDir.y / max(length(uSunDir.xz), 0.01);
  float blur = 0.04 + 0.030 * max(along, 0.0);
  return (1.0 - smoothstep(r - blur, r + blur, side)) * smoothstep(-r, r, along) * smoothstep(low - blur, low + blur, h) * (1.0 - smoothstep(top - blur, top + blur, h));
}
float sunny(vec3 p) {
  float s = 1.0;
  for (int i = 0; i < ${PILLARS.length}; i++) s *= 1.0 - pole(p, ROUND[i].xy, ROUND[i].z, -9.0, ROUND[i].w);
  s *= 1.0 - pole(p, vec2(${TREE.x.toFixed(2)}, ${TREE.z.toFixed(2)}), 0.24, -9.0, ${CROWN.y.toFixed(2)});
  /* Through the crown the light comes in spots. */
  vec3 c = vec3(${CROWN.toArray().map((v) => v.toFixed(3)).join(', ')}) - p;
  float along = max(dot(c, uSunDir), 0.0);
  float d = length((c - uSunDir * along) / vec3(${WIDE.toArray().map((v) => v.toFixed(2)).join(', ')}));
  vec2 at = (p.xz + uSunDir.xz * p.y) * vec2(0.21, 0.11) + uTime * 0.002;
#ifdef CORNERS /* they have no neighbours to choose a level by */
  float leaves = textureLod(uNoise, at, 0.0).b;
#else
  float leaves = texture(uNoise, at).b;
#endif
  s *= 1.0 - 0.86 * (1.0 - smoothstep(0.72, 1.12, d + (leaves - 0.5) * 0.9)) * step(0.01, along);
  s *= 1.0 - 0.9 * pole(p, uFigure.xz, 0.26, uFigure.y - 0.2, uFigure.y + 1.62);
  s *= 1.0 - 0.9 * pole(p, uPup.xz, 0.17, uPup.y - 0.1, uPup.y + 0.44);
  return s;
}
/** Close to the ground even the sky is dark under a body. */
float under(vec3 p) {
  vec3 a = p - uPup.xyz, b = p - uFigure;
  return (1.0 - 0.6 * (1.0 - smoothstep(0.08, 0.42, length(a.xz))) * smoothstep(-1.4, -0.1, a.y)) * (1.0 - 0.5 * (1.0 - smoothstep(0.15, 0.6, length(b.xz))) * smoothstep(-1.4, -0.1, b.y));
}`;

/* ------------------------------------------------------------ the ground */

function soil(mobile: boolean) {
  const [rows, around] = mobile ? [44, 88] : [72, 144];
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const e = 0.12;
  for (let j = 0; j <= rows; j++) {
    const r = ((LAND.r + 2.5) * j) / rows;
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * PI * 2;
      const [x, z] = [sin(a) * r, cos(a) * r];
      pos.push(x, land(x, z), z);
      const n = new Vector3(land(x - e, z) - land(x + e, z), 2 * e, land(x, z - e) - land(x, z + e)).normalize();
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    idx.push(a, a + around + 1, a + 1, a + 1, a + around + 1, a + around + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(idx);
  const mesh = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, uniforms: uniforms({}),
    vertexShader: /* glsl */ `${SAFE}
      out vec3 vWorld, vN;
      void main() { vWorld = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      ${SHADE}
      in vec3 vWorld, vN; out vec4 outColor;
      void main() {
        vec3 V = unit(cameraPosition - vWorld);
        float close = 1.0 - smoothstep(2.0, 22.0, distance(cameraPosition, vWorld));
        vec4 wide = texture(uNoise, vWorld.xz * 0.06), near = texture(uNoise, vWorld.xz * 0.37), fine = texture(uNoise, vWorld.xz * 2.3);
        float h = vWorld.y + (near.b - 0.5) * 0.20;
        float grass = smoothstep(0.34, 0.50, h);
        vec2 slope = ((near.rg - 0.5) * 0.35 + (fine.rg - 0.5) * 0.55 * close) * mix(0.55, 1.0, grass);
        vec3 n = unit(vN + vec3(-slope.x, 0.0, -slope.y));
        vec3 sand = vec3(0.47, 0.40, 0.30) * (0.86 + 0.28 * fine.b * close + 0.2 * (wide.b - 0.5));
        vec3 green = mix(vec3(0.060, 0.082, 0.034), vec3(0.120, 0.142, 0.052), near.b) * (0.8 + 0.5 * wide.b);
        float damp = 1.0 - smoothstep(0.02, 0.16, vWorld.y + (near.b - 0.5) * 0.06);
        sand *= mix(1.0, 0.42, damp);
        vec3 albedo = mix(sand, green, grass);
        float sun = sunny(vWorld);
        vec3 E = openSky(n) * under(vWorld) + openSun(n) * sun * 1.15 + lampLight(vWorld, n);
        vec3 c = albedo * E;
        c += atmosphere(reflect(-V, n)) * 0.30 * damp * (0.06 + 0.94 * pow(1.0 - sat(dot(V, n)), 5.0));
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------- the grass */

/** Cells of the map in which every step leaves its moment. */
const CELLS = 128;
const SPAN = 36;

class Grass {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private pressed = new DataTexture(new Float32Array(CELLS * CELLS).fill(-1e3), CELLS, CELLS, RedFormat, FloatType);

  constructor(mobile: boolean) {
    this.pressed.minFilter = this.pressed.magFilter = NearestFilter;
    this.pressed.needsUpdate = true;
    const blades = mobile ? 7 : 9;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let b = 0; b < blades; b++) {
      const o = pos.length / 3;
      for (const [x, y] of [[-1, 0], [1, 0], [-0.74, 0.55], [0.74, 0.55], [0, 1]]) pos.push(x, y, b);
      idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    // One flower with five petals and a heart, on a stalk that is a blade.
    for (let p = 0; p < 5; p++) {
      const o = pos.length / 3;
      for (const [x, y] of [[0, 0.1], [-0.36, 0.62], [0, 1], [0.36, 0.62]]) pos.push(x, y, 100 + p);
      idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 2);
    }
    const rnd = mulberry(77);
    const at: number[] = [];
    const kind: number[] = [];
    const n = mobile ? 6200 : 17000;
    for (let i = 0; i < n * 1.6 && at.length < n * 4; i++) {
      const r = Math.sqrt((i + 0.5) / (n * 1.35)) * (LAND.r - 1);
      const a = i * 2.39996323;
      const [x, z] = [sin(a) * r + (rnd() - 0.5) * 0.2, cos(a) * r + (rnd() - 0.5) * 0.2];
      const y = land(x, z);
      if (y < 0.36 + rnd() * 0.16 || inland(x, z) < 0.4) continue;
      if (hypot(x - SLAB.x, z - SLAB.z) < SLAB.r - 0.12) continue;
      // Higher where nobody walks: round the stones, at the edges of the sand and of the pond.
      const hide = max(...[...ROUND, SLAB].map((o) => 1 - max(0, hypot(x - o.x, z - o.z) - o.r) / 0.7), 0);
      const patch = 0.5 + 0.5 * sin(x * 0.9 + 2 * sin(z * 0.5)) * cos(z * 0.7 + sin(x * 0.4));
      at.push(x, y - 0.012, z, (0.085 + 0.075 * rnd() + 0.05 * patch) * (1 + 0.9 * hide));
      const flowers = 0.5 + 0.5 * sin(x * 0.55 + 1.3) * sin(z * 0.62 + 0.4);
      kind.push(rnd(), rnd() < 0.05 + 0.34 * flowers ** 3 ? 1 + floor(rnd() * 3) : 0);
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute('aKind', new InstancedBufferAttribute(new Float32Array(kind), 2));
    g.instanceCount = at.length / 4;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: uniforms({ uPressed: { value: this.pressed } as IUniform, uWidth: { value: mobile ? 0.0135 : 0.0095 } }),
      vertexShader: /* glsl */ `
#define CORNERS
        ${GLSL}
        ${SHADE}
        uniform sampler2D uPressed; uniform float uWidth;
        in vec4 aAt; in vec2 aKind;
        out vec3 vWorld, vN; out vec4 vInfo; out float vHue;
        void main() {
          float id = position.z;
          bool petal = id > 99.0;
          vWorld = vec3(0.0); vN = vec3(0.0, 1.0, 0.0); vInfo = vec4(0.0); vHue = 0.0;
          if (petal && aKind.y < 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          bool stalk = id < 0.5 && aKind.y > 0.5;
          vec3 h = hash31(aAt.x * 13.1 + aAt.z * 71.7 + (petal ? 0.0 : id) * 3.7);
          float turn = h.x * 6.2832;
          vec3 lean = vec3(cos(turn), 0.0, sin(turn));
          vec3 root = aAt.xyz + vec3(cos(turn * 3.0), 0.0, sin(turn * 3.0)) * 0.12 * h.z;
          /* Where somebody has run the grass lies down, and gets up again little by little. */
          float since = uTime - texelFetch(uPressed, clamp(ivec2((aAt.xz / ${SPAN.toFixed(1)} + 0.5) * ${CELLS.toFixed(1)}), 0, ${CELLS - 1}), 0).r;
          float down = 0.72 * (1.0 - smoothstep(2.0, 26.0, since)) * smoothstep(0.0, 0.12, since);
          float tall = aAt.w * (0.6 + 0.65 * h.y);
          if (petal || stalk) tall = aAt.w * 1.12 + 0.05;
          float up = petal ? 1.0 : position.y;
          vec2 w = aAt.xz * 0.16 - vec2(0.35, 0.8) * uTime * 0.30;
          float gust = textureLod(uNoise, w * 0.35, 0.0).b;
          vec3 breeze = vec3(0.35, 0.0, 0.9) * (0.10 + 0.95 * gust * gust + 0.12 * sin(uTime * 3.1 + aAt.x * 1.7 + h.x * 5.0));
          vec3 a = root - uPup.xyz, b = root - uFigure;
          vec3 push = vec3(a.x, 0.0, a.z) * exp(-dot(a.xz, a.xz) * 13.0) * 6.0 * step(abs(a.y), 0.5) + vec3(b.x, 0.0, b.z) * exp(-dot(b.xz, b.xz) * 5.0) * 2.4;
          vec3 bend = lean * (0.30 + 0.5 * h.z) * (petal || stalk ? 0.3 : 1.0) + breeze * 0.42 + push + lean * down * 1.6;
          float flat1 = 1.0 - down;
          vec3 p = root + vec3(0.0, tall * up * flat1, 0.0) + bend * tall * up * up;
          p.y -= tall * up * up * min(0.55, dot(bend, bend) * 0.16) * flat1;
          float away = distance(cameraPosition, aAt.xyz);
          vec3 side = unit(cross(vec3(0.0, 1.0, 0.0), cameraPosition - root) + lean * 0.35);
          vN = unit(lean * 0.8 + vec3(0.0, 0.9, 0.0));
          vInfo = vec4(position.y, sunny(root + vec3(0.0, tall * up, 0.0)), under(root), petal ? 1.0 : 0.0);
          vHue = petal ? aKind.y : aKind.x;
          if (petal) {
            float t = (id - 100.0) * 1.25664 + turn;
            vec3 out1 = vec3(cos(t), 0.30, sin(t)), across = vec3(-sin(t), 0.0, cos(t));
            p += (out1 * position.y + across * position.x) * 0.0135 * (0.8 + 0.6 * h.y) * (1.0 + min(away, 14.0) * 0.09);
            vN = unit(vec3(-out1.x * 0.4, 1.0, -out1.z * 0.4));
          } else p += side * position.x * uWidth * (stalk ? 0.4 : 1.0) * (1.0 - 0.7 * position.y) * (1.0 + away * 0.05);
          vWorld = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        in vec3 vWorld, vN; in vec4 vInfo; in float vHue; out vec4 outColor;
        void main() {
          vec3 n = unit(vN), V = unit(cameraPosition - vWorld);
          vec3 albedo = mix(vec3(0.060, 0.088, 0.032), mix(vec3(0.165, 0.225, 0.070), vec3(0.230, 0.235, 0.085), vHue), vInfo.x);
          if (vInfo.w > 0.5) albedo = mix(vec3(0.82, 0.62, 0.20), vHue < 1.5 ? vec3(0.86, 0.86, 0.84) : vHue < 2.5 ? vec3(0.88, 0.76, 0.30) : vec3(0.60, 0.56, 0.86), smoothstep(0.15, 0.42, vInfo.x));
          /* Every blade is a small window when the sun stands behind it. */
          float behind = pow(sat(dot(-V, uSunDir)), 3.0);
          vec3 sun = vec3(2.6, 1.42, 0.68) * smoothstep(0.35, 1.0, uDawn) * vInfo.y;
          vec3 E = openSky(n) * vInfo.z * (vInfo.w > 0.5 ? 1.0 : 0.35 + 0.65 * vInfo.x) + sun * (0.22 + 0.34 * sat(dot(n, uSunDir))) * (0.4 + 0.6 * vInfo.x) + lampLight(vWorld, n);
          vec3 c = albedo * E + albedo * vec3(1.15, 1.3, 0.5) * sun * behind * vInfo.x * (vInfo.w > 0.5 ? 0.4 : 1.1);
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
  }

  /** Something has gone over it, or lies on it. */
  press(x: number, z: number, r = 0.16) {
    const c = (v: number) => floor((v / SPAN + 0.5) * CELLS);
    const a = this.pressed.image.data as Float32Array;
    for (let j = c(z - r); j <= c(z + r); j++) for (let i = c(x - r); i <= c(x + r); i++) if (i >= 0 && j >= 0 && i < CELLS && j < CELLS) a[i + j * CELLS] = shared.uTime.value;
    this.pressed.needsUpdate = true;
  }
  /** All of it stands. */
  rise() {
    (this.pressed.image.data as Float32Array).fill(-1e3);
    this.pressed.needsUpdate = true;
  }
}

/* -------------------------------------------------------------- the tree */

function tree(mobile: boolean) {
  const rnd = mulberry(2026);
  const parts: { from: Vector3; bend: Vector3; to: Vector3; r0: number; r1: number }[] = [];
  const tips: Vector3[] = [];
  const foot = new Vector3(TREE.x, land(TREE.x, TREE.z) - 0.3, TREE.z);
  const grow = (from: Vector3, way: Vector3, long: number, r: number, depth: number) => {
    const side = new Vector3(rnd() - 0.5, rnd() * 0.4 - 0.2, rnd() - 0.5).multiplyScalar(0.6);
    const to = from.clone().addScaledVector(way, long).addScaledVector(side, long * 0.4);
    const bend = from.clone().addScaledVector(way, long * 0.5).addScaledVector(side, -long * 0.25);
    const thin = r * 0.62;
    parts.push({ from, bend, to, r0: r, r1: thin });
    if (depth < 2) tips.push(to, from.clone().lerp(to, 0.55));
    if (!depth) return;
    const on = to.clone().sub(bend).normalize();
    const u = new Vector3(0.1, 1, 0).cross(on).normalize();
    const v = on.clone().cross(u);
    const n = depth > 3 ? 4 : 3;
    const turn = rnd() * PI * 2;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * PI * 2 + rnd() * 0.5;
      const wide = depth > 3 ? 0.75 : 0.55 + rnd() * 0.35;
      const next = on.clone().multiplyScalar(cos(wide)).addScaledVector(u, sin(wide) * cos(a)).addScaledVector(v, sin(wide) * sin(a));
      next.y += depth > 2 ? 0.05 : -0.1;
      grow(to.clone(), next.normalize(), long * (depth > 3 ? 0.72 : 0.7) * (0.85 + rnd() * 0.3), thin * 0.86, depth - 1);
    }
  };
  grow(foot, new Vector3(0.10, 1, -0.05).normalize(), 2.5, 0.31, 4);
  const own = juice();
  own.uGrow.value = own.uCrown.value = 9;
  const kept = mobile ? parts.filter((p) => p.r0 > 0.02) : parts;
  const boughs = tubes(own, kept.length, 4, mobile ? 6 : 9);
  kept.forEach((p, i) => {
    boughs.from.setXYZW(i, p.from.x, p.from.y, p.from.z, p.r0 * (i ? 1 : 1.35));
    boughs.bend.setXYZW(i, p.bend.x, p.bend.y, p.bend.z, 3);
    boughs.to.setXYZW(i, p.to.x, p.to.y, p.to.z, p.r1);
  });

  // Leaves in small bunches, each of them folded along its middle.
  const pos: number[] = [];
  const idx: number[] = [];
  for (let l = 0; l < 6; l++) {
    const o = pos.length / 3;
    for (const [x, y] of [[0, 0], [-0.42, 0.45], [0, 0.5], [0.42, 0.45], [0, 1]]) pos.push(x, y, l);
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 4, o, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const at: number[] = [];
  const each = mobile ? 9 : 17;
  for (const t of tips) for (let i = 0; i < each; i++) {
    const [x, y, z] = [t.x + (rnd() - 0.5) * 1.15, t.y + (rnd() - 0.4) * 0.85, t.z + (rnd() - 0.5) * 1.15];
    at.push(x, y, z, rnd());
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(at), 4));
  g.instanceCount = at.length / 4;
  const leaves = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, uniforms: uniforms({ uLong: { value: mobile ? 0.27 : 0.2 } }),
    vertexShader: /* glsl */ `
      ${GLSL}
      in vec4 aAt; uniform float uLong;
      out vec3 vWorld, vN; out vec3 vInfo;
      void main() {
        vec3 h = hash31(aAt.w * 913.0 + position.z * 17.3), k = hash31(aAt.w * 411.0 + position.z * 5.1);
        float t = h.x * 6.2832;
        vec3 way = unit(vec3(cos(t), -0.25 + 0.8 * (h.y - 0.5), sin(t)));
        float gust = textureLod(uNoise, aAt.xz * 0.05 - vec2(0.35, 0.8) * uTime * 0.10, 0.0).b;
        way = unit(way + vec3(0.35, 0.1, 0.9) * (0.5 * gust + 0.14 * sin(uTime * (2.4 + h.z * 2.0) + aAt.w * 40.0)));
        vec3 side = unit(cross(way, vec3(0.2 * k.x, 1.0, 0.2 * k.y)));
        vec3 face = cross(side, way);
        float s = uLong * (0.7 + 0.6 * k.z);
        vec3 p = aAt.xyz + (k - 0.5) * 0.42 + way * position.y * s + side * position.x * s + face * (abs(position.x) * 0.35 - position.y * position.y * 0.22) * s;
        vN = unit(face + side * position.x * 0.8); vWorld = p;
        vec3 c = (p - vec3(${CROWN.toArray().map((v) => v.toFixed(3)).join(', ')})) / vec3(${WIDE.toArray().map((v) => v.toFixed(2)).join(', ')});
        vInfo = vec3(smoothstep(0.25, 1.1, length(c)), h.z, sat(0.55 + 0.5 * dot(c, uSunDir)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      in vec3 vWorld, vN; in vec3 vInfo; out vec4 outColor;
      void main() {
        vec3 n = unit(vN), V = unit(cameraPosition - vWorld);
        if (dot(n, V) < 0.0) n = -n;
        vec3 albedo = mix(vec3(0.085, 0.130, 0.040), vec3(0.190, 0.215, 0.060), vInfo.y);
        vec3 sun = vec3(2.6, 1.42, 0.68) * smoothstep(0.35, 1.0, uDawn) * vInfo.z * (0.35 + 0.65 * vInfo.x);
        vec3 c = albedo * (openSky(n) * (0.30 + 0.70 * vInfo.x) + sun * sat(dot(n, uSunDir)) + lampLight(vWorld, n));
        c += albedo * vec3(1.2, 1.35, 0.45) * sun * (sat(dot(-n, uSunDir)) * 0.55 + 0.5 * pow(sat(dot(-V, uSunDir)), 4.0));
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  }));
  leaves.frustumCulled = false;
  return [boughs.mesh, leaves];
}

/* ------------------------------------------------------------ the stones */

const turned = new Quaternion();
const put = (x: number, y: number, z: number, yaw: number) => new Matrix4().compose(new Vector3(x, y, z), turned.setFromAxisAngle(new Vector3(0, 1, 0), yaw).clone(), new Vector3(1, 1, 1));
const level = land(ARCH.x, ARCH.z);

const column = (r: number, long: number): Field => (x, y, z) => {
  const a = atan2(x, y - r);
  // Fluted, broken off at one end.
  const d = hypot(x, y - r) - r + 0.014 * (0.5 + 0.5 * cos(a * 14));
  return max(d, abs(z) - long + 0.10 * sin(a * 2 + 1) * (z > 0 ? 1 : 0.2)) + (abs(abs(z) - long * 0.36) < 0.02 ? 0.012 : 0);
};
const SHAPES: { f: Field; from: P; to: P; h: number; cuts: [number, number]; at: Matrix4[] }[] = [
  {
    f: (x, y, z) => max(hypot(x, z) - SLAB.r - 0.05 * sin(atan2(x, z) * 5), abs(y + 0.06) - SLAB.high - 0.05),
    from: [-1.25, -0.6, -1.25], to: [1.25, 0.5, 1.25], h: 0.055, cuts: [26, 0.05],
    at: [put(SLAB.x, slab - SLAB.high + 0.012, SLAB.z, 0.4)],
  },
  ...LOGS.map((l, i) => ({
    f: column(l.r, l.long), from: [-l.r - 0.1, -0.1, -l.long - 0.15] as P, to: [l.r + 0.1, l.r * 2 + 0.1, l.long + 0.15] as P, h: 0.04, cuts: [8, 0.02 + i * 0.01] as [number, number],
    at: [put(l.x, land(l.x, l.z) - 0.05, l.z, l.a)],
  })),
  {
    f: (x, y, z) => min(limb([abs(x), y, z], [ARCH.half, -0.5, 0], [ARCH.half, 2.3, 0], ARCH.r, ARCH.r * 0.86), block([x, y, z], [0, 2.52, 0], [ARCH.half + 0.62, 0.2, 0.36], 0.05), block([abs(x), y, z], [ARCH.half, 0.02, 0], [0.37, 0.2, 0.37], 0.05)),
    from: [-1.8, -0.5, -0.5], to: [1.8, 2.9, 0.5], h: 0.06, cuts: [12, 0.05],
    at: [put(ARCH.x, level, ARCH.z, ARCH.a)],
  },
  {
    f: (x, y, z) => min(
      block([x, y, z], [0, 0.32, 0], [0.24, 0.5, 0.24], 0.05), block([x, y, z], [0, 1.44, 0], [0.36 - 0.12 * (y - 1.3), 0.13, 0.36 - 0.12 * (y - 1.3)], 0.04),
      limb([abs(x), y, abs(z)], [0.2, 0.7, 0.2], [0.2, 1.4, 0.2], 0.05),
    ),
    from: [-0.5, -0.4, -0.5], to: [0.5, 1.7, 0.5], h: 0.05, cuts: [5, 0.03],
    at: [put(HOME.x, land(HOME.x, HOME.z), HOME.z, HOME.a)],
  },
];

/* ------------------------------------------------------- the butterflies */

const HUES = [[0.92, 0.92, 0.90], [0.92, 0.80, 0.34], [0.46, 0.58, 0.92], [0.90, 0.90, 0.95], [0.95, 0.62, 0.30], [0.72, 0.62, 0.95], [0.94, 0.90, 0.66]];

class Flies {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private at: InstancedBufferAttribute;
  private yaw: number[] = [];

  constructor(count: number) {
    const pos: number[] = [];
    const idx: number[] = [];
    for (const side of [-1, 1]) {
      const o = pos.length / 3;
      for (const [x, z] of [[0, 0.30], [0.55, 0.72], [1, 0.55], [0.92, 0.12], [0.5, 0], [0.78, -0.35], [0.5, -0.72], [0.1, -0.45]]) pos.push(x * side, 0, z);
      for (let i = 1; i < 7; i++) idx.push(o, o + i, o + i + 1);
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    this.at = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    g.setAttribute('aAt', this.at);
    g.setAttribute('aHue', new InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, (_, i) => HUES[i % HUES.length]).flat()), 3));
    g.instanceCount = count;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: uniforms({}),
      vertexShader: /* glsl */ `
        ${GLSL}
        in vec4 aAt; in vec3 aHue;
        out vec3 vWorld, vHue, vN; out vec2 vQ;
        void main() {
          float id = float(gl_InstanceID);
          /* A few strokes, and then a little way on open wings. */
          float beat = uTime * (19.0 + id) + id * 2.0;
          float glide = smoothstep(0.55, 0.9, sin(uTime * 1.3 + id * 1.7));
          float lift = mix(0.35 + 1.0 * sin(beat), 0.45, glide);
          float s = sign(position.x), x = abs(position.x);
          vec3 q = vec3(s * x * cos(lift), x * sin(lift), position.z * 0.86) * 0.062;
          float c = cos(aAt.w), n = sin(aAt.w);
          vWorld = aAt.xyz + vec3(q.x * c + q.z * n, q.y, -q.x * n + q.z * c);
          vN = vec3(-s * sin(lift) * c, cos(lift), s * sin(lift) * n);
          vHue = aHue; vQ = vec2(x, position.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        in vec3 vWorld, vHue, vN; in vec2 vQ; out vec4 outColor;
        void main() {
          vec3 n = unit(vN);
          float rim = smoothstep(0.72, 1.0, length(vQ * vec2(0.95, 1.0)));
          vec3 albedo = vHue * mix(1.0, 0.32, rim) * (vQ.x < 0.07 ? 0.15 : 1.0);
          vec3 E = openSky(n) * 0.7 + openSky(-n) * 0.4 + openSun(n) * 0.7 + openSun(-n) * 0.7 + lampLight(vWorld, n);
          outColor = vec4(develop(applyFog(albedo * E, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
  }
  update(flies: Fly[]) {
    flies.forEach((f, i) => {
      if (hypot(f.vx, f.vz) > 0.1) {
        const d = atan2(f.vx, f.vz) - (this.yaw[i] ?? 0);
        this.yaw[i] = (this.yaw[i] ?? 0) + atan2(sin(d), cos(d)) * 0.08;
      }
      this.at.setXYZW(i, f.x, f.y, f.z, this.yaw[i] ?? 0);
    });
    this.at.needsUpdate = true;
  }
}

/** Everything of the meadow that can be seen, except the dog. */
export async function build(mobile: boolean, count: number, wait: () => Promise<unknown>) {
  const group = new Group();
  const { material, fires } = weathered();
  for (const [i, { f, from, to, h, cuts, at }] of SHAPES.entries()) {
    const rough = hew(f, from, to, cuts[0], cuts[1], 90 + i);
    const { pos, idx } = await surface(rough, from, to, mobile ? h * 1.3 : h, wait);
    const g = geometry(pos, idx, { aShade: { size: 2, of: (x, y, z, n) => [0.25 + 0.75 * open(rough, x, y, z, n, [0.08, 0.2, 0.4]), 0] } }, rough, 0.012);
    const mesh = new InstancedMesh(g, material, at.length);
    at.forEach((m, j) => mesh.setMatrixAt(j, m));
    mesh.frustumCulled = false;
    group.add(mesh);
    await wait();
  }
  const grass = new Grass(mobile);
  await wait();
  const wood = tree(mobile);
  const flies = new Flies(count);
  group.add(soil(mobile), grass.mesh, ...wood, flies.mesh);
  return { group, fires, grass, flies };
}
