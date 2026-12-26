/**
 * Uniforms and GLSL shared by every material, so that sky, sea, stone and
 * works always agree about light, fog and colour.
 */
import { Color, Vector2, Vector3, Vector4, type IUniform, type Texture } from 'three';
import { SAFE } from './safe';

const u = <T>(value: T): IUniform<T> => ({ value });

/** How far each property of the world has come back, 0 to 1. */
export const shared = {
  uTime: u(0),
  /** World time: stands still until the third work has been walked through. */
  uFlowTime: u(0),
  /** 0 is the hour before dawn, 1 is sunrise. */
  uDawn: u(0),
  uSunDir: u(new Vector3(0, 0.03, 1)),
  /** The eaten sun: darkness, growth of its disc, mouthfuls taken (0 to 3), ring of light around the hole. */
  uEclipse: u(new Vector4(0, 0, 0, 0)),
  /** Weights of the three baked sun positions. */
  uSunMix: u(new Vector3(0, 0, 0)),
  /** 1 on the floor of the sea: water instead of air, everywhere at once. */
  uDeep: u(0),
  uFlow: u(0),
  uLife: u(0),
  uWord: u(0),
  uStars: u(0),
  /** Colour spreads from a point: xz = origin, z = radius, w = base amount. */
  uChroma: u(new Vector4(0, 0, 0, 0)),
  uLamp: u(new Vector3(0, 2, 0)),
  uLampColor: u(new Color(1, 1, 1)),
  uLampPower: u(1),
  uFigure: u(new Vector3(0, 0, 0)),
  /** The small dog at the visitor's side: where it stands and which way it looks. */
  uPup: u(new Vector4(0, -99, 0, 0)),
  /** rgb x intensity of the baked local lights, per region. */
  uLocal: u(Array.from({ length: 16 }, () => new Vector3(0, 0, 0))),
  uShaft: u(0.36),
  /** Lanterns along the causeway: one amount per pair, far end first. */
  uGate: u(new Vector4(0, 0, 0, 0)),
  /** Height of the mirror plane in use. */
  uPlane: u(0),
  uResolution: u(new Vector2(1, 1)),
  uNoise: u<Texture | null>(null),
};

export type Shared = typeof shared;

/** Uniform block for a material: shared ones by reference plus its own. */
export function uniforms<T extends Record<string, IUniform>>(own: T): Shared & T {
  return { ...shared, ...own };
}

export const GLSL = /* glsl */ `
precision highp float;
precision highp sampler2D;
${SAFE}
uniform float uTime;
uniform float uFlowTime;
uniform float uDawn;
uniform vec3 uSunDir;
uniform vec3 uSunMix;
uniform vec4 uEclipse;
uniform float uDeep;
uniform float uFlow;
uniform float uLife;
uniform float uStars;
uniform vec4 uChroma;
uniform vec3 uLamp;
uniform vec3 uLampColor;
uniform float uLampPower;
uniform vec3 uFigure;
uniform vec4 uPup;
uniform float uPlane;
uniform vec2 uResolution;
uniform sampler2D uNoise;

#define PI 3.14159265359
#define sat(x) clamp(x, 0.0, 1.0)

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 hash31(float p) { vec3 q = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }

/* The world is a silver print until colour is released. The front of the
   wave is slightly over-saturated, like dye arriving in water. */
float luma(vec3 c) { return dot(c, vec3(0.24, 0.52, 0.24)); }
float chromaAt(vec3 p) {
  float d = length(p.xz - uChroma.xy);
  float k = 1.0 - smoothstep(uChroma.z - 26.0, uChroma.z, d);
  return max(uChroma.w, k);
}
vec3 tint(vec3 c, float k) { return mix(vec3(luma(c)) * vec3(1.0, 0.985, 0.955), c, k); }
vec3 develop(vec3 c, vec3 p) {
  float k = chromaAt(p);
  float edge = k * (1.0 - k) * 4.0;
  return tint(c, k * (1.0 + 0.7 * edge));
}

/* Water, looked into in direction d: the last of the light is above, and below it is always night. */
vec3 abyss(vec3 d) {
  vec3 c = mix(vec3(0.0035, 0.0140, 0.0300), vec3(0.0130, 0.0620, 0.0980), smoothstep(-0.35, 0.75, d.y));
  return c + vec3(0.030, 0.130, 0.165) * pow(sat(d.y), 3.0);
}

/* Sky radiance without stars. One function, so fog and sea always meet it.
   Before dawn a cold band lies in the north, ahead of whoever arrives; the sun
   comes up in the south, along the causeway. */
vec3 atmosphere(vec3 d) {
  if (uDeep > 0.5) return abyss(d);
  float y = max(d.y, 0.0);
  vec2 flatDir = unit(d.xz + 1e-5);
  float toSun = dot(flatDir, unit(uSunDir.xz));
  float north = pow(sat(0.5 - 0.5 * toSun), 3.0);
  float a = 1.0 - exp(-y * 7.5);
  float b = 1.0 - exp(-y * 2.1);

  vec3 h0 = mix(vec3(0.062, 0.075, 0.108), vec3(0.72, 0.76, 0.82), north);
  h0 += vec3(0.34, 0.35, 0.36) * north * exp(-y * 46.0);
  vec3 m0 = mix(vec3(0.034, 0.045, 0.078), vec3(0.150, 0.182, 0.255), north);
  vec3 z0 = vec3(0.012, 0.018, 0.040);

  float south = sat(toSun * 0.5 + 0.5);
  vec3 h1 = mix(vec3(0.46, 0.42, 0.50), vec3(1.50, 0.80, 0.42), pow(south, 7.0));
  vec3 m1 = mix(vec3(0.30, 0.35, 0.52), vec3(0.92, 0.66, 0.56), pow(south, 14.0));
  vec3 z1 = vec3(0.100, 0.170, 0.340);

  float k = smoothstep(0.0, 1.0, uDawn);
  vec3 h = mix(h0, h1, k), m = mix(m0, m1, k), z = mix(z0, z1, k);
  vec3 c = mix(mix(h, m, a), z, b);
  // Aureole of the rising sun.
  float s = max(dot(d, uSunDir), 0.0);
  c += k * (vec3(1.0, 0.55, 0.26) * pow(s, 24.0) * 0.42 + vec3(1.0, 0.70, 0.40) * pow(s, 260.0) * 1.1);
  if (uEclipse.x > 0.0) {
    /* Without the sun, evening stands at every horizon at once and night in the middle of the sky. */
    vec3 rim = mix(vec3(0.20, 0.118, 0.078), vec3(0.46, 0.25, 0.125), pow(south, 4.0));
    vec3 e = mix(mix(rim, vec3(0.028, 0.040, 0.080), 1.0 - exp(-y * 11.0)), vec3(0.007, 0.010, 0.026), b);
    e += vec3(0.30, 0.35, 0.46) * uEclipse.w * (pow(s, 60.0) * 0.34 + pow(s, 9.0) * 0.08);
    c = mix(c, e, uEclipse.x);
  }
  return c;
}

/* The sky as an even light, for whatever lies open to all of it. */
vec3 skyTint() { return uDeep > 0.5 ? vec3(0.030, 0.115, 0.160) : mix(mix(vec3(0.235, 0.275, 0.360), vec3(0.50, 0.52, 0.66), smoothstep(0.0, 1.0, uDawn)), vec3(0.115, 0.125, 0.175), uEclipse.x); }

/* Sea fog: thin nearby, and thickest close to the water. */
float fogAmount(vec3 p, vec3 eye) {
  vec3 v = p - eye;
  float dist = length(v);
  if (uDeep > 0.5) return 1.0 - exp(-dist * 0.034);
  float falloff = 0.055;
  float dy = v.y;
  float a = exp(-max(eye.y, 0.0) * falloff);
  float m = clamp(abs(dy), 0.01, 1500.0) * falloff;
  float t = dy > 0.0 ? (1.0 - exp(-m)) / m : (exp(m) - 1.0) / m;
  float od = dist * a * max(t, 0.0) * mix(0.0074, 0.0046, uDawn);
  return 1.0 - exp(-od * od * 0.35 - od * 0.5);
}
vec3 fogColor(vec3 v) {
  vec3 d = unit(v);
  if (uDeep > 0.5) return abyss(d);
  d.y = abs(d.y) * 0.5 + 0.015;
  return atmosphere(unit(d));
}
vec3 applyFog(vec3 c, vec3 p, vec3 eye) {
  return mix(c, fogColor(p - eye), fogAmount(p, eye));
}

/* The small light that goes with the visitor. */
vec3 lampLight(vec3 p, vec3 n) {
  vec3 l = uLamp - p;
  float d2 = dot(l, l);
  float nl = dot(n, l) / sqrt(d2 + 1e-4);
  return uLampColor * uLampPower * sat(nl * 0.75 + 0.25) / (0.35 + d2);
}
`;
