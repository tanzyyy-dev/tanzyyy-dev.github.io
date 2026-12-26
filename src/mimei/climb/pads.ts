import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, FrontSide, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector4 } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { mulberry } from '../world/kit';
import { OPEN_AIR } from '../world/loose';
import type { Course, Kind, Pad } from './course';

const { sin, cos, PI, abs } = Math;
const clampEnd = (z: number) => Math.min(1, Math.max(-1, z));
type Look = 'shelf' | 'leaf' | 'bud' | 'bough' | 'down';
const LOOKS: Look[] = ['shelf', 'leaf', 'bud', 'bough', 'down'];
const look = (k: Kind): Look => (k === 'knot' ? 'shelf' : k);

/** Something round: from the middle of its top over the rim to the middle below. */
function turned(rows: [r: number, y: number][], around: number, shape: (r: number, y: number, a: number, row: number) => [number, number, number]) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  rows.forEach(([r, y], j) => {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * 2 * PI;
      pos.push(...shape(r, y, a, j));
      uv.push(a, r);
    }
  });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    idx.push(a, a + around + 1, a + 1, a + 1, a + around + 1, a + around + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Where the round closes, both sides look the same way.
  const n = g.getAttribute('normal');
  rows.forEach((_, j) => {
    const [a, b] = [j * (around + 1), j * (around + 1) + around];
    const v = [n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)].map((q) => q / 2) as [number, number, number];
    n.setXYZ(a, ...v);
    n.setXYZ(b, ...v);
  });
  return g;
}

function forms(mobile: boolean): Record<Look, BufferGeometry> {
  const n = mobile ? 28 : 48;
  const shelf = turned([[0.001, 0], [0.45, 0], [0.8, -0.006], [0.97, -0.02], [1.05, -0.075], [1.03, -0.15], [0.86, -0.22], [0.55, -0.3], [0.2, -0.42]], n, (r, y, a, j) => {
    const w = r * (1 + (j > 2 ? 0.035 * sin(a * 3 + 1) + 0.022 * sin(a * 7) + 0.012 * sin(a * 13) : 0));
    return [sin(a) * w, y + (j && j < 4 ? 0.008 * sin(a * 5 + r * 9) : 0), cos(a) * w];
  });
  const leaf = turned([0.001, 0.12, 0.28, 0.45, 0.62, 0.78, 0.92, 1.02, 1.08].map((r) => [r, 0]), n * 1.5, (r, _, a) => {
    // Cut in towards the trunk, and lifted at its rim.
    const notch = 1 - 0.32 * Math.exp(-((abs(Math.atan2(sin(a - PI), cos(a - PI))) / 0.16) ** 2)) * r;
    const w = r * notch * (1 + 0.02 * sin(a * 9));
    return [sin(a) * w, 0.075 * r ** 3 - 0.035 + 0.022 * sin(a * 9 + 1) * r ** 3 - 0.02 * (1 - r) ** 2, cos(a) * w];
  });
  const bud = turned([[0.001, 0.02], [0.2, 0.035], [0.42, 0.015], [0.66, -0.05], [0.88, -0.17], [1.02, -0.36], [1.04, -0.55], [0.9, -0.76], [0.6, -0.93], [0.22, -1.02]], n * 1.5, (r, y, a, j) => {
    // Eight petals, each over the edge of the next.
    const q = ((a / (2 * PI)) * 8 + r * 0.5) % 1;
    const over = 0.10 * (q - 0.5) * (j ? 1 : 0) * r;
    return [sin(a) * (r + over), y + over * 0.3, cos(a) * (r + over)];
  });
  // Lies along z; its cross-section is flat above and round below.
  const bough = (() => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const [long, round] = [18, 16];
    for (let j = 0; j <= long; j++) {
      // Both ends are closed.
      const z = clampEnd(((j / long) * 2 - 1) * (1 + 1 / long) * 1.02);
      const thin = j % long ? 1 - 0.3 * abs(z) ** 7 : 0.001;
      for (let i = 0; i <= round; i++) {
        const a = (i / round) * 2 * PI;
        const [x, y] = [sin(a), cos(a)];
        const w = (1.12 + 0.07 * sin(z * 5 + a * 2)) * thin;
        pos.push(x * w, y > 0 ? (y ** 0.4 - 1) * 0.12 : -0.12 + y * 0.62 * thin, z * 1.1);
        uv.push(x, z);
      }
    }
    for (let j = 0; j < long; j++) for (let i = 0; i < round; i++) {
      const a = j * (round + 1) + i;
      idx.push(a, a + round + 1, a + 1, a + 1, a + round + 1, a + round + 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  })();
  // Down: hairs from one seed, each with a star of finer hairs at its end. x across the hair, uv.x along it, uv.y its kind.
  const down = (() => {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const rnd = mulberry(31);
    const hair = (a: number[], b: number[], kind: number) => {
      const o = pos.length / 3;
      for (const [p, t] of [[a, 0], [b, 1]] as const) for (const s of [-1, 1]) {
        pos.push(p[0], p[1], p[2]);
        nor.push(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        uv.push(t, s * (1 + kind));
      }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    };
    const all = mobile ? 54 : 110;
    for (let i = 0; i < all; i++) {
      const r = Math.sqrt((i + 0.5) / all) * 1.06;
      const a = i * 2.39996;
      const end = [sin(a) * r, 0.05 - 0.13 * r * r + 0.05 * (rnd() - 0.5), cos(a) * r];
      hair([0, -0.95, 0], end, 0);
      const spin = rnd() * PI;
      for (let k = 0; k < (mobile ? 5 : 8); k++) {
        const b = spin + (k / (mobile ? 5 : 8)) * 2 * PI;
        hair(end, [end[0] + sin(b) * 0.17, end[1] + 0.05 + 0.03 * rnd(), end[2] + cos(b) * 0.17], 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    return g;
  })();
  return { shelf, leaf, bud, bough, down };
}

/** What each of them is made of. In: world, N (towards the eye), vUv, vInfo (grown, give, seed, near), top. Out: c. */
const SKIN: Record<Look, string> = {
  shelf: /* glsl */ `
    float old = smoothstep(0.35, 0.9, vUv.y);
    vec4 g = texture(uNoise, vec2(vUv.y * 2.2 + 0.05 * sin(vUv.x * 3.0) + vInfo.z, vUv.x * 0.08));
    vec4 m = texture(uNoise, vLocal.xz * 0.35 + vInfo.z * 3.1), f = texture(uNoise, vLocal.xz * 1.7 + vInfo.z);
    vec3 n = unit(N + vec3(m.r - 0.5, 0.0, m.g - 0.5) * 0.7 + vec3(f.r - 0.5, 0.0, f.g - 0.5) * 0.6);
    vec3 albedo = mix(vec3(0.185, 0.150, 0.122), vec3(0.330, 0.285, 0.235), smoothstep(0.35, 0.65, g.b)) * (0.75 + 0.5 * f.b);
    /* A pale rim, as everything has that still grows. */
    float low = vLocal.y / max(vSize, 0.1);
    albedo = mix(albedo, vec3(0.52, 0.45, 0.36) * (0.7 + 0.6 * f.b), smoothstep(0.93, 1.03, vUv.y) * smoothstep(-0.20, -0.06, low) * (0.75 + 0.5 * (g.b - 0.5)));
    /* Its underside is full of fine pores and folds. */
    albedo *= mix(1.0, 0.55 + 0.45 * smoothstep(0.2, 0.7, abs(sin(vUv.x * 46.0))), 1.0 - smoothstep(-0.24, -0.12, low));
    vec4 h = texture(uNoise, vLocal.xz * 4.3);
    float moss = smoothstep(0.44, 0.74, m.b + 0.10 + 0.34 * (f.b - 0.5) + 0.16 * (h.b - 0.5)) * (1.0 - smoothstep(0.66, 0.98, vUv.y)) * top;
    albedo = mix(albedo, mix(vec3(0.060, 0.080, 0.046), vec3(0.150, 0.178, 0.094), f.b * 0.6 + h.b * 0.5) * (0.55 + 0.9 * h.b), moss * 0.92);
    n = unit(n + vec3(h.r - 0.5, 0.0, h.g - 0.5) * 1.1 * moss);
    vec3 c = albedo * (openSky(n) * mix(0.45, 0.95, top) + openSun(n) + lampLight(vWorld, n));`,
  leaf: /* glsl */ `
    float side = abs(sin(vUv.x * 9.0));
    float vein = (1.0 - smoothstep(0.0, 0.030, side / 9.0 * vUv.y)) + 0.6 * (1.0 - smoothstep(0.0, 0.12, abs(sin(vUv.x * 9.0 * 2.0 + vUv.y * 5.0 * sign(sin(vUv.x * 9.0 * 2.0)))) )) * smoothstep(0.25, 0.6, vUv.y) * 0.4;
    vec4 f = texture(uNoise, vLocal.xz * 0.8 + vInfo.z);
    vec3 n = unit(N + vec3(f.r - 0.5, 0.0, f.g - 0.5) * 0.35);
    vec3 albedo = mix(vec3(0.112, 0.180, 0.104), vec3(0.200, 0.262, 0.138), f.b);
    albedo = mix(albedo, vec3(0.42, 0.52, 0.30), vein * 0.75);
    albedo = mix(albedo, vec3(0.40, 0.20, 0.12), vHeat * 0.75 * smoothstep(0.35, 1.0, vUv.y + 0.4 * (f.b - 0.5)));
    /* Light also comes through it from the other side. */
    vec3 E = openSky(n) * 0.95 + openSun(n) + lampLight(vWorld, n);
    E += (openSky(-n) * 0.35 + openSun(-n) * 0.6 + lampLight(vWorld, -n) * 0.5) * (1.0 - 0.6 * vein);
    vec3 c = albedo * E;
    c += atmosphere(reflect(-V, n)) * (0.05 + 0.35 * pow(1.0 - sat(dot(n, V)), 4.0)) * 0.6;`,
  bud: /* glsl */ `
    float q = fract(vUv.x / 6.2831853 * 8.0 + vUv.y * 0.5);
    vec4 f = texture(uNoise, vec2(q * 0.4, vUv.y * 0.5) + vInfo.z);
    float line = smoothstep(0.35, 0.65, texture(uNoise, vec2(q * 2.1 + floor(vUv.x * 1.27), vUv.y * 0.12)).b);
    vec3 n = unit(N + vec3(f.r - 0.5, f.b - 0.5, f.g - 0.5) * 0.25);
    float low = 1.0 - smoothstep(-0.95, -0.25, vLocal.y / max(vSize, 0.1));
    vec3 albedo = mix(vec3(0.72, 0.42, 0.47), vec3(0.62, 0.26, 0.35), line * 0.6);
    albedo = mix(albedo, vec3(0.80, 0.66, 0.62), (1.0 - smoothstep(0.0, 0.5, vUv.y)) * top);
    albedo = mix(albedo, vec3(0.17, 0.26, 0.13), low);
    albedo *= mix(0.45, 1.0, smoothstep(0.0, 0.14, q) );
    vec3 E = openSky(n) * 0.9 + openSun(n) + lampLight(vWorld, n) + (openSun(-n) * 0.4 + lampLight(vWorld, -n) * 0.3);
    vec3 c = albedo * E;
    /* Something glows inside, and shows when it is pressed. */
    c += vec3(1.0, 0.46, 0.34) * (0.05 + 0.04 * sin(uTime * 2.0 + vInfo.z * 9.0) + 0.7 * vInfo.y) * (1.0 - low) * (0.35 + 0.65 * (1.0 - smoothstep(0.0, 0.25, q)));`,
  bough: /* glsl */ `
    vec4 g = texture(uNoise, vec2(vLocal.x * 1.5 + vInfo.z, vLocal.z * 0.12)), m = texture(uNoise, vLocal.xz * 0.33 + vInfo.z * 2.0), f = texture(uNoise, vLocal.xz * 1.6);
    vec3 n = unit(N + vec3(g.r - 0.5, 0.0, (f.g - 0.5) * 0.5) * 0.9);
    vec3 albedo = mix(vec3(0.150, 0.124, 0.104), vec3(0.260, 0.222, 0.185), smoothstep(0.35, 0.65, g.b)) * (0.75 + 0.5 * f.b);
    vec4 h = texture(uNoise, vLocal.xz * 4.3);
    float moss = smoothstep(0.44, 0.74, m.b + 0.10 + 0.34 * (f.b - 0.5) + 0.16 * (h.b - 0.5)) * top;
    albedo = mix(albedo, mix(vec3(0.060, 0.080, 0.046), vec3(0.150, 0.178, 0.094), f.b * 0.6 + h.b * 0.5) * (0.55 + 0.9 * h.b), moss * 0.92);
    vec3 c = albedo * (openSky(n) * mix(0.5, 0.95, top) + openSun(n) + lampLight(vWorld, n));`,
  down: '',
};

/** Everything one can stand on. */
export class Pads {
  group = new Group();
  uniforms = uniforms({
    /** The visitor's feet, for the mark of light underneath, and how strong it is. */
    uUnder: { value: new Vector4(0, 0, 0, 0) },
  });
  private sets: { look: Look; at: InstancedBufferAttribute; info: InstancedBufferAttribute; more: InstancedBufferAttribute; pads: Pad[] }[] = [];

  constructor(pads: Pad[], mobile: boolean) {
    const made = forms(mobile);
    for (const kind of LOOKS) {
      const own = pads.filter((p) => look(p.kind) === kind);
      const base = made[kind];
      const g = new InstancedBufferGeometry();
      g.setIndex(base.index);
      for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, base.getAttribute(n));
      const at = (n: number) => new InstancedBufferAttribute(new Float32Array(own.length * n), n).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      const set = { look: kind, at: at(4), info: at(4), more: at(4), pads: own };
      g.setAttribute('aAt', set.at);
      g.setAttribute('aInfo', set.info);
      g.setAttribute('aMore', set.more);
      g.instanceCount = own.length;
      this.sets.push(set);
      const mesh = new Mesh(g, kind === 'down' ? this.hairs() : this.solid(kind));
      mesh.frustumCulled = false;
      if (kind === 'down') mesh.renderOrder = 20;
      this.group.add(mesh);
    }
  }

  private solid(kind: Look) {
    return new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.uniforms, side: kind === 'leaf' ? DoubleSide : FrontSide,
      vertexShader: /* glsl */ `${SAFE}
        uniform float uTime;
        in vec4 aAt; /* place, size */
        in vec4 aInfo; /* grown, give, seed, near */
        in vec4 aMore; /* turned how far, tilt, how close to falling, width across */
        out vec3 vWorld, vN, vLocal; out vec2 vUv; out vec4 vInfo; out float vHeat, vSize;
        void main() {
          float k = aInfo.x;
          k = k * k * (3.0 - 2.0 * k) * (1.0 + 0.35 * sin(k * 3.14159) * k);
          vec3 s = vec3(aMore.w, aAt.w, aAt.w);
          ${kind === 'bough' ? 's.y = 1.0;' : 's = vec3(aAt.w);'}
          ${kind === 'bud' ? 's *= vec3(1.0 + 0.16 * aInfo.y, 1.0 - 0.38 * aInfo.y, 1.0 + 0.16 * aInfo.y);' : ''}
          vec3 p = position * s * k;
          vec3 n = normal / max(s, 1e-4);
          ${kind === 'leaf' ? `
          float r = length(position.xz);
          p.y += (sin(uTime * 1.7 + aInfo.z * 20.0 + position.x * 2.0) * 0.012 + sin(uTime * 41.0 + position.z * 3.0) * 0.045 * aMore.z) * r * r * aAt.w;
          p.y -= (1.0 - aInfo.x) * r * r * 1.1 * aAt.w * k;` : ''}
          vLocal = p;
          /* Tilted outwards a little, then turned to its place. */
          float ct = cos(aMore.y), st = sin(aMore.y);
          p.yz = vec2(p.y * ct - p.z * st, p.y * st + p.z * ct); n.yz = vec2(n.y * ct - n.z * st, n.y * st + n.z * ct);
          float c = cos(aMore.x), q = sin(aMore.x);
          p.xz = vec2(p.x * c + p.z * q, -p.x * q + p.z * c); n.xz = vec2(n.x * c + n.z * q, -n.x * q + n.z * c);
          vWorld = p + aAt.xyz; vN = n; vUv = uv; vInfo = aInfo; vHeat = aMore.z; vSize = aAt.w;
          gl_Position = aInfo.x > 0.0 ? projectionMatrix * viewMatrix * vec4(vWorld, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        uniform vec4 uUnder;
        in vec3 vWorld, vN, vLocal; in vec2 vUv; in vec4 vInfo; in float vHeat, vSize; out vec4 outColor;
        void main() {
          vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
          ${kind === 'leaf' ? 'if (dot(N, V) < 0.0) N = -N;' : ''}
          float top = smoothstep(0.35, 0.8, unit(vN).y);
          ${SKIN[kind]}
          /* What is next shows its rim; what lies below the feet carries a ring of light. */
          float rim = ${kind === 'bough' ? 'smoothstep(0.55, 1.0, abs(vUv.x))' : 'smoothstep(0.80, 1.02, vUv.y)'} * step(-0.12, vLocal.y);
          c += vec3(1.0, 0.86, 0.60) * rim * vInfo.w * (0.10 + 0.05 * sin(uTime * 3.0));
          float d = distance(vWorld.xz, uUnder.xz), drop = uUnder.y - vWorld.y;
          c += vec3(1.0, 0.90, 0.70) * ((1.0 - smoothstep(0.02, 0.075, abs(d - 0.36))) + 0.18 * (1.0 - smoothstep(0.1, 0.36, d))) * step(-0.1, drop) * (1.0 - smoothstep(1.0, 5.0, drop)) * uUnder.w * top;
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    });
  }

  private hairs() {
    return new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.uniforms, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      vertexShader: /* glsl */ `${SAFE}
        uniform float uTime; uniform vec2 uResolution;
        in vec4 aAt, aInfo, aMore;
        out vec3 vWorld; out vec2 vQ; out float vFine, vNear, vThin;
        void main() {
          float k = aInfo.x * aInfo.x * (3.0 - 2.0 * aInfo.x);
          vec3 p = position;
          p.xz *= mix(0.12, 1.0, k); p.y = mix(-0.95, p.y, k);
          float r = length(position.xz);
          p.y -= aInfo.y * 0.10 * r * r;
          p.x += 0.012 * sin(uTime * 2.1 + position.z * 5.0 + aInfo.z * 9.0) * (p.y + 1.0);
          float c = cos(aMore.x + uTime * 0.12), q = sin(aMore.x + uTime * 0.12);
          p.xz = vec2(p.x * c + p.z * q, -p.x * q + p.z * c);
          vec3 d = normal; d.xz = vec2(d.x * c + d.z * q, -d.x * q + d.z * c);
          vWorld = p * aAt.w + aAt.xyz;
          vFine = abs(uv.y) - 1.0; vQ = vec2(uv.x, sign(uv.y)); vNear = aInfo.w;
          vec4 v = viewMatrix * vec4(vWorld, 1.0);
          vec3 w = mat3(viewMatrix) * d;
          vec2 across = unit(vec2(-w.y, w.x) + 1e-5);
          float pixel = -v.z / max(uResolution.y * projectionMatrix[1][1] * 0.5, 1.0);
          float wide = mix(0.0062, 0.0042, vFine) * aAt.w;
          vThin = min(1.0, wide / max(pixel, 1e-6)) * 0.9;
          v.xy += across * sign(uv.y) * max(wide, pixel * 0.9);
          gl_Position = aInfo.x > 0.0 ? projectionMatrix * v : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        uniform vec4 uUnder;
        in vec3 vWorld; in vec2 vQ; in float vFine, vNear, vThin; out vec4 outColor;
        void main() {
          float a = (1.0 - abs(vQ.y)) * vThin * mix(0.28 + 0.42 * vQ.x + 1.6 * (1.0 - smoothstep(0.02, 0.10, vQ.x)), 1.0 - 0.7 * vQ.x, vFine);
          vec3 up = vec3(0.0, 1.0, 0.0);
          vec3 c = (openSky(up) * 0.55 + openSun(unit(uSunDir + 1e-4)) * 0.35 + lampLight(vWorld, unit(uLamp - vWorld)) * 0.5 + vec3(0.20, 0.18, 0.13)) * a * mix(0.75, 1.0, vFine);
          c += vec3(1.0, 0.86, 0.60) * vFine * vNear * 0.35 * a;
          float d = distance(vWorld.xz, uUnder.xz), drop = uUnder.y - vWorld.y;
          c += vec3(1.0, 0.90, 0.70) * (1.0 - smoothstep(0.0, 0.30, abs(d - 0.36))) * step(-0.3, drop) * (1.0 - smoothstep(1.0, 5.0, drop)) * uUnder.w * a * 2.0 * vFine;
          outColor = vec4(develop(c, vWorld) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    });
  }

  update(c: Course) {
    for (const { at, info, more, pads } of this.sets) {
      pads.forEach((p, i) => {
        const q = c.pads[p.id];
        const near = q.id === c.touched + 1 && !c.over ? 1 : 0;
        at.setXYZW(i, q.x, q.y, q.z, q.wide);
        info.setXYZW(i, q.grown, q.give, (q.id * 0.618) % 1, near);
        const heat = q.kind === 'leaf' && q.gone < 0 ? Math.min(1, Math.max(0, (q.load - 0.75) / 0.8)) : q.gone >= 0 ? 1 : 0;
        more.setXYZW(i, q.kind === 'bough' ? q.a + PI / 2 : q.a, 0, heat, (0.52 * q.wide) / q.size);
      });
      at.needsUpdate = info.needsUpdate = more.needsUpdate = true;
    }
  }
}
