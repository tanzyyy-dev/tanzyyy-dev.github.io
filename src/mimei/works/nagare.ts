import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, ClampToEdgeWrapping, GLSL3, HalfFloatType, LinearFilter, Mesh, NearestFilter,
  Points, RGBAFormat, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { clamp } from '../core/director';
import { Pass } from '../core/engine';
import { gpu, mirrored } from '../core/gpu';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import type { Playing } from '../core/sound';
import type { Stage } from '../stage';
import { NAGARE, POOL_STONES, axisAngle, onAxis } from '../world/plan';
import { mulberry } from '../world/kit';
import { Work } from './work';

const K = 4;
/** Side of the simulated square, a little wider than the pool. */
const SPAN = NAGARE.r * 2 + 1;
const KNOTS = 8;

const head = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform vec2 uCell;
in vec2 vUv; out vec4 o;
`;
/** Solid = 0, water = 1. */
const wet = /* glsl */ `uniform sampler2D uBed;`;

class Pair {
  a: WebGLRenderTarget;
  b: WebGLRenderTarget;
  constructor(size: number, linear: boolean) {
    const make = () => new WebGLRenderTarget(size, size, {
      type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: linear ? LinearFilter : NearestFilter,
      magFilter: linear ? LinearFilter : NearestFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping,
    });
    this.a = make();
    this.b = make();
  }
  flip() {
    [this.a, this.b] = [this.b, this.a];
  }
}

/**
 * 4. Walking on a sleeping sea.
 *
 * The pool is a real two-dimensional fluid. Feet, the hem of the cloak and the
 * hand push it; the shear wakes a sparkle that drifts with the current, curls
 * behind the stones and fades. Ripples live in a separate height field.
 */
export class Nagare extends Work {
  readonly k = K;
  pace = 4;
  glow = 0.9;
  framing = { distance: 8.2, pitch: 0.34, rise: 1.2, fov: 48 };
  private n: number;
  private m: number;
  private flow: Pair;
  private press: Pair;
  private div: WebGLRenderTarget;
  private spark: Pair;
  private wave: Pair;
  private bed: WebGLRenderTarget;
  private passes: Record<string, Pass> = {};
  private centre = new Vector3();
  private knots: { p: Vector4; v: Vector4 }[] = [];
  private used = 0;
  private hand: Vector3 | null = null;
  private lastHand = new Vector3();
  private lastFoot = new Vector3();
  private energy = 0;
  private woken = 0;
  private closing = false;
  private stream: Playing | null = null;
  private warm = false;
  private gust = 0;
  private quietFor = 0;
  surface: Mesh<CircleGeometry, ShaderMaterial>;
  private floats: Points<BufferGeometry, ShaderMaterial>;
  private drops: Vector4[] = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0));

  constructor(s: Stage) {
    super(s);
    const [cx, cz] = onAxis(K, 0, NAGARE.z);
    this.centre.set(cx, NAGARE.water, cz);
    this.n = s.quality.mobile ? 128 : 224;
    this.m = s.quality.mobile ? 320 : 640;
    const half = { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter };
    this.flow = new Pair(this.n, true);
    this.press = new Pair(this.n, true);
    this.div = new WebGLRenderTarget(this.n, this.n, half);
    this.spark = new Pair(this.m, true);
    this.wave = new Pair(this.n * 2, true);
    this.bed = new WebGLRenderTarget(this.n, this.n, half);
    for (let i = 0; i < KNOTS; i++) this.knots.push({ p: new Vector4(), v: new Vector4() });

    const cell = { value: new Vector2(1 / this.n, 1 / this.n) };
    const bed = { value: this.bed.texture };
    const knots = { uP: { value: this.knots.map((k) => k.p) }, uV: { value: this.knots.map((k) => k.v) } };
    const P = this.passes;
    // Stones on their own axis; the simulated square is turned with the axis.
    const stones = POOL_STONES.map(([x, z, r]) => `d = min(d, length(p - vec2(${x.toFixed(3)}, ${z.toFixed(3)})) - ${(r + 0.02).toFixed(3)});`).join('\n');
    P.bed = new Pass(`${SAFE}${head}
      void main() {
        vec2 p = (vUv - 0.5) * ${SPAN.toFixed(3)};
        float d = ${NAGARE.r.toFixed(2)} - length(p);
        ${stones}
        o = vec4(smoothstep(-0.02, 0.10, d), d, 0.0, 1.0);
      }`, { uCell: cell });
    P.advect = new Pass(`${SAFE}${head}${wet}
      uniform sampler2D uFlowMap; uniform float uDt;
      void main() {
        vec2 v = texture(uFlowMap, vUv).xy;
        vec2 q = vUv - v * uDt / ${SPAN.toFixed(3)};
        o = vec4(texture(uFlowMap, q).xy * (1.0 - 0.16 * uDt) * texture(uBed, vUv).r, 0.0, 1.0);
      }`, { uCell: cell, uFlowMap: { value: null }, uDt: { value: 0 }, uBed: bed });
    P.force = new Pass(`${SAFE}${head}${wet}
      uniform sampler2D uFlowMap; uniform vec4 uP[${KNOTS}]; uniform vec4 uV[${KNOTS}]; uniform float uDt; uniform float uGust; uniform float uTime;
      void main() {
        vec2 v = texture(uFlowMap, vUv).xy;
        vec2 p = (vUv - 0.5) * ${SPAN.toFixed(3)};
        for (int i = 0; i < ${KNOTS}; i++) {
          vec2 d = p - uP[i].xy;
          float w = exp(-dot(d, d) / max(uP[i].z * uP[i].z, 1e-6));
          /* Pushed forward in the middle, turned aside at the flanks. */
          v += (uV[i].xy - v * step(0.001, uP[i].w)) * w * uP[i].w;
          v += vec2(-d.y, d.x) * uV[i].z * w;
        }
        /* The returned current: one slow gyre that pours over the rim. */
        float r = length(p) / ${NAGARE.r.toFixed(2)};
        v += (vec2(p.y, -p.x) * 0.030 + unit(p + 1e-4) * 0.10 * r) * uGust * uDt * (1.0 + 0.6 * sin(uTime * 0.31 + p.x * 0.4));
        /* Vorticity confinement keeps the curls alive. */
        vec4 n; n.x = texture(uFlowMap, vUv + vec2(uCell.x, 0.0)).y; n.y = texture(uFlowMap, vUv - vec2(uCell.x, 0.0)).y;
        n.z = texture(uFlowMap, vUv + vec2(0.0, uCell.y)).x; n.w = texture(uFlowMap, vUv - vec2(0.0, uCell.y)).x;
        float curl = (n.x - n.y - n.z + n.w) * 0.5;
        vec2 e = 2.0 * uCell;
        float cr = abs(texture(uFlowMap, vUv + vec2(e.x, 0.0)).y - texture(uFlowMap, vUv + vec2(0.0, e.y)).x);
        float cl = abs(texture(uFlowMap, vUv - vec2(e.x, 0.0)).y - texture(uFlowMap, vUv - vec2(0.0, e.y)).x);
        vec2 g = vec2(cr - cl, abs(texture(uFlowMap, vUv + e).y) - abs(texture(uFlowMap, vUv - e).y));
        g /= length(g) + 1e-4;
        v += vec2(g.y, -g.x) * curl * 1.1 * uDt;
        float l = length(v);
        v *= min(1.0, 5.0 / max(l, 1e-4));
        o = vec4(v * texture(uBed, vUv).r, curl, 1.0);
      }`, { uCell: cell, uFlowMap: { value: null }, uDt: { value: 0 }, uBed: bed, uGust: { value: 0 }, uTime: shared.uTime, ...knots });
    P.div = new Pass(`${SAFE}${head}
      uniform sampler2D uFlowMap;
      void main() {
        float r = texture(uFlowMap, vUv + vec2(uCell.x, 0.0)).x, l = texture(uFlowMap, vUv - vec2(uCell.x, 0.0)).x;
        float t = texture(uFlowMap, vUv + vec2(0.0, uCell.y)).y, b = texture(uFlowMap, vUv - vec2(0.0, uCell.y)).y;
        o = vec4((r - l + t - b) * 0.5, 0.0, 0.0, 1.0);
      }`, { uCell: cell, uFlowMap: { value: null } });
    P.press = new Pass(`${SAFE}${head}${wet}
      uniform sampler2D uPress; uniform sampler2D uDiv;
      void main() {
        float c = texture(uPress, vUv).x, s = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 d = i == 0 ? vec2(uCell.x, 0.0) : i == 1 ? vec2(-uCell.x, 0.0) : i == 2 ? vec2(0.0, uCell.y) : vec2(0.0, -uCell.y);
          s += mix(c, texture(uPress, vUv + d).x, texture(uBed, vUv + d).r);
        }
        o = vec4((s - texture(uDiv, vUv).x) * 0.25, 0.0, 0.0, 1.0);
      }`, { uCell: cell, uPress: { value: null }, uDiv: { value: this.div.texture }, uBed: bed });
    P.grad = new Pass(`${SAFE}${head}${wet}
      uniform sampler2D uPress; uniform sampler2D uFlowMap;
      void main() {
        float r = texture(uPress, vUv + vec2(uCell.x, 0.0)).x, l = texture(uPress, vUv - vec2(uCell.x, 0.0)).x;
        float t = texture(uPress, vUv + vec2(0.0, uCell.y)).x, b = texture(uPress, vUv - vec2(0.0, uCell.y)).x;
        vec4 f = texture(uFlowMap, vUv);
        o = vec4((f.xy - vec2(r - l, t - b) * 0.5) * texture(uBed, vUv).r, f.z, 1.0);
      }`, { uCell: cell, uPress: { value: null }, uFlowMap: { value: null }, uBed: bed });
    P.spark = new Pass(`${SAFE}${head}${wet}
      uniform sampler2D uFlowMap; uniform sampler2D uSpark; uniform vec4 uP[${KNOTS}]; uniform vec4 uV[${KNOTS}]; uniform float uDt; uniform float uWake;
      void main() {
        vec4 f = texture(uFlowMap, vUv);
        vec2 q = vUv - f.xy * uDt / ${SPAN.toFixed(3)};
        vec4 s = texture(uSpark, q);
        /* x: glow that fades, y: slow afterglow */
        float shear = length(f.xy) * 0.16 + abs(f.z) * 1.1;
        float born = smoothstep(0.16, 1.5, shear) * uDt * 2.6;
        vec2 p = (vUv - 0.5) * ${SPAN.toFixed(3)};
        for (int i = 0; i < ${KNOTS}; i++) {
          vec2 d = p - uP[i].xy;
          float r = uP[i].z * 0.62;
          born += exp(-dot(d, d) / max(r * r, 1e-6)) * uV[i].w;
        }
        s.x = min(2.4, s.x + born) * exp(-uDt * 0.62);
        s.y = mix(s.y, s.x, 1.0 - exp(-uDt * 0.5)) * exp(-uDt * 0.10);
        o = vec4(s.xy * texture(uBed, vUv).r + uWake * uDt, 0.0, 1.0);
      }`, { uCell: cell, uFlowMap: { value: null }, uSpark: { value: null }, uDt: { value: 0 }, uWake: { value: 0 }, uBed: bed, ...knots });
    P.wave = new Pass(`${SAFE}${head}${wet}
      uniform sampler2D uWave; uniform vec4 uP[${KNOTS}]; uniform vec4 uDrop[4]; uniform float uGust; uniform float uTime;
      float bedAt(vec2 d) { return texture(uBed, vUv + d).r; }
      void main() {
        vec2 h = texture(uWave, vUv).xy;
        float s = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 d = i == 0 ? vec2(uCell.x, 0.0) : i == 1 ? vec2(-uCell.x, 0.0) : i == 2 ? vec2(0.0, uCell.y) : vec2(0.0, -uCell.y);
          s += mix(h.x, texture(uWave, vUv + d).x, bedAt(d));
        }
        float next = 2.0 * h.x - h.y + 0.235 * (s - 4.0 * h.x);
        next = mix(next, h.x, 0.0) * 0.9935;
        vec2 p = (vUv - 0.5) * ${SPAN.toFixed(3)};
        for (int i = 0; i < 4; i++) {
          vec2 d = p - uDrop[i].xy;
          next -= exp(-dot(d, d) / max(uDrop[i].z * uDrop[i].z, 1e-6)) * uDrop[i].w;
        }
        o = vec4(clamp(next, -1.0, 1.0), h.x, 0.0, 1.0);
      }`, { uCell: { value: new Vector2(1 / (this.n * 2), 1 / (this.n * 2)) }, uWave: { value: null }, uBed: bed, uDrop: { value: this.drops }, uGust: { value: 0 }, uTime: shared.uTime, ...knots });

    const frame = { value: new Vector4(cx, cz, Math.cos(axisAngle(K)), Math.sin(axisAngle(K))) };
    const seen = {
      uMirror: { value: gpu.mirror ? s.engine.mirror.texture : null }, uMirrorMatrix: { value: s.engine.mirrorMatrix }, uSpark: { value: this.spark.a.texture },
      uWave: { value: this.wave.a.texture }, uFlowMap: { value: this.flow.a.texture }, uFrame: frame, uCellW: { value: 1 / (this.n * 2) },
    };
    this.surface = new Mesh(new CircleGeometry(NAGARE.r + 0.02, 96), new ShaderMaterial({
      glslVersion: GLSL3, uniforms: uniforms(seen),
      vertexShader: /* glsl */ `${SAFE}
        out vec3 vWorld;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform sampler2D uMirror; uniform mat4 uMirrorMatrix; uniform sampler2D uSpark; uniform sampler2D uWave; uniform sampler2D uFlowMap;
        uniform vec4 uFrame; uniform float uCellW;
        in vec3 vWorld; out vec4 outColor;
        void main() {
          vec2 d = vWorld.xz - uFrame.xy;
          vec2 l = vec2(d.x * uFrame.z - d.y * uFrame.w, d.x * uFrame.w + d.y * uFrame.z);
          vec2 uvp = l / ${SPAN.toFixed(3)} + 0.5;
          vec3 v = cameraPosition - vWorld;
          float dist = max(length(v), 1e-4); v /= dist;
          float e = uCellW * 1.5;
          float hx = texture(uWave, uvp + vec2(e, 0.0)).x - texture(uWave, uvp - vec2(e, 0.0)).x;
          float hz = texture(uWave, uvp + vec2(0.0, e)).x - texture(uWave, uvp - vec2(0.0, e)).x;
          vec4 f = texture(uFlowMap, uvp);
          vec2 slope = vec2(hx, hz) * 1.9;
          /* Fine ripples ride on whatever moves. */
          float lively = sat(length(f.xy) * 0.5) + uFlow * 0.25;
          vec2 r1 = texture(uNoise, l * 0.21 - f.xy * 0.05 + uFlowTime * 0.02).rg - 0.5;
          vec2 r2 = texture(uNoise, l * 0.63 + f.yx * 0.04 - uFlowTime * 0.03).rg - 0.5;
          slope += (r1 * 0.34 + r2 * 0.28) * lively * 0.55;
          slope = vec2(slope.x * uFrame.z + slope.y * uFrame.w, -slope.x * uFrame.w + slope.y * uFrame.z);
          vec3 n = unit(vec3(-slope.x, 1.0, -slope.y));

          vec4 m = uMirrorMatrix * vec4(vWorld, 1.0);
          vec2 bend = n.xz * vec2(1.0, 1.7) * (0.10 + 0.8 / (1.0 + dist * 0.12));
          vec3 back = reflect(-v, n);
          vec3 refl = ${mirrored('texture(uMirror, clamp(m.xy / max(m.w, 1e-4) + bend, 0.001, 0.999)).rgb', 'back')};
          float cosv = sat(dot(v, n));
          float F = mix(0.05, 1.0, pow(1.0 - cosv, 3.6));

          /* The bed, seen through a palm of water. */
          vec3 down = refract(-v, n, 1.0 / 1.33);
          vec2 q = vWorld.xz + down.xz / max(-down.y, 0.2) * ${(NAGARE.water - NAGARE.bed).toFixed(2)};
          vec4 b1 = texture(uNoise, q * 0.11), b2 = texture(uNoise, q * 0.62);
          vec3 bed = vec3(0.105, 0.110, 0.108) * (0.55 + 0.9 * b1.b * b2.b * 1.6);
          vec3 sky = atmosphere(vec3(0.0, 1.0, 0.0)) * 1.6 + atmosphere(vec3(0.0, 0.05, -1.0)) * 0.22;
          vec3 E = sky + lampLight(vec3(q.x, ${NAGARE.bed.toFixed(2)}, q.y), vec3(0.0, 1.0, 0.0)) * 0.8;
          E += vec3(2.2, 1.2, 0.7) * sat(uSunDir.y + 0.02) * smoothstep(0.35, 1.0, uDawn);
          float caustic = 1.0 + (hx + hz) * 6.0;
          vec3 c = bed * E * vec3(0.72, 0.90, 0.95) * clamp(caustic, 0.4, 2.2);

          /* Sea sparkle: countless points that shine only where they are disturbed. */
          vec2 s = texture(uSpark, uvp).xy;
          vec2 drift = l - f.xy * 0.02;
          float grains = texture(uNoise, drift * 0.93).b * texture(uNoise, drift * 2.9 + 0.31).b;
          float points = pow(hash12(floor(drift * 46.0)), 14.0) * 2.6;
          float glowing = s.x * s.x * (0.20 + 1.9 * grains) + s.x * points * 0.8 + s.y * 0.10 * grains;
          vec3 hue = mix(vec3(0.10, 0.52, 0.95), vec3(0.36, 0.98, 0.94), sat(s.x * 0.8));
          /* Crowded points saturate like an eye does, so that the swirls inside stay legible. */
          float shine = 0.30 * glowing + 0.62 * (1.0 - exp(-1.5 * glowing)) * (0.35 + 1.3 * grains);
          vec3 light = hue * shine * (1.0 - 0.75 * uDawn);
          /* Its light also reaches the bed around it. */
          light += vec3(0.08, 0.42, 0.62) * textureLod(uSpark, uvp, 0.0).y * bed * 2.0;
          c = mix(c, refl, F) + light * (1.0 - F * 0.5);
          c = applyFog(c, vWorld, cameraPosition);
          outColor = vec4(develop(c, vWorld), 1.0);
        }`,
    }));
    this.surface.rotation.x = -Math.PI / 2;
    this.surface.position.copy(this.centre);
    this.group.add(this.surface);
    s.engine.notMirrored.push(this.surface);

    // Pale petals of ash that show where the water goes.
    const count = s.quality.mobile ? 260 : 620;
    const rnd = mulberry(31);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * (NAGARE.r - 0.4);
      pos.set([Math.cos(a) * r, Math.sin(a) * r, rnd()], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    this.floats = new Points(g, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: uniforms(seen), transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `${SAFE}
        uniform sampler2D uFlowMap; uniform sampler2D uSpark; uniform vec4 uFrame; uniform vec2 uResolution; uniform float uTime;
        out vec3 vWorld; out float vA;
        void main() {
          vec2 l = position.xy;
          /* Follow the current a few steps from home: cheap, and never lost. */
          vec2 p = l;
          for (int i = 0; i < 5; i++) p += textureLod(uFlowMap, p / ${SPAN.toFixed(3)} + 0.5, 0.0).xy * 0.16;
          float s = textureLod(uSpark, p / ${SPAN.toFixed(3)} + 0.5, 0.0).x;
          vWorld = vec3(uFrame.x + p.x * uFrame.z + p.y * uFrame.w, ${(NAGARE.water + 0.012).toFixed(3)}, uFrame.y - p.x * uFrame.w + p.y * uFrame.z);
          vA = 0.10 + 0.9 * s;
          vec4 q = viewMatrix * vec4(vWorld, 1.0);
          gl_Position = projectionMatrix * q;
          gl_PointSize = clamp((0.02 + 0.03 * position.z) * uResolution.y * projectionMatrix[1][1] / max(-q.z, 1e-4) * 0.5, 1.0, 8.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld; in float vA; out vec4 outColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          outColor = vec4(develop(vec3(0.45, 0.85, 0.95) * vA * (1.0 - smoothstep(0.3, 1.0, d)) * 0.6, vWorld), 1.0);
        }`,
    }));
    this.floats.frustumCulled = false;
    this.floats.renderOrder = 23;
    this.group.add(this.floats);
    s.engine.notMirrored.push(this.floats);
    s.onStep.push((x, z, inWater) => inWater && this.step(x, z));
    // Jumping in wakes far more of them than walking does.
    s.onLand.push((impact, inWater) => {
      const [x, z] = this.local(s.player.x, s.player.z);
      if (!inWater || Math.hypot(x, z) > NAGARE.r) return;
      this.drop(x, z, 0.75, Math.min(0.42, impact * 0.075));
      this.drop(x, z, 0.34, 0.2);
      s.spray.burst({ x: s.player.x, y: NAGARE.water, z: s.player.z }, { count: 130, out: 1.2, up: 1.6 + impact * 0.45, wide: 0.35, size: 0.018, life: 1.1 });
      this.energy += 1.1;
    });
  }

  /** World xz to the frame of the pool. */
  private local(x: number, z: number): [number, number] {
    const a = axisAngle(K);
    const dx = x - this.centre.x;
    const dz = z - this.centre.z;
    return [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
  }
  private turnBack(vx: number, vz: number): [number, number] {
    const a = axisAngle(K);
    return [vx * Math.cos(a) - vz * Math.sin(a), vx * Math.sin(a) + vz * Math.cos(a)];
  }
  private push(x: number, z: number, vx: number, vz: number, size: number, grip: number, twist: number, glow: number) {
    if (this.used >= KNOTS) return;
    const k = this.knots[this.used++];
    k.p.set(x, z, size, grip);
    k.v.set(vx, vz, twist, glow);
  }
  private drop(x: number, z: number, size: number, depth: number) {
    let weakest = this.drops[0];
    for (const d of this.drops) if (d.w < weakest.w) weakest = d;
    weakest.set(x, z, size, depth);
  }

  private step(x: number, z: number) {
    const [lx, lz] = this.local(x, z);
    if (Math.hypot(lx, lz) > NAGARE.r) return;
    this.drop(lx, lz, 0.34, 0.16);
    this.energy += 0.35;
  }

  private water(x: number, y: number) {
    const p = this.s.onPlane(x, y, NAGARE.water);
    if (!p) return null;
    const [lx, lz] = this.local(p.x, p.z);
    return Math.hypot(lx, lz) < NAGARE.r - 0.1 ? p : null;
  }
  claims(x: number, y: number) {
    // Stroke the water near the figure; farther away the drag looks around.
    const p = this.water(x, y);
    return !!p && Math.hypot(p.x - this.s.player.x, p.z - this.s.player.z) < 9;
  }
  tap(x: number, y: number) {
    const p = this.water(x, y);
    if (!p) return false;
    const [lx, lz] = this.local(p.x, p.z);
    this.drop(lx, lz, 0.3, 0.2);
    return false;
  }
  enter() {
    this.s.sound.preload('stream', 'overflow', 'drip1', 'drip2', 'drip3');
  }
  leave() {
    this.stream?.level(0, 1);
    this.hand = null;
  }

  /** Its pictures are given back to the graphics card, and made anew when somebody comes near. */
  giveBack() {
    for (const p of [this.flow, this.press, this.spark, this.wave]) [p.a, p.b].forEach((t) => t.dispose());
    this.div.dispose();
    this.bed.dispose();
    this.freed = true;
  }
  private freed = false;

  private simulate(dt: number) {
    const { gl } = this.s.engine;
    const P = this.passes;
    if (!this.warm) {
      P.bed.render(gl, this.bed);
      this.warm = true;
    }
    P.advect.material.uniforms.uFlowMap.value = this.flow.a.texture;
    P.advect.material.uniforms.uDt.value = dt;
    P.advect.render(gl, this.flow.b);
    this.flow.flip();
    P.force.material.uniforms.uFlowMap.value = this.flow.a.texture;
    P.force.material.uniforms.uDt.value = dt;
    P.force.material.uniforms.uGust.value = this.gust;
    P.force.render(gl, this.flow.b);
    this.flow.flip();
    P.div.material.uniforms.uFlowMap.value = this.flow.a.texture;
    P.div.render(gl, this.div);
    const rounds = this.s.quality.mobile ? 12 : 22;
    for (let i = 0; i < rounds; i++) {
      P.press.material.uniforms.uPress.value = this.press.a.texture;
      P.press.render(gl, this.press.b);
      this.press.flip();
    }
    P.grad.material.uniforms.uPress.value = this.press.a.texture;
    P.grad.material.uniforms.uFlowMap.value = this.flow.a.texture;
    P.grad.render(gl, this.flow.b);
    this.flow.flip();
    P.spark.material.uniforms.uFlowMap.value = this.flow.a.texture;
    P.spark.material.uniforms.uSpark.value = this.spark.a.texture;
    P.spark.material.uniforms.uDt.value = dt;
    P.spark.render(gl, this.spark.b);
    this.spark.flip();
    for (let i = 0; i < 2; i++) {
      P.wave.material.uniforms.uWave.value = this.wave.a.texture;
      P.wave.render(gl, this.wave.b);
      this.wave.flip();
      for (const d of this.drops) d.w = 0;
    }
    for (const m of [this.surface, this.floats]) {
      const u = m.material.uniforms;
      u.uSpark.value = this.spark.a.texture;
      u.uWave.value = this.wave.a.texture;
      u.uFlowMap.value = this.flow.a.texture;
    }
  }

  update(dt: number, here: boolean) {
    const { s } = this;
    const { player, input } = s;
    const [lx, lz] = this.local(player.x, player.z);
    const away = Math.hypot(lx, lz);
    this.floats.visible = away < 42;
    if (away > 60 && this.warm) return;
    if (this.freed) this.warm = this.freed = false;

    this.used = 0;
    for (const k of this.knots) {
      k.p.set(99, 99, 1, 0);
      k.v.set(0, 0, 0, 0);
    }
    if (player.wet && away < NAGARE.r) {
      // Two feet and the trailing hem.
      const [vx, vz] = this.turnBack(player.vx, player.vz);
      const speed = Math.hypot(vx, vz);
      if (speed > 0.05) {
        const [ux, uz] = [vx / speed, vz / speed];
        const swing = Math.sin(player.stride * Math.PI);
        this.push(lx + uz * 0.16 * swing + ux * 0.1, lz - ux * 0.16 * swing + uz * 0.1, vx * 1.25, vz * 1.25, 0.42, 0.55, swing * 1.6, dt * 1.7 * Math.min(1, speed / 2));
        this.push(lx - ux * 0.35, lz - uz * 0.35, vx * 0.6, vz * 0.6, 0.55, 0.22, 0, dt * 0.35);
        this.energy += dt * speed * 0.5;
      }
      this.lastFoot.set(lx, 0, lz);
    }
    this.hand = null;
    if (here && s.walking && !s.director.playing) {
      const hover = input.held ? this.water(input.held.x, input.held.y) : null;
      let p = hover;
      if (!p && input.action) {
        const a = s.time * 2.4;
        p = new Vector3(player.x + Math.cos(a) * 1.5, NAGARE.water, player.z + Math.sin(a) * 1.5);
      }
      if (p) {
        this.hand = p;
        const [hx, hz] = this.local(p.x, p.z);
        if (this.lastHand.y > 0) {
          const vx = clamp((hx - this.lastHand.x) / Math.max(dt, 1e-3), -7, 7);
          const vz = clamp((hz - this.lastHand.z) / Math.max(dt, 1e-3), -7, 7);
          const speed = Math.hypot(vx, vz);
          // Several touches between two frames keep a fast stroke unbroken.
          const parts = Math.min(4, 1 + Math.floor((speed * dt) / 0.3));
          for (let i = 0; i < parts; i++) {
            const t = (i + 1) / parts;
            this.push(this.lastHand.x + (hx - this.lastHand.x) * t, this.lastHand.z + (hz - this.lastHand.z) * t, vx, vz, 0.46, Math.min(0.8, speed * 0.4), 0, dt * Math.min(3, speed) * 0.9 / parts);
          }
          if (speed > 0.4) this.drop(hx, hz, 0.22, Math.min(0.045, speed * 0.012));
          this.energy += dt * Math.min(5, speed) * 0.42;
        } else this.drop(hx, hz, 0.26, 0.1);
        this.lastHand.set(hx, 1, hz);
        s.lamp.target = new Vector3(p.x, NAGARE.water + 0.12, p.z);
        s.lamp.press = Math.min(1, s.lamp.press + dt * 8);
      } else this.lastHand.y = 0;
      if (!p && !input.touch && input.pointer.active && !input.held) {
        const h = this.water(input.pointer.x, input.pointer.y);
        if (h && Math.hypot(h.x - player.x, h.z - player.z) < 9) s.lamp.target = new Vector3(h.x, NAGARE.water + 0.3, h.z);
      }
    } else this.lastHand.y = 0;

    this.gust += ((this.awake || this.closing ? 1 : 0) - this.gust) * (1 - Math.exp(-dt * 0.5));
    this.passes.spark.material.uniforms.uWake.value *= Math.exp(-dt * 0.7);
    this.quietFor = this.used ? 0 : this.quietFor + dt;
    if (this.quietFor < 14 || this.gust > 0.05 || !this.warm) this.simulate(Math.min(dt, 1 / 40));

    if (here && !this.stream && s.sound.has('stream')) this.stream = s.sound.play('stream', { gain: 0, loop: true, echo: 0.4 });
    const stir = this.hand ? 0.8 : player.wet ? clamp(player.speed / 3) : 0;
    this.stream?.level(here ? 0.05 * this.gust + 0.2 * stir : 0, 0.5);

    if (here && !this.awake && !this.closing) {
      this.woken += (clamp(this.energy / 15) - this.woken) * (1 - Math.exp(-dt * 2));
      if (this.energy > 15) void this.finish();
    }
  }

  private async finish() {
    const { s } = this;
    this.closing = true;
    s.input.held = null;
    s.sound.play('overflow', { gain: 0.7, at: this.centre, reach: 20, echo: 0.8 });
    // The whole pool lights up at once and spills over its rim.
    this.passes.spark.material.uniforms.uWake.value = 1.5;
    const [lx, lz] = this.local(s.player.x, s.player.z);
    this.drop(lx, lz, 1.2, 0.5);
    await s.director.wait(3.4);
    await s.awaken(K);
    this.closing = false;
  }
}
