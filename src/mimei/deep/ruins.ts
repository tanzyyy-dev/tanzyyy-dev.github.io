import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DoubleSide, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh,
  Quaternion, ShaderMaterial, SphereGeometry, Vector2, Vector3, type IUniform,
} from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { block, carve, geometry, hew, limb, open, smin, type Field, type P } from '../world/carve';
import { mulberry } from '../world/kit';
import { PILLAR, TOP, WELL, bed, type Shape, type Stand } from './place';
import { WATER, glows } from './water';

const { min, max, hypot, sin, cos, abs, PI } = Math;

/** Sand and old stone, under the same water. */
function drowned(kind: 'sand' | 'stone' | 'pillar', own: Record<string, IUniform> = {}) {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: uniforms({ ...glows, ...own }),
    defines: { [kind.toUpperCase()]: '' },
    vertexShader: /* glsl */ `${SAFE}
      #ifdef STONE
      in vec2 aShade;
      #endif
      out vec3 vWorld; out vec3 vN; out float vOpen; out vec3 vLocal;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
        m = m * instanceMatrix;
        #endif
        vec4 w = m * vec4(position, 1.0);
        vWorld = w.xyz; vLocal = position;
        vN = mat3(m) * normal;
        #ifdef STONE
        vOpen = aShade.x;
        #else
        vOpen = 1.0;
        #endif
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${WATER}
      in vec3 vWorld; in vec3 vN; in float vOpen; in vec3 vLocal;
      out vec4 outColor;
      vec4 grain(vec3 p, vec3 n, float k) {
        vec3 w = pow(abs(n), vec3(4.0)); w /= max(w.x + w.y + w.z, 1e-4);
        return texture(uNoise, p.zy * k) * w.x + texture(uNoise, p.xz * k) * w.y + texture(uNoise, p.xy * k) * w.z;
      }
      void main() {
        vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
        float dist = distance(cameraPosition, vWorld), close = 1.0 - smoothstep(3.0, 26.0, dist);
        vec4 wide = grain(vWorld, N, 0.07), near = grain(vWorld, N, 0.31), fine = grain(vWorld, N, 1.7);
        vec3 T = unit(abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : cross(vec3(0.0, 1.0, 0.0), N)), B = cross(N, T);
        vec2 slope = (wide.rg - 0.5) * 0.4 + (near.rg - 0.5) * 0.7 + (fine.rg - 0.5) * 0.7 * close;
        #ifdef SAND
        /* Ripples lie across a slow current that has never quite stopped. */
        vec2 q = vWorld.xz + (wide.rg - 0.5) * 5.0;
        float line = q.x * 3.1 + q.y * 1.3 + 1.4 * sin(q.y * 0.35);
        slope = slope * 0.45 + vec2(0.95, 0.40) * cos(line * 1.9) * 0.24 * close * smoothstep(0.35, 0.62, near.b + 0.12);
        vec3 albedo = mix(vec3(0.30, 0.315, 0.30), vec3(0.40, 0.395, 0.36), wide.b) * (0.86 + 0.28 * fine.b * close);
        #else
        vec3 albedo = vec3(0.33, 0.345, 0.335) * (1.0 + 0.6 * (wide.b - 0.5) + 0.5 * (near.b - 0.5));
        albedo *= 1.0 - 0.45 * max(near.a, fine.a * close);
        /* What settles on stone in a long time: soft and dark green above, pale crusts at the sides. */
        float soft = smoothstep(0.15, 0.75, N.y + (near.b - 0.5) * 1.3);
        albedo = mix(albedo, vec3(0.085, 0.145, 0.105) * (0.7 + 0.6 * fine.b), soft * 0.85);
        albedo = mix(albedo, vec3(0.50, 0.47, 0.43), smoothstep(0.60, 0.70, near.b + 0.25 * (fine.b - 0.5)) * (1.0 - soft) * 0.5);
        #endif
        vec3 n = unit(N - T * slope.x - B * slope.y);
        vec3 c = albedo * waterLight(vWorld, n) * vOpen;
        #ifdef PILLAR
        /* A band winds down the pillar, with signs that nobody has read since. */
        float a = angle(vWorld.x, vWorld.z) / 6.2832;
        float turn = vWorld.y / 4.6 + a;
        float in1 = abs(fract(turn) - 0.5);
        float band = 1.0 - smoothstep(0.143, 0.150, in1), rim = 1.0 - smoothstep(0.004, 0.012, abs(in1 - 0.157));
        vec2 cell = vec2((floor(turn) - a) * 17.0 - vWorld.y * 0.0, (fract(turn) - 0.35) / 0.30);
        vec2 id = vec2(floor(cell.x), floor(turn)); vec2 s = vec2(fract(cell.x), cell.y);
        float r0 = hash12(id + 3.0), r1 = hash12(id + 17.0);
        float ink = 1.0 - smoothstep(0.03, 0.075, abs(length((s - vec2(0.5, 0.35 + 0.3 * r0)) * vec2(1.0, 0.8)) - 0.13 - 0.12 * r1));
        ink = max(ink, (1.0 - smoothstep(0.015, 0.05, abs(s.x - 0.5))) * step(0.14, s.y) * step(s.y, 0.86) * step(0.3, r1));
        ink = max(ink, (1.0 - smoothstep(0.02, 0.06, abs(s.y - 0.2 - 0.6 * r1))) * step(abs(s.x - 0.5), 0.3) * step(r0, 0.6));
        float lit = 0.5 + 0.5 * sin(turn * 1.7 - uTime * 0.35);
        c *= 1.0 - 0.45 * max(rim, ink * band);
        c += vec3(0.16, 0.56, 0.66) * (ink * band * (0.10 + 0.85 * lit * lit) + rim * 0.10) * (0.5 + 0.5 * near.b);
        #endif
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  });
}

/* ---------------------------------------------------------- carved stone */

const drum = (x: number, y: number, z: number, top: number): number => {
  // Drums of unequal height, each a little out of place, on a square foot.
  const h = 1.55;
  const i = Math.floor(y / h);
  const [dx, dz] = [0.05 * sin(i * 4.1), 0.05 * cos(i * 2.7)];
  const a = Math.atan2(x - dx, z - dz);
  const r = 0.70 - 0.012 * y - 0.028 * abs(sin(a * 7));
  const joint = 0.06 * max(0, 1 - abs(y - i * h - (abs(y / h - i) > 0.5 ? h : 0)) / 0.09);
  return min(max(hypot(x - dx, z - dz) - r + joint, y - top, -y - 0.6), block([x, y, z], [0, -0.05, 0], [0.98, 0.32, 0.98], 0.06));
};
const SHAPES: Record<Shape, { f: Field; from: P; to: P; h: number; cuts: [number, number] }> = {
  column: {
    f: (x, y, z) => min(drum(x, y, z, 6.7), block([x, y, z], [0, 6.98, 0], [0.92, 0.3, 0.92], 0.07)),
    from: [-1.1, -0.6, -1.1], to: [1.1, 7.45, 1.1], h: 0.1, cuts: [5, 0.05],
  },
  broken: { f: (x, y, z) => max(drum(x, y, z, 6), y - 2.7 - 0.55 * x + 0.3 * z - 0.14 * sin(x * 7 + z * 4)), from: [-1.1, -0.6, -1.1], to: [1.1, 3.8, 1.1], h: 0.1, cuts: [6, 0.06] },
  arch: {
    f: (x, y, z) => {
      const p: P = [x, y, z];
      const posts = min(block(p, [-2.2, 2.6, 0], [0.62, 3.3, 0.72], 0.08), block(p, [2.2, 2.6, 0], [0.62, 3.3, 0.72], 0.08));
      return min(posts, block([x, y - 0.03 * x, z], [0.06, 6.2, 0], [3.25, 0.44, 0.82], 0.09));
    },
    from: [-3.5, -0.7, -1.05], to: [3.5, 6.95, 1.05], h: 0.13, cuts: [6, 0.08],
  },
  fallen: { f: (x, y, z) => max(hypot(x, y - 0.42) - 0.7 - 0.03 * abs(sin(Math.atan2(x, y - 0.42) * 7)), abs(z) - 3.3), from: [-0.9, -0.5, -3.6], to: [0.9, 1.3, 3.6], h: 0.11, cuts: [7, 0.08] },
  rock: { f: (x, y, z) => smin(hypot(x, y * 1.35, z * 1.1) - 0.8, hypot(x - 0.5, y * 1.5, z + 0.35) - 0.5, 0.3), from: [-1.1, -0.8, -1.2], to: [1.2, 0.95, 1.1], h: 0.085, cuts: [16, 0.17] },
  post: {
    f: (x, y, z) => {
      const p: P = [x, y, z];
      const legs = min(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => limb(p, [a * 0.15, 0.8, b * 0.15], [a * 0.15, 1.1, b * 0.15], 0.036)));
      return min(block(p, [0, 0.3, 0], [0.15, 0.52, 0.15], 0.03), legs, block(p, [0, 1.17, 0], [0.27, 0.075, 0.27], 0.03));
    },
    from: [-0.36, -0.3, -0.36], to: [0.36, 1.32, 0.36], h: 0.034, cuts: [2, 0.02],
  },
};

/** Ground, columns, gates and posts. Gives way to the picture between one shape and the next. */
export async function ruins(list: Stand[], coarse: boolean, wait: () => Promise<unknown>) {
  const group = new Group();
  group.add(sand(coarse));
  await wait();
  const stone = drowned('stone');
  const [m, q, one] = [new Matrix4(), new Quaternion(), new Vector3(0, 1, 0)];
  let seed = 9;
  for (const [name, { f, from, to, h, cuts }] of Object.entries(SHAPES)) {
    const those = list.filter((s) => s.shape === name);
    const g = hew(f, from, to, cuts[0], cuts[1], seed++);
    const { pos, idx } = carve(g, from, to, h * (coarse ? 1.4 : 1));
    const body = geometry(pos, idx, { aShade: { size: 2, of: (x, y, z, n) => [0.25 + 0.75 * open(g, x, y, z, n, [0.12, 0.35, 0.8]), 0] } }, g, 0.03);
    const mesh = new InstancedMesh(body, stone, those.length);
    those.forEach((s, i) => mesh.setMatrixAt(i, m.compose(new Vector3(s.x, s.y, s.z), q.setFromAxisAngle(one, s.turn), new Vector3(s.size, s.size, s.size))));
    mesh.frustumCulled = false;
    group.add(mesh);
    await wait();
  }
  group.add(pillar());
  return group;
}

function sand(coarse: boolean) {
  const rings = coarse ? 70 : 110;
  const seg = coarse ? 120 : 190;
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const r = 84 * (j / rings) ** 1.15;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * PI * 2;
      const [x, z] = [sin(a) * r, cos(a) * r];
      pos.push(x, bed(x, z), z);
      const e = 0.2;
      const n = new Vector3(bed(x - e, z) - bed(x + e, z), 2 * e, bed(x, z - e) - bed(x, z + e)).normalize();
      nor.push(n.x, n.y, n.z);
      if (j === rings) continue;
      const [p, q] = [j * seg + i, j * seg + ((i + 1) % seg)];
      idx.push(p, p + seg, q, q, p + seg, q + seg);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(idx);
  const mesh = new Mesh(g, drowned('sand'));
  mesh.frustumCulled = false;
  return mesh;
}

/** What the table above stands on. */
function pillar() {
  const line: Vector2[] = [];
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const y = 1 + (TOP + 1) * t;
    const joint = 0.05 * max(0, 1 - abs(((y / 2.3) % 1) - 0.5) * 24);
    line.push(new Vector2(PILLAR - 0.45 + 1.5 * max(0, 1 - t * 9) ** 2 + 1.75 * max(0, (t - 0.72) / 0.28) ** 2 - joint, y));
  }
  const g = new LatheGeometry(line, 72);
  g.computeVertexNormals();
  const mesh = new Mesh(g, drowned('pillar'));
  mesh.frustumCulled = false;
  return mesh;
}

/* -------------------------------------------- surface, shafts and weeds */

/** The underside of the pool, and the light that hangs from it. */
export function daylight() {
  const group = new Group();
  const own = uniforms({});
  const lid = new Mesh(new SphereGeometry(180, 40, 20, 0, PI * 2, 0, PI), new ShaderMaterial({
    glslVersion: GLSL3, side: BackSide, depthWrite: false, uniforms: own,
    vertexShader: /* glsl */ `${SAFE}out vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vDir; out vec4 outColor;
      void main() {
        vec3 d = unit(vDir), c = abyss(d);
        float h = ${TOP.toFixed(1)} - cameraPosition.y;
        if (d.y > 0.02 && h > 0.0) {
          vec3 p = cameraPosition + d * (h / d.y);
          float far = h / d.y, r = length(p.xz);
          vec2 s = (textureLod(uNoise, p.xz * 0.045 + uTime * vec2(0.011, 0.007), 3.5).rg + textureLod(uNoise, p.xz * 0.11 - uTime * vec2(0.013, 0.017), 3.0).rg - 1.0);
          float rr = r + s.x * 2.0;
          float hole = (1.0 - smoothstep(${(WELL.r1 - 1.6).toFixed(1)}, ${(WELL.r1 + 0.5).toFixed(1)}, rr)) * smoothstep(${(WELL.r0 - 0.1).toFixed(1)}, ${(WELL.r0 + 0.6).toFixed(1)}, rr);
          float shine = 0.34 + 1.5 * pow(sat(0.5 + s.y * 1.3 + s.x * 0.8), 3.0);
          vec3 day = mix(vec3(0.34, 0.92, 1.02), vec3(1.05, 1.08, 0.94), sat(shine * 0.45));
          c = mix(c, day * shine * 0.95, hole * exp(-far * 0.018));
        }
        outColor = vec4(develop(c, cameraPosition + d * 40.0), 1.0);
      }`,
  }));
  lid.frustumCulled = false;
  lid.renderOrder = 10;
  group.add(lid);

  // Shafts: upright sheets around the pillar, each a slice through the light.
  const n = 26;
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new Float32Array(n * 4);
  const rnd = mulberry(12);
  for (let i = 0; i < n; i++) at.set([(i / n) * PI * 2 + rnd() * 0.2, 5.4 + rnd() * 7, 0.5 + rnd() * 1.5, rnd()], i * 4);
  g.setAttribute('aShaft', new InstancedBufferAttribute(at, 4));
  g.instanceCount = n;
  const shafts = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({}),
    vertexShader: /* glsl */ `${SAFE}
      uniform float uTime; in vec4 aShaft; out vec2 vQ; out vec3 vWorld; out float vA;
      void main() {
        float a = aShaft.x + 0.10 * sin(uTime * 0.07 + aShaft.w * 9.0), r = aShaft.y;
        float down = 1.0 - position.y;
        /* It leans a little, as morning light does, and always shows its broad side. */
        vec3 foot = vec3(sin(a) * r, 0.0, cos(a) * r) + vec3(-2.6, 0.0, -3.4) * down;
        vec3 c = vec3(foot.x, mix(1.5, ${TOP.toFixed(1)}, position.y), foot.z);
        vec3 side = unit(cross(vec3(0.0, 1.0, 0.0), cameraPosition - c) + 1e-4);
        vWorld = c + side * position.x * aShaft.z * (0.55 + 0.75 * down);
        vQ = vec2(position.x, position.y);
        vA = (0.35 + 0.65 * sin(uTime * (0.13 + 0.2 * aShaft.w) + aShaft.w * 40.0)) * (0.5 + aShaft.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec2 vQ; in vec3 vWorld; in float vA; out vec4 outColor;
      void main() {
        float edge = pow(sat(1.0 - abs(vQ.x)), 1.6);
        float grain = 0.6 + 0.8 * texture(uNoise, vec2(vQ.x * 0.14 + vA * 0.01, vQ.y * 0.05 - uTime * 0.004)).b;
        float near = smoothstep(0.6, 5.0, distance(vWorld, cameraPosition));
        float a = max(vA, 0.0) * edge * grain * smoothstep(0.0, 0.40, vQ.y) * near;
        outColor = vec4(vec3(0.16, 0.42, 0.46) * a * 0.24 * exp(-distance(vWorld, cameraPosition) * 0.022), 1.0);
      }`,
  }));
  shafts.frustumCulled = false;
  shafts.renderOrder = 22;
  group.add(shafts);
  return group;
}

/** Tall weeds at the edge of what can be seen; they give the place its height. */
export function weeds(count: number) {
  const seg = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= seg; j++) {
    pos.push(-1, j / seg, 0, 1, j / seg, 0);
    if (j < seg) idx.push(j * 2, j * 2 + 1, j * 2 + 3, j * 2, j * 2 + 3, j * 2 + 2);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  const rnd = mulberry(88);
  const at = new Float32Array(count * 4);
  const info = new Float32Array(count * 2);
  for (let i = 0; i < count; ) {
    // In groves, all around, but never on the ways to the halls.
    const grove = Math.floor(rnd() * 9);
    const a = (Math.floor(grove / 3) * PI * 2) / 3 + ((grove % 3) - 1) * 0.42 + (rnd() - 0.5) * 0.24;
    const r = 27 + (grove % 3 === 1 ? 0 : 9) + (rnd() - 0.5) * 12;
    const [x, z] = [sin(a) * r, cos(a) * r];
    at.set([x, bed(x, z) - 0.1, z, rnd() * PI], i * 4);
    info.set([6 + rnd() ** 1.5 * 13, rnd()], i * 2);
    i++;
  }
  g.setAttribute('aAt', new InstancedBufferAttribute(at, 4));
  g.setAttribute('aInfo', new InstancedBufferAttribute(info, 2));
  g.instanceCount = count;
  const mesh = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, uniforms: uniforms({ ...glows }),
    vertexShader: /* glsl */ `${SAFE}
      uniform float uTime; uniform vec3 uFigure;
      in vec4 aAt; in vec2 aInfo; out vec3 vWorld; out vec3 vQ; out vec3 vN;
      void main() {
        float h = position.y, t = uTime * 0.42 + aInfo.y * 6.0;
        float turn = aAt.w + h * 2.4 * (aInfo.y - 0.3);
        vec2 side = vec2(cos(turn), sin(turn));
        float w = (0.07 + 0.09 * aInfo.y) * sqrt(max(0.0, 1.0 - pow(max(h, 0.0), 5.0))) * smoothstep(-0.05, 0.10, h) * (1.0 + 0.25 * sin(h * 46.0 + position.x));
        vec2 sway = vec2(sin(t + h * 3.2 + aAt.x * 0.2), cos(t * 0.8 + h * 2.7 + aAt.z * 0.2)) * h * h * aInfo.x * 0.11 + vec2(0.9, 0.5) * h * h * aInfo.x * 0.06;
        vec3 p = vec3(aAt.x, aAt.y + h * aInfo.x * 0.97, aAt.z);
        p.xz += side * position.x * w + sway;
        vec2 away = p.xz - uFigure.xz; float d = length(away);
        p.xz += away / (d + 0.01) * (1.0 - smoothstep(0.0, 1.3, d)) * 0.5 * (1.0 - smoothstep(0.0, 3.0, abs(p.y - uFigure.y - 0.8)));
        vWorld = p; vQ = vec3(position.x, h, aInfo.y); vN = vec3(-side.y, 0.25, side.x);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${WATER}
      in vec3 vWorld; in vec3 vQ; in vec3 vN; out vec4 outColor;
      void main() {
        /* Whoever looks out from among them looks past the nearest. */
        if (hash12(floor(gl_FragCoord.xy)) > smoothstep(1.2, 3.2, distance(vWorld, cameraPosition))) discard;
        vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        vec3 albedo = mix(vec3(0.045, 0.085, 0.045), vec3(0.16, 0.19, 0.07), vQ.y * 0.7 + 0.3 * vQ.z) * (0.8 + 0.4 * (1.0 - smoothstep(0.0, 0.12, abs(vQ.x))));
        vec3 c = albedo * (waterLight(vWorld, N) + waterLight(vWorld, vec3(0.0, 1.0, 0.0)) * 0.6);
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

