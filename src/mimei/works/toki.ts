import {
  AdditiveBlending, BufferAttribute, BufferGeometry, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, LineSegments, Matrix4, Mesh, Points,
  ShaderMaterial, SphereGeometry, type Vector3, Vector4,
} from 'three';
import { clamp, easeInOut } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { TOKI, axisAngle, onAxis, pendulumLength, ribApex, ribZ } from '../world/plan';
import { Work } from './work';

const K = 3;
const { count: COUNT, cycle: CYCLE, first: FIRST, swing: SWING, z0: Z0, step: STEP, end: END } = TOKI;
/** Seconds of pendulum time between the first rib and the balcony. */
const WALK = 60;
const FROM = Z0 - 2.4;
const TO = END - 3.4;
/** D hirajoshi climbing from the longest pendulum to the shortest. */
const SCALE = [0, 2, 3, 7, 8];
const noteOf = (i: number) => {
  const q = Math.floor((i * 24) / COUNT);
  return 50 + 12 * Math.floor(q / 5) + SCALE[q % 5];
};

const angle = /* glsl */ `
uniform float uT;
uniform vec4 uRow; /* first z, step, first count, cycle */
float swingOf(float i, float t) {
  return ${SWING.toFixed(3)} * cos(6.28318530718 * (uRow.z + i) * t / max(uRow.w, 1e-3));
}
float lengthOf(float i) {
  float p = uRow.w / max(uRow.z + i, 1.0) / 6.28318530718;
  return 9.81 * p * p;
}
vec3 bobAt(float i, float t) {
  float a = swingOf(i, t), l = lengthOf(i);
  return vec3(sin(a) * l, ${TOKI.rest.toFixed(2)} + l * (1.0 - cos(a)), uRow.x + i * uRow.y);
}`;

/**
 * 3. The length of one step.
 *
 * Thirty-seven pendulums, each making one more swing per cycle than the last.
 * There is no clock: their time is the visitor's place in the nave, so that
 * walking plays them and turning back plays them in reverse.
 */
export class Toki extends Work {
  readonly k = K;
  pace = 2.3;
  glow = 0.8;
  framing = { distance: 8.6, pitch: 0.07, rise: 2.5, fov: 50 };
  /** Pendulum time in seconds. */
  private t = 0;
  private shown = 0;
  private offset = 0;
  private free = false;
  private last = new Float32Array(COUNT);
  private frame = new Matrix4();
  private bobs: Vector4[];
  private lit = 0;
  private closing = false;
  private own = uniforms({
    uT: { value: 0 },
    uRow: { value: new Vector4(Z0, STEP, FIRST, CYCLE) },
    uPower: { value: 0 },
    uWay: { value: 1 },
    uGhost: { value: 0 },
  });

  constructor(s: Stage) {
    super(s);
    this.group.rotation.y = axisAngle(K);
    this.group.updateMatrixWorld(true);
    this.frame.copy(this.group.matrixWorld).invert();
    const u = s.stone.uniforms;
    u.uBobFrame.value = this.frame;
    (u.uBobRow.value as { set(a: number, b: number): void }).set(Z0, STEP);
    this.bobs = u.uBobs.value as Vector4[];

    const id = new Float32Array(COUNT).map((_, i) => i);
    // Bobs: small lamps of ground glass.
    const ball = new InstancedBufferGeometry();
    const sphere = new SphereGeometry(0.105, 24, 16);
    ball.index = sphere.index;
    ball.setAttribute('position', sphere.getAttribute('position'));
    ball.setAttribute('aId', new InstancedBufferAttribute(id, 1));
    ball.instanceCount = COUNT;
    const bob = new Mesh(ball, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own,
      vertexShader: /* glsl */ `${SAFE}
        ${angle}
        in float aId; out vec3 vWorld; out vec3 vN;
        void main() {
          vec3 p = bobAt(aId, uT) + position * mix(1.15, 0.72, aId / 36.0);
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz; vN = mat3(modelMatrix) * unit(position);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform float uPower; in vec3 vWorld; in vec3 vN; out vec4 outColor;
        void main() {
          float f = dot(unit(vN), unit(cameraPosition - vWorld));
          vec3 c = vec3(1.0, 0.86, 0.66) * (0.12 + 1.75 * uPower * pow(sat(f), 0.6)) + atmosphere(reflect(-unit(cameraPosition - vWorld), unit(vN))) * 0.5 * pow(1.0 - sat(f), 3.0);
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    bob.frustumCulled = false;

    const wires = new BufferGeometry();
    const w = new Float32Array(COUNT * 6);
    for (let i = 0; i < COUNT; i++) w.set([i, 0, 0, i, 1, 0], i * 6);
    wires.setAttribute('position', new BufferAttribute(w, 3));
    const wire = new LineSegments(wires, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `${SAFE}
        ${angle}
        out vec3 vWorld;
        void main() {
          vec3 b = bobAt(position.x, uT);
          vec3 top = vec3(0.0, ${TOKI.rest.toFixed(2)} + lengthOf(position.x) + 0.1, b.z);
          vec4 w = modelMatrix * vec4(mix(b, top, position.y), 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld; out vec4 outColor;
        void main() {
          float a = 0.55 * (1.0 - fogAmount(vWorld, cameraPosition));
          outColor = vec4(develop(vec3(0.05, 0.05, 0.06), vWorld), a);
        }`,
    }));
    wire.frustumCulled = false;

    // What the bobs have drawn in the air: arcs, computed, not remembered.
    const STEPS = 40;
    const strip = new BufferGeometry();
    const v: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      for (let q = 0; q <= STEPS; q++) {
        v.push(i, q / STEPS, -1, i, q / STEPS, 1);
        if (q < STEPS) {
          const o = (i * (STEPS + 1) + q) * 2;
          idx.push(o, o + 1, o + 3, o, o + 3, o + 2);
        }
      }
    }
    strip.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    strip.setIndex(idx);
    const trail = new Mesh(strip, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own, transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
      vertexShader: /* glsl */ `${SAFE}
        ${angle}
        uniform float uWay; uniform float uPower; uniform float uGhost;
        out vec3 vWorld; out float vA; out float vSide;
        void main() {
          float i = position.x, q = position.y;
          float back = uT - uWay * q * mix(0.95, 0.62, i / 36.0);
          float s = swingOf(i, back), l = lengthOf(i);
          vec2 radial = vec2(sin(s), -cos(s));
          float wide = mix(0.060, 0.010, q) * mix(1.1, 0.75, i / 36.0);
          vec3 p = vec3(0.0, ${TOKI.rest.toFixed(2)} + l, uRow.x + i * uRow.y);
          p.xy += radial * (l + position.z * wide);
          p.z += q * 0.012;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz; vSide = position.z;
          vA = pow(max(1.0 - q, 0.0), 1.7) * uPower * uGhost;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld; in float vA; in float vSide; out vec4 outColor;
        void main() {
          vec3 c = vec3(1.0, 0.80, 0.55) * vA * 1.25 * (1.0 - vSide * vSide);
          outColor = vec4(develop(c, vWorld) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    trail.frustumCulled = false;
    trail.renderOrder = 21;

    const halo = new BufferGeometry();
    halo.setAttribute('position', new BufferAttribute(new Float32Array(COUNT * 3).map((_, i) => (i % 3 === 0 ? i / 3 : 0)), 3));
    const halos = new Points(halo, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `${SAFE}
        ${angle}
        uniform vec2 uResolution; uniform float uPower; out vec3 vWorld; out float vP;
        void main() {
          vec4 w = modelMatrix * vec4(bobAt(position.x, uT), 1.0);
          vWorld = w.xyz; vP = uPower;
          vec4 q = viewMatrix * w; q.z += 0.2;
          gl_Position = projectionMatrix * q;
          gl_PointSize = clamp(1.7 * uResolution.y * projectionMatrix[1][1] / max(gl_Position.w, 1e-4) * 0.5, 2.0, uResolution.y * 0.4);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld; in float vP; out vec4 outColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          vec3 c = vec3(1.0, 0.80, 0.55) * pow(max(0.0, 1.0 - d), 3.4) * 0.26 * vP;
          outColor = vec4(develop(c, vWorld) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    halos.frustumCulled = false;
    halos.renderOrder = 22;
    this.group.add(bob, wire, trail, halos);

    if (s.save.awake.includes(K)) {
      this.free = true;
      this.offset = s.save.walked;
    } else this.t = this.shown = clamp(s.save.walked, 0, WALK);
    this.last.fill(1);
  }

  enter() {
    this.s.sound.preloadInstrument('bell');
    this.s.sound.preload('release');
  }
  remember(save: { walked: number }) {
    save.walked = Math.round(this.shown * 100) / 100;
  }

  update(dt: number, here: boolean) {
    const { s } = this;
    const { place, player } = s;
    const d = Math.hypot(player.x - onAxis(K, 0, 76)[0], player.z - onAxis(K, 0, 76)[1]);
    const near = d < 62 || s.director.playing;
    // The row can be seen from far away, but it is only bright up close.
    this.lit += ((here ? 1 : this.awake ? 0.75 : 0.32) - this.lit) * (1 - Math.exp(-dt * 0.9));
    this.own.uPower.value = this.lit * (1 - 0.72 * shared.uDawn.value);
    s.stone.uniforms.uBobPower.value = this.own.uPower.value * 1.7;

    const before = this.shown;
    if (this.free) {
      this.offset += dt * (this.closing ? 0.6 : 1);
      this.shown = this.offset;
    } else {
      if (place.k === K && place.lz > FROM - 1) this.t = clamp((place.lz - FROM) / (TO - FROM)) * WALK;
      this.shown += (this.t - this.shown) * (1 - Math.exp(-dt * 9));
    }
    const moved = this.shown - before;
    const rate = moved / Math.max(dt, 1e-3);
    this.own.uT.value = this.shown;
    if (Math.abs(rate) > 0.05) this.own.uWay.value += (Math.sign(rate) - this.own.uWay.value) * (1 - Math.exp(-dt * 10));
    this.own.uGhost.value = 1;
    this.group.visible = d < 190;

    for (let i = 0; i < COUNT; i++) {
      const n = FIRST + i;
      const a = SWING * Math.cos((Math.PI * 2 * n * this.shown) / CYCLE);
      const l = pendulumLength(i);
      this.bobs[i].set(Math.sin(a) * l, TOKI.rest + l * (1 - Math.cos(a)), ribZ(i), 1);
      if (near && this.last[i] * a < 0 && Math.abs(moved) > 1e-6) this.ring(i, a > 0, rate);
      this.last[i] = a || this.last[i];
    }

    if (here && !this.awake && !this.closing) {
      s.lamp.target = null;
      if (place.lz > TO - 0.4) void this.finish();
    }
  }

  /** Each bob sounds as it passes the middle; walking backwards plays it backwards. */
  private ring(i: number, rightward: boolean, rate: number) {
    const { s } = this;
    const [x, z] = onAxis(K, 0, ribZ(i));
    const far = Math.hypot(x - s.player.x, z - s.player.z);
    if (!rightward || far > 17 || !s.walking || s.director.playing && !this.closing) return;
    const gain = 0.18 * Math.exp(-far * 0.12) * clamp(Math.abs(rate) * 1.4, 0.25, 1);
    s.sound.note('bell', noteOf(i), { gain, at: { x, y: ribApex(i) * 0.6, z }, reach: 12, reverse: rate < 0, echo: 0.9 });
  }

  /** The nave is narrow: the camera stays between its ribs. */
  confine(eye: Vector3) {
    const a = axisAngle(K);
    const [c, q] = [Math.cos(a), Math.sin(a)];
    const x = eye.x * c - eye.z * q;
    const z = eye.x * q + eye.z * c;
    const open = Math.max(0, TOKI.z0 - 4 - z, z - ribZ(COUNT - 1) - 1.5);
    const lx = clamp(x, -1.2 - open * 1.4, 1.2 + open * 1.4);
    eye.set(lx * c + z * q, open > 3 ? eye.y : Math.min(eye.y, 4.3), -lx * q + z * c);
  }

  /** At the far end the pendulums are let go: time no longer needs feet. */
  private async finish() {
    const { s } = this;
    this.closing = true;
    this.free = true;
    this.offset = this.shown;
    s.sound.play('release', { gain: 0.6, echo: 1 });
    // Walk the camera round the visitor until the whole wave is in sight.
    await s.director.scene(async () => {
      const from = s.rig.yaw;
      const to = axisAngle(K) + 0.3;
      const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
      await s.director.to(4.2, (t) => (s.rig.yaw = from + turn * easeInOut(t)));
      await s.director.wait(2.4);
    });
    await s.awaken(K);
    this.closing = false;
  }
}
