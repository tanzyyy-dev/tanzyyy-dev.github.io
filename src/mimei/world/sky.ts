import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, GLSL3, Mesh, Points, ShaderMaterial, SphereGeometry } from 'three';
import { GLSL, uniforms } from '../core/shared';
import { mulberry } from './kit';

/** Dome with cloud bands; the disc of the sun; stars that wait for time. */
export function createSky(starCount: number) {
  const dome = new Mesh(
    new SphereGeometry(900, 48, 32),
    new ShaderMaterial({
      glslVersion: GLSL3,
      side: BackSide,
      depthWrite: false,
      uniforms: uniforms({}),
      vertexShader: /* glsl */ `
        out vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vDir;
        out vec4 outColor;
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = atmosphere(d);
          float k = smoothstep(0.0, 1.0, uDawn);
          if (d.y > 0.004) {
            /* Two sheets of stratus on a plane far above the sea. */
            vec2 p = d.xz / (d.y + 0.055);
            float t = uFlowTime * 0.0011;
            float broad = texture(uNoise, p * vec2(0.021, 0.052) + vec2(t, 0.0)).b;
            float thin = texture(uNoise, p * vec2(0.075, 0.24) + vec2(t * 2.3, 0.4)).b;
            float band = smoothstep(0.47, 0.80, broad * 0.72 + thin * 0.36);
            band *= smoothstep(0.004, 0.09, d.y) * (1.0 - smoothstep(0.30, 0.85, d.y));
            float toSun = max(dot(d, uSunDir), 0.0);
            vec3 lit = mix(atmosphere(normalize(vec3(d.x, d.y * 0.35, d.z))) * 1.04 + 0.012, vec3(1.7, 0.80, 0.46) * (0.35 + 1.1 * pow(toSun, 5.0)) + vec3(0.10, 0.06, 0.09), k);
            c = mix(c, lit, band * mix(0.42, 0.62, k));
          }
          float s = dot(d, uSunDir);
          float disc = smoothstep(0.99985, 0.99992, s) * k;
          c += disc * vec3(26.0, 14.0, 6.5) * smoothstep(-0.012, 0.004, d.y);
          float reach = max(uChroma.w, smoothstep(180.0, 420.0, uChroma.z));
          outColor = vec4(tint(c, reach), 1.0);
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 10;

  const rnd = mulberry(77);
  const pos = new Float32Array(starCount * 3);
  const info = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const y = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
    // Few bright stars, many faint ones; slight spread of temperature.
    info.set([rnd() ** 7, rnd(), rnd()], i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aStar', new BufferAttribute(info, 3));
  const stars = new Points(
    g,
    new ShaderMaterial({
      glslVersion: GLSL3,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: uniforms({}),
      vertexShader: /* glsl */ `
        uniform float uFlowTime;
        uniform float uStars;
        uniform float uDawn;
        uniform vec2 uResolution;
        in vec3 aStar;
        out vec3 vStar;
        void main() {
          /* The sky turns about a tilted pole, but only once time runs. */
          float a = uFlowTime * 0.0045;
          vec3 axis = normalize(vec3(0.16, 0.57, -0.80));
          vec3 p = position * cos(a) + cross(axis, position) * sin(a) + axis * dot(axis, position) * (1.0 - cos(a));
          float twinkle = 1.0 - 0.45 * step(0.001, uFlowTime) * (0.5 + 0.5 * sin(uFlowTime * (1.5 + aStar.y * 4.0) + aStar.z * 40.0));
          float low = smoothstep(0.02, 0.30, p.y);
          float faint = (0.10 + 2.2 * aStar.x) * twinkle * low * mix(0.42, 1.0, uStars) * (1.0 - smoothstep(0.1, 0.62, uDawn));
          vStar = mix(vec3(1.0, 0.84, 0.70), vec3(0.74, 0.86, 1.0), aStar.y) * faint;
          vec4 q = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(p * 800.0, 1.0);
          gl_Position = q.xyww;
          gl_PointSize = (1.3 + 2.4 * aStar.x) * uResolution.y / 900.0;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vStar;
        out vec4 outColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float reach = max(uChroma.w, smoothstep(180.0, 420.0, uChroma.z));
          outColor = vec4(tint(vStar, reach) * smoothstep(0.5, 0.05, d), 1.0);
        }`,
    }),
  );
  stars.frustumCulled = false;
  stars.renderOrder = 11;
  return { dome, stars };
}

/** The sea: a mirror until flow returns, then slow swell and small ripples. */
export function createSea() {
  const own = uniforms({
    uMirror: { value: null as unknown },
    uMirrorMatrix: { value: null as unknown },
  });
  const g = new BufferGeometry();
  // A large fan whose rings widen with distance keeps the horizon straight.
  const rings = [0, 40, 120, 400, 1400, 6000];
  const seg = 48;
  const pos: number[] = [];
  const idx: number[] = [];
  rings.forEach((r) => {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.sin(a) * r, 0, Math.cos(a) * r);
    }
  });
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i;
      const b = j * seg + ((i + 1) % seg);
      idx.push(a, a + seg, b, b, a + seg, b + seg);
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  const mesh = new Mesh(
    g,
    new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: own,
      vertexShader: /* glsl */ `
        out vec3 vWorld;
        void main() {
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld;
        out vec4 outColor;
        uniform sampler2D uMirror;
        uniform mat4 uMirrorMatrix;

        vec2 ripples(vec2 p, float t, float dist) {
          vec2 a = texture(uNoise, p * 0.031 + vec2(t * 0.006, t * 0.004)).rg - 0.5;
          vec2 b = texture(uNoise, p * 0.113 + vec2(-t * 0.011, t * 0.009)).rg - 0.5;
          vec2 c = texture(uNoise, p * 0.37 + vec2(t * 0.021, -t * 0.017)).rg - 0.5;
          float near = 1.0 / (1.0 + dist * 0.02);
          return a * 0.55 + b * 0.5 * near + c * 0.42 * near * near;
        }

        void main() {
          vec3 v = cameraPosition - vWorld;
          float dist = length(v);
          v /= dist;
          float swell = uFlow * mix(1.0, 1.5, uDawn);
          vec2 slope = ripples(vWorld.xz, uFlowTime, dist) * swell * 0.62;
          /* Even still water gives way around someone standing in it. */
          vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

          vec4 m = uMirrorMatrix * vec4(vWorld, 1.0);
          vec2 uvm = m.xy / m.w;
          vec2 bend = n.xz * vec2(1.0, 1.7) * (0.10 + 0.55 / (1.0 + dist * 0.06));
          vec3 refl = textureLod(uMirror, clamp(uvm + bend, 0.001, 0.999), swell * 1.6).rgb;

          float cosv = sat(dot(v, n));
          float f = mix(0.13, 1.0, pow(1.0 - cosv, 3.2));
          vec3 deep = mix(vec3(0.010, 0.016, 0.026), vec3(0.028, 0.050, 0.066), smoothstep(0.0, 1.0, uDawn));
          deep += lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * vec3(0.020, 0.024, 0.026);
          vec3 c = mix(deep, refl, f);

          /* Glitter path: ripples smear the sun upright, never sideways. */
          vec3 r = reflect(-v, n);
          vec3 up = normalize(vec3(r.x, abs(r.y), r.z));
          float aside = max(dot(normalize(up.xz), normalize(uSunDir.xz)), 0.0);
          float path = pow(aside, 260.0) * exp(-abs(up.y - uSunDir.y) * 5.5);
          float spark = pow(max(dot(up, uSunDir), 0.0), 700.0) * swell / (1.0 + dist * 0.012);
          c += smoothstep(0.35, 1.0, uDawn) * vec3(1.0, 0.58, 0.28) * (path * 0.75 + spark * 5.0);

          /* The mirror already carries fog; only the far water dissolves. */
          float far = fogAmount(vWorld, cameraPosition);
          c = mix(c, develop(fogColor(vWorld - cameraPosition), vWorld), far * smoothstep(60.0, 420.0, dist));
          outColor = vec4(develop(c, vWorld), 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  return { mesh, uniforms: own };
}
