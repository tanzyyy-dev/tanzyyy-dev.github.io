import { BufferAttribute, BufferGeometry, GLSL3, Mesh, ShaderMaterial, Sphere, Vector3, Vector4, type Texture } from 'three';
import { softly } from '../core/gpu';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { RADIAL_SLAB, type Kit } from './kit';
import { LIGHT_RANGE } from './light';

/** Upload the architecture as one mesh: one draw call for the whole museum. */
export function stoneGeometry(kit: Kit) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(kit.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(kit.nrm), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(kit.uv), 2));
  g.setAttribute('aLight', new BufferAttribute(kit.lightUv(), 2));
  g.setAttribute('aInfo', new BufferAttribute(new Uint8Array(kit.info), 4, false));
  g.setIndex(new BufferAttribute(new Uint32Array(kit.index), 1));
  g.boundingSphere = new Sphere(new Vector3(), 1e4);
  return g;
}

const vertex = /* glsl */ `${SAFE}
in vec2 aLight;
in vec4 aInfo;
out vec3 vWorld;
out vec3 vN;
out vec2 vUv;
out vec2 vLight;
out vec3 vKind;
void main() {
  vWorld = position;
  vN = normal;
  vUv = uv;
  vLight = aLight;
  vKind = aInfo.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const fragment = () => /* glsl */ `
${GLSL}
in vec3 vWorld;
in vec3 vN;
in vec2 vUv;
in vec2 vLight;
/* The same at all three corners. Never flat: that word has cost Safari on tablets the graphics of every tab. */
in vec3 vKind;
#define vInfo floor(vKind + 0.5)
out vec4 outColor;

uniform sampler2D uLightA;
uniform sampler2D uLightB;
uniform float uSunReady;
uniform float uShaft;
uniform vec3 uLocal[16];
uniform vec4 uGate;
/* Work 2 lends its floor; work 3 its row of swinging lights. */
uniform sampler2D uSpectrum;
${softly()}
uniform sampler2D uWall;
uniform mat4 uSpectrumFrame;
uniform float uSpectrumPower;
uniform vec4 uBobs[37];
uniform float uBobPower;
uniform mat4 uBobFrame;
uniform vec2 uBobRow;
/* A celebration: how strong, how far round the plaza it has come in radians, and its beat. */
uniform vec3 uShow;
uniform vec3 uShowHue[7];

/* Distance to the nearest joint of a running bond, and the id of the slab. */
vec2 joints(vec2 p, vec2 size, float shift) {
  float row = floor(p.y / size.y);
  p.x += shift * size.x * hash11(row * 7.13 + 3.0);
  vec2 id = vec2(floor(p.x / size.x), row);
  vec2 f = fract(p / size) * size;
  vec2 e = min(f, size - f);
  return vec2(min(e.x, e.y), hash12(id + 0.5));
}
/* A joint thinner than a pixel must fade instead of flickering. */
float seam(float d, float width, float pixel) {
  float line = 1.0 - smoothstep(width * 0.25, width + pixel, d);
  return 1.0 - line * width / (width + pixel * 0.6);
}

void main() {
  vec3 N = unit(vN);
  vec3 eye = cameraPosition;
  vec3 V = eye - vWorld;
  float dist = max(length(V), 1e-4);
  V /= dist;
  int region = clamp(int(vInfo.y + 0.5), 0, 15);
  int mat = int(vInfo.x + 0.5);
  float seed = vInfo.z / 255.0;

  vec3 la = texture(uLightA, vLight).rgb;
  la *= la * vec3(${LIGHT_RANGE.slice(0, 3).map((v) => v.toFixed(2)).join(', ')});
  vec3 lb = texture(uLightB, vLight).rgb;

#ifdef MIRROR
  if (vWorld.y < uPlane - 0.02) discard;
  vec3 albedo = vec3(0.40, 0.395, 0.385) * (0.86 + 0.28 * seed);
  vec3 bump = N;
  float gloss = 0.0;
#else
  bool level = N.y > 0.7 && (mat == 6 || mat == 2);
  vec2 q = level ? vWorld.xz : vUv + seed * 17.0;
  vec2 dvx = dFdx(vUv), dvy = dFdy(vUv);
  float pixel = max(length(dvx), length(dvy));
  vec4 wide = texture(uNoise, q * 0.071);
  vec4 near = texture(uNoise, q * 0.42 + 0.37);
  float closeUp = 1.0 - smoothstep(3.0, 26.0, dist);
  vec4 fine = texture(uNoise, q * 1.9);
  float touch = 1.0 - smoothstep(1.0, 7.0, dist);
  vec4 grit = texture(uNoise, q * 7.3);

  /* Surface slope from the height textures, expressed in world space. */
  vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld);
  vec2 dux = level ? dpx.xz : dvx, duy = level ? dpy.xz : dvy;
  float turn = dux.x * duy.y - dux.y * duy.x < 0.0 ? -1.0 : 1.0;
  vec3 T = unit((dpx * duy.y - dpy * dux.y) * turn + 1e-7);
  vec3 B = unit((dpy * dux.x - dpx * duy.x) * turn + 1e-7);
  vec2 slope = (wide.rg - 0.5) * 0.42 + (near.rg - 0.5) * 0.8 + (fine.rg - 0.5) * 0.85 * closeUp + (grit.rg - 0.5) * 0.55 * touch;

  float tone = 1.0 + 0.62 * (wide.b - 0.5) + 0.42 * (near.b - 0.5) + 0.34 * (fine.b - 0.5) * closeUp + 0.26 * (grit.b - 0.5) * touch;
  float pits = max(near.a * 0.8, fine.a * closeUp * 0.8);
  float gloss = 0.05;
  vec3 albedo = vec3(0.40, 0.392, 0.380);
  float joint = 1.0;
  float slab = seed;

  if (mat == 1) {
    vec2 j = joints(vUv, vec2(1.42, 0.94), 1.0);
    joint = seam(j.x + (near.b - 0.5) * 0.012, 0.024, pixel);
    slab = j.y;
    gloss = 0.14;
  } else if (mat == 6) {
    vec2 j = joints(vUv, vec2(${RADIAL_SLAB.toFixed(2)}, 1.2), 1.0);
    joint = seam(j.x + (near.b - 0.5) * 0.012, 0.026, pixel);
    slab = j.y;
    gloss = 0.14;
  } else if (mat == 2) {
    vec2 j = joints(vUv, vec2(2.4, 2.4), 0.0);
    joint = mix(0.6, 1.0, seam(j.x, 0.008, pixel));
    slab = j.y * 0.4 + 0.3;
    slope *= 0.16;
    albedo = region == 3 ? vec3(0.52, 0.515, 0.50) : region == 2 ? vec3(0.022, 0.023, 0.026) : vec3(0.15, 0.152, 0.158);
    gloss = 0.5;
    pits *= 0.25;
  } else if (mat == 3) {
    albedo = vec3(0.355, 0.35, 0.342);
  } else if (mat == 4) {
    albedo = vec3(0.20, 0.182, 0.160) * (0.7 + 0.7 * near.b);
    slope *= 1.7;
    gloss = 0.0;
  } else if (mat == 5) {
    albedo = vec3(0.445, 0.437, 0.42);
    /* growth lines along the ribs */
    float lines = textureGrad(uNoise, vec2(vUv.x * 0.035, vUv.y * 0.9) + seed, dvx * vec2(0.035, 0.9), dvy * vec2(0.035, 0.9)).b;
    tone *= mix(1.0, 0.82 + 0.36 * lines, 1.0 - smoothstep(60.0, 170.0, dist));
  }
  albedo *= tone * (0.84 + 0.3 * slab) * (1.0 - 0.55 * pits);
  albedo *= mix(0.34, 1.0, joint);
  slope *= joint;

  /* Water stains: dark and wet by the sea, pale salt above it. */
  float line = vWorld.y + (wide.b - 0.5) * 0.7 + (near.b - 0.5) * 0.25;
  float wet = 1.0 - smoothstep(0.12, 0.62, line);
  float salt = smoothstep(0.3, 0.62, line) * (1.0 - smoothstep(0.62, 1.5, line)) * (1.0 - abs(N.y));
  albedo *= mix(1.0, 0.36, wet);
  albedo += salt * 0.045;
  gloss = mix(gloss, 0.62, wet);
  float upright = 1.0 - smoothstep(0.3, 0.7, abs(N.y));
  float runoff = texture(uNoise, vec2(vUv.x * 0.47 + seed + (near.b - 0.5) * 0.05, vUv.y * 0.017)).b;
  albedo *= 1.0 - 0.42 * smoothstep(0.55, 0.86, runoff) * upright * (0.4 + 1.2 * wide.b);

  /* Once life has returned, moss finds the damp and shaded places. */
  float damp = (1.0 - sat(la.r * 0.8)) * 0.6 + sat(N.y) * 0.45 + (1.0 - smoothstep(0.3, 4.5, vWorld.y)) * 0.5;
  /* Under the dome it only gets a few cushions, or the shaft of light would turn green. */
  float moss = uLife * smoothstep(0.92, 1.32, damp + (wide.b - 0.5) * 1.7 + (near.b - 0.5) * 0.8 - (region == 2 ? 0.55 : 0.0)) * (1.0 - wet);
  moss *= mat == 2 ? 0.0 : 1.0;
  albedo = mix(albedo, vec3(0.098, 0.138, 0.062) * (0.6 + 0.9 * near.b), moss * 0.8);
  slope = mix(slope, slope * 1.6, moss);

  vec3 bump = unit(N - T * slope.x - B * slope.y);
#endif

  /* The bake knows only the flat wall; lean each part of it towards the bump. */
  vec3 lean = bump - N;
  float skyLean = 1.0 + 1.25 * dot(lean, vec3(0.0, 0.72, 0.55));
  float shaftLean = 1.0 + 1.1 * lean.y;
  float sunLean = 1.0 + 1.9 * dot(lean, uSunDir) / max(0.25, dot(N, uSunDir) + 0.15);

  vec3 E = la.r * max(skyLean, 0.0) * skyTint();
  E += la.g * max(shaftLean, 0.0) * vec3(0.92, 0.96, 1.0) * uShaft;

  vec3 local = uLocal[region];
  if (region == 0) local *= vWorld.z > 85.0 ? uGate.x : vWorld.z > 68.0 ? uGate.y : vWorld.z > 51.0 ? uGate.z : uGate.w;
  if (region == 3 && uSpectrumPower > 0.0) {
    /* The hall of work 2: its floor shows the drawn light, its walls the ends
       of the rays, and everything the blurred colour that bounces about. */
    vec3 l = (uSpectrumFrame * vec4(vWorld, 1.0)).xyz;
    vec3 nl = mat3(uSpectrumFrame) * N;
    vec2 s = l.xz / 22.0 + 0.5;
    if (max(abs(l.x) - 9.7, abs(l.z) - 10.8) < 0.0) {
      local += softly(clamp(s, 0.06, 0.94), mix(5.5, 7.5, sat(l.y / 8.0))) * uSpectrumPower * 4.0;
      if (nl.y > 0.7) E += textureLod(uSpectrum, s, 0.0).rgb * uSpectrumPower * (1.0 - smoothstep(0.0, 0.3, l.y));
      else if (abs(nl.y) < 0.5) {
        float around = abs(nl.x) < abs(nl.z)
          ? (nl.z < 0.0 ? l.x + 9.5 : 49.5 - l.x)
          : (nl.x < 0.0 ? 29.5 - l.z : 69.5 + l.z);
        E += textureLod(uWall, vec2(around / 80.0, 0.5), 0.0).rgb * uSpectrumPower * (1.0 - smoothstep(6.6, 8.1, l.y));
      }
    }
  }
  E += la.b * local;

  if (uSunReady > 0.5) {
    lb *= lb * ${LIGHT_RANGE[3].toFixed(2)};
    vec3 sunColor = mix(vec3(1.9, 0.86, 0.40), vec3(2.05, 1.58, 1.14), uSunMix.z);
    E += dot(lb, uSunMix) * max(sunLean, 0.0) * sunColor * 1.5;
  }

  /* Whoever stands here keeps some sky off the floor. */
  vec3 under = vWorld - uFigure;
  E *= 1.0 - 0.72 * exp(-dot(under.xz, under.xz) * 7.0) * (1.0 - smoothstep(0.0, 0.5, abs(under.y))) * step(0.5, N.y);
  under = vWorld - uPup.xyz;
  vec2 lies = vec2(under.x * cos(uPup.w) - under.z * sin(uPup.w), under.x * sin(uPup.w) + under.z * cos(uPup.w));
  E *= 1.0 - 0.66 * exp(-dot(lies * lies, vec2(48.0, 13.0))) * (1.0 - smoothstep(0.0, 0.35, abs(under.y))) * step(0.5, N.y);

  E += lampLight(vWorld, bump) * 1.0;

  if (uShow.x > 0.0 && abs(N.y) < 0.75) {
    /* Whatever stands is lit from below, from where the procession has been. */
    float a = angle(vWorld.x, vWorld.z);
    a = a < -0.35 ? a + 2.0 * PI : a;
    float far = length(vWorld.xz);
    float q = mod(a / (2.0 * PI) * 7.0 + 7.0, 7.0);
    int i = clamp(int(q), 0, 6);
    vec3 hue = mix(uShowHue[i], uShowHue[(i + 1) % 7], smoothstep(0.3, 0.7, fract(q)));
    float up = max(0.0, vWorld.y - 0.8);
    float wash = exp(-up * 0.115) * (0.8 + 0.2 * sin(up * 1.3 - uTime * 0.9 + a * 9.0) * uShow.z);
    E += hue * uShow.x * uShow.z * wash * smoothstep(0.0, 0.3, uShow.y - a) * smoothstep(22.0, 25.0, far) * (0.55 + 0.45 * dot(bump, N) - 0.35 * bump.y);
  }

  if (region == 4 && uBobPower > 0.0) {
    /* The bobs hang in a regular row, so only the nearest few can matter. */
    vec3 p = (uBobFrame * vec4(vWorld, 1.0)).xyz;
    float c = (p.z - uBobRow.x) / max(uBobRow.y, 1e-3);
    vec3 n = mat3(uBobFrame) * bump;
    int i0 = int(floor(c)) - 1;
    for (int i = 0; i < 4; i++) {
      int k = clamp(i0 + i, 0, 36);
      if (k != i0 + i) continue;
      vec3 l = uBobs[k].xyz - p;
      float d2 = max(dot(l, l), 1e-6);
      E += vec3(1.0, 0.86, 0.66) * uBobs[k].w * uBobPower * sat(dot(n, l) / sqrt(d2) * 0.8 + 0.2) / (0.25 + d2);
    }
  }

  vec3 c = albedo * E;

#ifndef MIRROR
  /* Sheen: the sky mirrored in worn or wet stone, where the sky is visible. */
  vec3 R = reflect(-V, unit(mix(N, bump, 0.35)));
  float F = pow(1.0 - sat(dot(V, N)), 5.0);
  float open = sat(la.r * 1.1);
  c += atmosphere(vec3(R.x, abs(R.y), R.z)) * open * open * gloss * (0.05 + 0.95 * F) * step(0.0, R.y + 0.2);
  float spec = pow(sat(dot(R, unit(uLamp - vWorld))), 24.0);
  c += uLampColor * uLampPower * spec * gloss * 0.35 / (0.6 + dot(uLamp - vWorld, uLamp - vWorld));
#endif

  c = applyFog(c, vWorld, eye);
  outColor = vec4(develop(c, vWorld), 1.0);
}`;

export function createStone(kit: Kit, lightA: Texture) {
  const own = uniforms({
    uLightA: { value: lightA },
    uLightB: { value: null as Texture | null },
    uSunReady: { value: 0 },
    uSpectrum: { value: null as Texture | null },
    uSoft: { value: null as Texture | null },
    uWall: { value: null as Texture | null },
    uSpectrumFrame: { value: null as unknown },
    uSpectrumPower: { value: 0 },
    uBobs: { value: null as unknown },
    uBobPower: { value: 0 },
    uBobFrame: { value: null as unknown },
    uBobRow: { value: null as unknown },
    uShow: { value: new Vector3() },
    uShowHue: { value: [[1, 0.72, 0.42], [1, 0.5, 0.2], [1, 0.42, 0.62], [1, 0.55, 0.26], [0.3, 0.55, 1], [0.95, 0.82, 0.62], [0.42, 0.92, 0.48]].map((c) => new Vector3(...c)) },
  });
  const make = (defines: Record<string, string>) =>
    new ShaderMaterial({ glslVersion: GLSL3, uniforms: own, vertexShader: vertex, fragmentShader: fragment(), defines });
  const material = make({});
  const mirror = make({ MIRROR: '' });
  const mesh = new Mesh(stoneGeometry(kit), material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return { mesh, material, mirror, uniforms: own };
}
export type Stone = ReturnType<typeof createStone>;

/** The whole museum once more, small enough to stand on a table. */
export function createModel(stone: Stone) {
  const own = uniforms({
    uLightA: stone.uniforms.uLightA,
    uLightB: stone.uniforms.uLightB,
    uSunReady: stone.uniforms.uSunReady,
    /** Centre of its sea and horizontal scale. */
    uSeat: { value: new Vector4() },
    uTall: { value: 1.4 },
  });
  const mesh = new Mesh(stone.mesh.geometry, new ShaderMaterial({
    glslVersion: GLSL3, uniforms: own,
    vertexShader: /* glsl */ `${SAFE}
      in vec2 aLight; in vec4 aInfo;
      uniform vec4 uSeat; uniform float uTall;
      out vec3 vWorld, vHere, vN; out vec2 vLight; out vec3 vKind;
      void main() {
        vWorld = position; vN = normal; vLight = aLight; vKind = aInfo.xyz;
        vHere = uSeat.xyz + position * vec3(1.0, uTall, 1.0) * uSeat.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(vHere, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      uniform sampler2D uLightA, uLightB; uniform float uSunReady, uShaft; uniform vec3 uLocal[16];
      in vec3 vWorld, vHere, vN; in vec2 vLight; in vec3 vKind; out vec4 outColor;
      #define vInfo floor(vKind + 0.5)
      void main() {
        vec3 N = unit(vN);
        vec3 la = texture(uLightA, vLight).rgb, lb = texture(uLightB, vLight).rgb;
        if (vWorld.y < -0.03 || length(vWorld.xz) > 118.0) discard;
        la *= la * vec3(${LIGHT_RANGE.slice(0, 3).map((v) => v.toFixed(2)).join(', ')});
        vec3 E = la.r * skyTint() * 1.25;
        E += la.g * uShaft * vec3(0.92, 0.96, 1.0) + la.b * uLocal[clamp(int(vInfo.y + 0.5), 0, 15)];
        if (uSunReady > 0.5) {
          E += dot(lb * lb * ${LIGHT_RANGE[3].toFixed(2)}, uSunMix) * mix(vec3(1.9, 0.86, 0.40), vec3(2.05, 1.58, 1.14), uSunMix.z) * 1.5;
        }
        E += lampLight(vHere, N) * 0.55;
        /* Unglazed white clay. */
        vec3 albedo = vec3(0.66, 0.65, 0.625) * (0.88 + 0.2 * vInfo.z / 255.0);
        outColor = vec4(develop(albedo * E, vHere), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return { mesh, uniforms: own };
}
