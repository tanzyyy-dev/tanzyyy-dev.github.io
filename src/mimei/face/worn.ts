import { BufferAttribute, Vector3, type BufferGeometry } from 'three';
import { GLSL } from '../core/shared';
import { shape } from '../world/figure';

/** Where the eyes are in the figure; a little further out of the hood than in the finale, so that one sees them from the side as well. */
export const EYES = new Vector3(0, 1.538, 0.066);

/** How everything on the head follows the figure. */
export const carry = /* glsl */ `
  #define PI 3.14159265359
  ${shape}
  uniform vec2 uHead;   /* where the head turns to inside the hood, in radians: to the side, up */
  const vec3 EYES = vec3(${EYES.toArray().map((v) => v.toFixed(3)).join(', ')});
  const vec3 NECK = vec3(0.0, -0.100, -0.055);
  vec3 turned(vec3 v) {
    float c = cos(uHead.y), s = sin(uHead.y); v = vec3(v.x, v.y * c + v.z * s, v.z * c - v.y * s);
    c = cos(uHead.x); s = sin(uHead.x); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
  }
  /* A place on the head, in metres from the middle between the eyes. Below the jaw the neck stays where it is. */
  vec3 place(vec3 p) { return carried(EYES + 1.06 * mix(p, NECK + turned(p - NECK), smoothstep(-0.150, -0.095, p.y))); }
`;

/** The light that reaches it. */
export const light = /* glsl */ `
  ${GLSL}
  uniform float uAmbient; uniform float uShow; uniform vec3 uSunIn;
  /* 1: the hood is down, and nothing keeps the light away. */
  uniform float uOpen; uniform vec3 uHair; uniform float uDusk;   /* the sun has come down to here, in metres above the floor */
  in vec3 vWorld; in vec3 vN; in vec3 vIn; out vec4 outColor;
  void dissolve() { if (uShow < 0.999 && hash12(floor(gl_FragCoord.xy)) > uShow) discard; }
  float risen() { return smoothstep(-0.02, 0.02, vIn.y - uDusk); }
  /* The sun comes in through the opening of the hood only. The rim is soft wool a hand's breadth away: its shade has no edge. */
  float sunlit() {
    vec2 h = (vIn.xy + uSunIn.xy * ((0.128 - vIn.z) / max(uSunIn.z, 0.05)) - vec2(0.0, 1.512)) / vec2(0.104, 0.152);
    return mix((1.0 - smoothstep(0.58, 1.22, length(h))) * smoothstep(0.02, 0.30, uSunIn.z), 1.0, uOpen) * uAmbient * risen();
  }
  vec3 sky(vec3 n) {
    vec3 c = atmosphere(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.5 * n.y) * 0.40 + atmosphere(unit(vec3(n.x, 0.04, n.z) + 1e-4)) * 0.45 * (1.0 - 0.4 * abs(n.y));
    return c * mix(0.42, 1.0, max(uOpen, smoothstep(-0.03, 0.14, vIn.z))) * mix(0.22, 1.0, risen()) * uAmbient;
  }
  const vec3 SUN = vec3(0.53, 0.395, 0.275);
  /* The last thing a shader does: a pixel that goes earlier takes the differences to its neighbours along. */
  void show(vec3 c) { dissolve(); outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0); }
`;

/** A shader gets every attribute it names, also those of looks that were not fetched: what is missing is handled differently by every graphics driver. */
export const still = (g: BufferGeometry) => {
  const none = new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3);
  for (const name of ['aRaise', 'aWorry', 'aJoy', 'aDown', 'aPout', 'aGape']) g.setAttribute(name, none);
};
