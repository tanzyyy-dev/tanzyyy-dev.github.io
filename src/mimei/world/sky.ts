import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, GLSL3, Mesh, Points, ShaderMaterial, SphereGeometry, Vector4 } from 'three';
import { gpu, mirrored } from '../core/gpu';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import { mulberry } from './kit';

/** What the bloom would lay around the sun, where there is none. */
const HALO = /* glsl */ `
          float away = acos(clamp(s, -1.0, 1.0)) * 57.2958;
          c += vec3(1.0, 0.72, 0.44) * (2.6 * exp(-away * 0.9) + 0.55 * exp(-away * 0.17)) * k * (1.0 - uEclipse.x);
`;

/** Dome with cloud bands; the disc of the sun; stars that wait for time. */
export function createSky(starCount: number) {
  const dome = new Mesh(
    new SphereGeometry(900, 48, 32),
    new ShaderMaterial({
      glslVersion: GLSL3,
      side: BackSide,
      depthWrite: false,
      uniforms: uniforms({}),
      vertexShader: /* glsl */ `${SAFE}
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
          vec3 d = unit(vDir);
          vec3 c = atmosphere(d);
          float k = smoothstep(0.0, 1.0, uDawn);
          /* Two sheets of stratus on a plane far above the sea. */
          vec2 p = d.xz / (max(d.y, 0.0) + 0.055);
          float t = uFlowTime * 0.0011;
          float broad = texture(uNoise, p * vec2(0.021, 0.052) + vec2(t, 0.0)).b;
          float thin = texture(uNoise, p * vec2(0.075, 0.24) + vec2(t * 2.3, 0.4)).b;
          if (d.y > 0.004) {
            float band = smoothstep(0.47, 0.80, broad * 0.72 + thin * 0.36);
            band *= smoothstep(0.004, 0.09, d.y) * (1.0 - smoothstep(0.30, 0.85, d.y));
            float toSun = max(dot(d, uSunDir), 0.0);
            vec3 lit = mix(atmosphere(unit(vec3(d.x, d.y * 0.35, d.z))) * 1.04 + 0.012, vec3(1.7, 0.80, 0.46) * (0.35 + 1.1 * pow(toSun, 5.0)) + vec3(0.10, 0.06, 0.09), k);
            c = mix(c, lit, band * mix(0.42, 0.62, k));
          }
          float s = dot(d, uSunDir);
          float disc = smoothstep(0.99985, 0.99992, s) * k;
          float above = smoothstep(-0.012, 0.004, d.y);
          if (uEclipse.y > 0.0) {
          /* The sun as something that can be eaten: degrees on the sky around its middle. */
          vec3 side = unit(cross(vec3(0.0, 1.0, 0.0), uSunDir));
          vec2 q = vec2(dot(d, side), dot(d, cross(uSunDir, side))) * 57.2958;
          float r = length(q), a = angle(q.y, q.x);
          float strands = texture(uNoise, vec2(a * 0.21 + 0.37, 0.12 + r * 0.004)).b * texture(uNoise, vec2(a * 0.67, 0.61 - r * 0.006)).b * 3.4;
          if (s > 0.9) {
            float R = mix(0.95, 2.25, uEclipse.y);
            float ball = 1.0 - smoothstep(R - 0.035, R + 0.035, r);
            float left = 1.0;
            for (int i = 0; i < 3; i++) {
              float n = float(i), bite = sat(uEclipse.z - n);
              if (bite <= 0.0) continue;
              /* Each mouthful leaves the marks of the teeth. */
              float from = 0.35 - n * 0.55 + n * n * 0.42;
              vec2 at = q - R * vec2(cos(from), sin(from)) * mix(1.9, i == 2 ? 0.1 : 0.72, bite);
              float mouth = R * (i == 2 ? 1.5 : 0.80) + 0.075 * R * abs(sin(angle(at.y, at.x) * 8.0));
              left *= smoothstep(mouth - 0.04, mouth + 0.04, length(at));
            }
            float gone = ball * (1.0 - left);
            c = mix(c, vec3(0.0015, 0.002, 0.004), gone);
            disc = ball * left;
            float out1 = max(r - R, 0.0);
            float wide = 0.75 + 0.5 * cos(a * 2.0 + 0.5);
            vec3 ring = vec3(0.92, 0.97, 1.10) * (exp(-out1 * 9.0) * 2.6 + exp(-out1 * mix(1.5, 0.85, wide)) * (0.22 + 0.95 * strands * wide) * 1.15);
            c += ring * uEclipse.w * (1.0 - ball) * above;
          }
          }
          c += disc * vec3(26.0, 14.0, 6.5) * above;
${gpu.bloom ? '' : HALO}          float reach = max(uChroma.w, smoothstep(180.0, 420.0, uChroma.z));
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
      vertexShader: /* glsl */ `${SAFE}
        uniform float uFlowTime;
        uniform float uStars;
        uniform float uDawn;
        uniform vec2 uResolution;
        in vec3 aStar;
        out vec3 vStar;
        void main() {
          /* The sky turns about a tilted pole, but only once time runs. */
          float a = uFlowTime * 0.0045;
          vec3 axis = unit(vec3(0.16, 0.57, -0.80));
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
          outColor = vec4(tint(vStar, reach) * (1.0 - smoothstep(0.05, 0.5, d)), 1.0);
        }`,
    }),
  );
  stars.frustumCulled = false;
  stars.renderOrder = 11;
  return { dome, stars };
}

const RINGS = 18;

/** The sea: a mirror until flow returns, then slow swell and small ripples; rings spread from whatever falls into it. */
export function createSea() {
  const own = uniforms({
    uMirror: { value: null as unknown },
    uMirrorMatrix: { value: null as unknown },
    /** x, z, moment of the fall, size */
    uRings: { value: Array.from({ length: RINGS }, () => new Vector4(0, 0, -1e3, 0)) },
    uRingsTill: { value: -1 },
    /** Something shines at the bottom of the pool in the middle. */
    uBelow: { value: 0 },
  });
  let next = 0;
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
      vertexShader: /* glsl */ `${SAFE}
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
        uniform vec4 uRings[${RINGS}]; uniform float uRingsTill; uniform float uBelow;

        /* Slope of the rings: a few crests that run outwards, grow long and die. */
        vec2 rings(vec2 p) {
          vec2 sum = vec2(0.0);
          if (uTime > uRingsTill) return sum;
          for (int i = 0; i < ${RINGS}; i++) {
            vec4 q = uRings[i];
            float age = uTime - q.z;
            float life = 1.6 + 2.4 * q.w;
            if (q.w <= 0.0 || age > life) continue;
            vec2 d = p - q.xy;
            float r = length(d) + 1e-3;
            float front = age * (1.5 + 2.6 * q.w);
            float x = front - r;
            float wide = 0.35 + 0.9 * q.w + age * 0.5;
            if (x < -0.4 || x > wide * 3.0) continue;
            float wave = 5.6 / max(0.35 + 1.1 * q.w + 0.22 * age, 0.1);
            float k = smoothstep(-0.35, 0.15, x) * exp(-max(x, 0.0) / max(wide, 0.1)) * (1.0 - age / max(life, 0.1));
            sum += d / r * sin(x * wave) * k * q.w * 1.1 / (0.7 + 0.16 * r);
          }
          return sum;
        }

        vec2 ripples(vec2 p, float t, float dist) {
          vec2 a = texture(uNoise, p * 0.031 + vec2(t * 0.006, t * 0.004)).rg - 0.5;
          vec2 b = texture(uNoise, p * 0.113 + vec2(-t * 0.011, t * 0.009)).rg - 0.5;
          vec2 c = texture(uNoise, p * 0.37 + vec2(t * 0.021, -t * 0.017)).rg - 0.5;
          float near = 1.0 / (1.0 + dist * 0.02);
          return a * 0.55 + b * 0.5 * near + c * 0.42 * near * near;
        }

        void main() {
          vec3 v = cameraPosition - vWorld;
          float dist = max(length(v), 1e-4);
          v /= dist;
          float swell = uFlow * mix(1.0, 1.5, uDawn);
          vec2 slope = ripples(vWorld.xz, uFlowTime, dist) * swell * 0.62 + rings(vWorld.xz) * 0.34;
          vec3 n = unit(vec3(-slope.x, 1.0, -slope.y));

          vec4 m = uMirrorMatrix * vec4(vWorld, 1.0);
          vec2 uvm = m.xy / max(m.w, 1e-4);
          vec2 bend = n.xz * vec2(1.0, 1.7) * (0.10 + 0.55 / (1.0 + dist * 0.06));
          vec3 back = reflect(-v, n);
          vec3 refl = ${mirrored('textureLod(uMirror, clamp(uvm + bend, 0.001, 0.999), swell * 1.6).rgb', 'back')};

          float cosv = sat(dot(v, n));
          float f = mix(0.13, 1.0, pow(1.0 - cosv, 3.2));
          vec3 deep = mix(vec3(0.010, 0.016, 0.026), vec3(0.028, 0.050, 0.066), smoothstep(0.0, 1.0, uDawn));
          deep += lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * vec3(0.020, 0.024, 0.026);
          vec3 c = mix(deep, refl, f);
          float mid = length(vWorld.xz);
          if (uBelow > 0.0 && mid < 13.5) {
            /* Lights that wander far below, seen through the moving surface. */
            vec2 p = vWorld.xz - v.xz / max(v.y, 0.22) * 1.3 + n.xz * 1.6;
            float g = 0.0;
            for (int i = 0; i < 7; i++) {
              float k = float(i), a = uTime * (0.05 + 0.017 * k) * (mod(k, 2.0) < 1.0 ? 1.0 : -1.0) + k * 2.4;
              vec2 q = p - vec2(cos(a), sin(a)) * (6.6 + 2.6 * sin(k * 1.9 + uTime * 0.11));
              float d2 = dot(q, q);
              g += (exp(-d2 * 0.9) * 0.5 + exp(-d2 * 14.0) * 1.3) * (0.65 + 0.35 * sin(uTime * 0.9 + k * 2.0));
            }
            c += vec3(0.22, 0.78, 0.95) * g * uBelow * (1.0 - 0.75 * f) * (1.0 - smoothstep(12.0, 13.4, mid));
          }

          /* Glitter path: ripples smear the sun upright, never sideways. */
          vec3 r = reflect(-v, n);
          vec3 up = unit(vec3(r.x, abs(r.y), r.z));
          float aside = max(dot(unit(up.xz), unit(uSunDir.xz)), 0.0);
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
  return {
    mesh,
    uniforms: own,
    /** Something of this size (1 is a person) touches the water. */
    ring(x: number, z: number, size: number) {
      const t = shared.uTime.value;
      own.uRings.value[next].set(x, z, t, size);
      next = (next + 1) % RINGS;
      own.uRingsTill.value = Math.max(own.uRingsTill.value, t + 1.6 + 2.4 * size);
    },
  };
}
