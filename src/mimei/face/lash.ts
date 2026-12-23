import { BufferAttribute, BufferGeometry, GLSL3, Mesh, ShaderMaterial, Vector2 } from 'three';
import { FACE, mood } from './head';
import { around, MIRROR, type Shade } from './light';

/** Lashes: ribbons that are rooted on the lids and turn with them. */
export interface LashData {
  n: number;
  k: number;
  info: Float32Array;
  pts: Float32Array;
}
export function createLashes({ n, k, info, pts }: LashData, shade: Shade) {
  const V = n * k * 2,
    open = new Float32Array(V * 3),
    closed = new Float32Array(V * 3),
    to = new Float32Array(V * 3),
    tc = new Float32Array(V * 3),
    smile = new Float32Array(V * 3),
    way = new Float32Array(V * 4),
    idx: number[] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < k; j++)
      for (let s = 0; s < 2; s++) {
        const v = (i * k + j) * 2 + s,
          a = i * k * 6;
        for (let c = 0; c < 3; c++) {
          const o = (w: number, q: number) => pts[a + w * k * 3 + q * 3 + c];
          open[v * 3 + c] = o(0, j);
          closed[v * 3 + c] = o(1, j);
          const p = Math.max(0, j - 1),
            q = Math.min(k - 1, j + 1);
          to[v * 3 + c] = (o(0, q) - o(0, p)) * 1000;
          tc[v * 3 + c] = (o(1, q) - o(1, p)) * 1000;
          smile[v * 3 + c] = info[i * 6 + c];
        }
        way.set([s ? 1 : -1, j / (k - 1), info[i * 6 + 3], info[i * 6 + 4]], v * 4);
        if (s === 0 && j < k - 1) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
  const g = new BufferGeometry();
  g.setIndex(idx);
  const put = (name: string, x: Float32Array, c = 3) => g.setAttribute(name, new BufferAttribute(x, c));
  put('position', open);
  put('aClosed', closed);
  put('aTan', to);
  put('aTanC', tc);
  put('aShift', smile);
  put('aWay', way, 4);
  const lidsOnly = FACE.slice(FACE.indexOf('uniform float uBlink'), FACE.indexOf('void face('));
  const uniforms = { ...mood, ...around, ...shade.uniforms, uPixel: { value: new Vector2(1, 1) } };
  const mesh = new Mesh(
    g,
    new ShaderMaterial({
      glslVersion: GLSL3,
      side: 2,
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: /* glsl */ `
        in vec3 aClosed; in vec3 aTan; in vec3 aTanC; in vec3 aShift; in vec4 aWay; ${lidsOnly}
        uniform vec2 uPixel; out float vCover; out float vU; out vec3 vN; out vec3 vT; out float vSeed; out float vSide; out float vUpper;
        out vec3 vWorld;
        void main() {
          float near; vec3 p = lids(position, aClosed, uBlink, near) + aShift * uSmile;
          vec3 T = normalize(mix(normalize(aTan), normalize(aTanC), uBlink)); vec4 w = modelMatrix * vec4(p, 1.0); mat3 m = mat3(modelMatrix);
          T = normalize(m * T); vec3 V = normalize(cameraPosition - w.xyz); vec3 side = cross(T, V); float sl = length(side); side /= max(sl, 1e-4);
          float u = aWay.y, wide = mix(0.000094, 0.000022, pow(u, 1.25)) * (aWay.w > 0.5 ? 1.0 : 0.62) * (0.8 + 0.4 * aWay.z) * mix(mix(1.0, 0.80,
            aWay.w), 1.30, smoothstep(0.5, 1.0, uBlink) * aWay.w);
          /* seen from above they cover one another and look fuller */
          float dist = -(viewMatrix * w).z, px = 2.0 * dist / (projectionMatrix[1][1] * uPixel.y); float real = max(wide, px * 1.25);
          vCover = wide / real; w.xyz += side * aWay.x * real * 0.5 + V * 0.00006; vUpper = aWay.w; vU = u; vSeed = aWay.z; vSide = aWay.x; vT = T;
          vN = V; vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler2D; ${MIRROR} ${shade.glsl} in float vCover; in float vU; in vec3 vN; in vec3 vT;
        in float vSeed; in float vSide; in float vUpper; in vec3 vWorld; uniform float uBlink; out vec4 o;
        void main() {
          vec3 T = normalize(vT), V = normalize(vN); vec3 N = normalize(V - T * dot(T, V) + 1e-4);
          vec3 base = vec3(0.0085, 0.0058, 0.0050) * (0.7 + 0.8 * vSeed);
          vec3 c = base * evenly(N) * 1.2 + base * sunFast(vWorld, V) * (0.25 + 0.75 * sqrt(max(0.0, 1.0 - pow(dot(T, uSunDir), 2.0)))) + evenly(N) *
            0.0013 * smoothstep(0.0, 0.5, vU);
          float a = vCover * mix(0.45, mix(0.80, 1.0, uBlink), vUpper) * (1.0 - 0.75 * smoothstep(0.72, 1.0, vU)) * (1.0 - 0.35 * vSide * vSide);
          c *= veilAt(vWorld); o = vec4(finish(c, vWorld), a);
        }
      `,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return { mesh, uniforms };
}
