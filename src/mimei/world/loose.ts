import { GLSL3, ShaderMaterial, Vector4 } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';

/** Sky and sun for whatever carries no baked light, by the way it faces. */
export const OPEN_AIR = /* glsl */ `
vec3 openSky(vec3 n) {
  vec3 side = unit(vec3(n.x, 0.04, n.z) + 1e-4);
  float level = abs(n.y);
  return skyTint() * (n.y > 0.0 ? mix(0.32, 0.95, n.y) : mix(0.32, 0.16, level)) + atmosphere(side) * 1.25 * (1.0 - level * level);
}
vec3 openSun(vec3 n) {
  return sat(dot(n, uSunDir)) * smoothstep(0.35, 1.0, uDawn) * vec3(2.6, 1.30, 0.68);
}`;

/**
 * Stone that moves, and therefore carries no baked light: it is lit by the sky
 * as seen by its normal, by the sun and by the companion light.
 */
export function looseStone(options: { lines?: boolean; tone?: number } = {}) {
  const own = uniforms({
    uAmbient: { value: 1 },
    /** x: height below which it is still wet, y: strength of the inlay light. */
    uState: { value: new Vector4(0, 0, 0, 0) },
  });
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: own,
    defines: options.lines ? { LINES: '' } : {},
    vertexShader: /* glsl */ `${SAFE}
      in vec2 aShade; /* ambient occlusion, inlay */
      out vec3 vWorld; out vec3 vN; out vec2 vUv; out vec2 vShade; out vec3 vLocal;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vLocal = position;
        vN = mat3(modelMatrix) * normal;
        vUv = uv;
        vShade = aShade;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      uniform float uAmbient; uniform vec4 uState;
      in vec3 vWorld; in vec3 vN; in vec2 vUv; in vec2 vShade; in vec3 vLocal;
      out vec4 outColor;
      void main() {
        vec3 N = unit(vN);
        vec3 V = unit(cameraPosition - vWorld);
        float dist = distance(cameraPosition, vWorld);
        vec4 wide = texture(uNoise, vUv * 0.09);
        vec4 near = texture(uNoise, vUv * 0.42);
        vec4 fine = texture(uNoise, vUv * 2.1);
        float close = 1.0 - smoothstep(3.0, 24.0, dist);
        vec3 T = unit(abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : cross(vec3(0.0, 1.0, 0.0), N));
        vec3 B = cross(N, T);
        vec2 slope = (wide.rg - 0.5) * 0.4 + (near.rg - 0.5) * 0.7 + (fine.rg - 0.5) * 0.7 * close;
        vec3 n = unit(N - T * slope.x - B * slope.y);

        vec3 albedo = vec3(0.37, 0.364, 0.352) * ${(options.tone ?? 1).toFixed(2)};
        albedo *= 1.0 + 0.6 * (wide.b - 0.5) + 0.4 * (near.b - 0.5) + 0.3 * (fine.b - 0.5) * close;
        albedo *= 1.0 - 0.45 * max(near.a, fine.a * close);
        /* Tide mark: what has been under water stays dark for a while. */
        float wet = uState.x * (1.0 - smoothstep(-0.35, 0.25, vLocal.y * 0.0 + (vWorld.y - uState.z) + (wide.b - 0.5) * 0.6));
        albedo *= mix(1.0, 0.34, wet);

        vec3 E = (openSky(n) * vShade.x + openSun(n)) * uAmbient + lampLight(vWorld, n);
        vec3 c = albedo * E;
        vec3 R = reflect(-V, n);
        float F = pow(1.0 - sat(dot(V, n)), 5.0);
        c += atmosphere(vec3(R.x, abs(R.y), R.z)) * mix(0.03, 0.5, wet) * (0.06 + 0.94 * F) * uAmbient;
        #ifdef LINES
        float line = 1.0 - smoothstep(0.03, 0.075, abs(vShade.y)) ;
        c = mix(c, c * 0.35, line * 0.8);
        c += line * uState.y * vec3(1.0, 0.86, 0.62) * (0.75 + 0.25 * sin(uTime * 1.3 + vUv.x * 0.6));
        #endif
        c = applyFog(c, vWorld, cameraPosition);
        outColor = vec4(develop(c, vWorld), 1.0);
      }`,
  });
  return { material, uniforms: own };
}
