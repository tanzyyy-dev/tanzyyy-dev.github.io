import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CylinderGeometry, DataTexture, DoubleSide, DynamicDrawUsage, GLSL3, LinearFilter,
  Mesh, PlaneGeometry, Points, Quaternion, RedFormat, ShaderMaterial, UnsignedByteType, Vector3,
} from 'three';
import { clamp, ease, mix } from '../core/director';
import type { View } from '../core/rig';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Drone, Playing } from '../core/sound';
import type { Save } from '../core/state';
import type { Stage } from '../stage';
import { HIBIKI, axisAngle, onAxis } from '../world/plan';
import { mulberry } from '../world/kit';
import { Work } from './work';

const K = 1;
const N = 11; // modes per side
const G = 84; // field resolution
const L = HIBIKI.plate;
/** Resonances as n^2 + m^2, from the middle of the plate outwards, and their notes. */
const RESONANCE = [5, 10, 17, 25, 34, 50, 65];
const NOTES = [50, 57, 62, 65, 69, 76, 81];
const WANTED = 4;
/**
 * The figures to look for, from easy to fine: which resonance, and whether the
 * plate is touched towards the middle of a side (0) or towards a corner (1).
 */
const FIGURES: [band: number, corner: number][] = [[1, 1], [3, 0], [4, 1], [5, 0], [2, 1], [6, 0], [0, 0]];
const cornerOf = (band: number) => FIGURES.find(([b]) => b === band)![1];
/** Distance from the middle at which a resonance answers best. */
const radiusOf = (band: number) => ((band + 0.5) / 7) * 2.3;
/** The plate has eight good directions; a finger this close to one of them is led onto it (wider for the wanted figure). */
const LEAD = 0.14;
const LEAD_WANTED = 0.27;
const EIGHTH = Math.PI / 4;
const PANEL = 1.62;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * 1. The sand is listening.
 *
 * The plate is solved as a sum of its own modes, driven at the point that is
 * touched: u(x) = sum f(x0) f(x) / (w_mode - w + i g). The place of the touch
 * decides which modes answer, its distance from the centre decides the pitch,
 * and the grains only ever wander away from whatever moves. Beyond the plate
 * floats the figure to look for; it brightens as the sand comes closer to it.
 */
export class Hibiki extends Work {
  readonly k = K;
  firm = true;
  pace = 2.6;
  glow = 1.0;
  framing = { distance: 5.2, pitch: 0.2, rise: 1.7, fov: 46 };
  private centre = new Vector3();
  private turn = axisAngle(K) + Math.PI / 4;
  private count: number;
  private grains: Float32Array;
  private attr: BufferAttribute;
  private field = new Float32Array(G * G);
  private re = new Float32Array(N * N);
  private im = new Float32Array(N * N);
  private cos = new Float32Array(N * G);
  private drive = 0;
  private omega = RESONANCE[0];
  private band = 0;
  private held = 0;
  /** Seconds for which the sand has kept the wanted shape. */
  private fits = 0;
  private view: View = { eye: new Vector3(), at: new Vector3(), fov: 42 };
  private bearing = NaN;
  private touching = false;
  private keyBand = -1;
  private keyDown = false;
  found = new Set<number>();
  private prints: { mesh: Mesh<PlaneGeometry, ShaderMaterial>; lit: number; home: Vector3; rest: Quaternion; flight: number }[] = [];
  /** The figure that is wanted now, upright beyond the plate, and where to find it. */
  private goal = -1;
  private panel: Mesh<PlaneGeometry, ShaderMaterial>;
  private guide: Mesh<PlaneGeometry, ShaderMaterial>;
  /** Direction for which the figure was drawn, and by how many quarters it has turned after the finger. */
  private facing = 0;
  private quarter = 0;
  private turned = 0;
  private near = 0;
  private searching = 0;
  private voice: Drone | null = null;
  private hum: Drone | null = null;
  private sand: Playing | null = null;
  private leap = 0;
  private closing = false;
  private rnd = mulberry(99);
  private shaft: Mesh<CylinderGeometry, ShaderMaterial>;
  private own = uniforms({ uTurn: { value: 0 }, uCentre: { value: new Vector3() }, uLit: { value: 1 } });

  constructor(s: Stage) {
    super(s);
    const [cx, cz] = onAxis(K, 0, HIBIKI.z);
    this.centre.set(cx, HIBIKI.top, cz);
    this.count = s.quality.mobile ? 13000 : 30000;
    this.grains = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      this.grains[i * 3] = this.rnd();
      this.grains[i * 3 + 1] = 0;
      this.grains[i * 3 + 2] = this.rnd();
    }
    for (let n = 0; n < N; n++) for (let g = 0; g < G; g++) this.cos[n * G + g] = Math.cos((n * Math.PI * g) / (G - 1));

    const geometry = new BufferGeometry();
    this.attr = new BufferAttribute(this.grains, 3);
    this.attr.setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', this.attr);
    this.own.uTurn.value = this.turn;
    this.own.uCentre.value.copy(this.centre);
    const points = new Points(geometry, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own,
      vertexShader: /* glsl */ `${SAFE}
        uniform float uTurn; uniform vec3 uCentre; uniform vec2 uResolution; uniform vec3 uLamp; uniform float uLampPower;
        out vec3 vWorld; out float vLight; out float vTone;
        float h(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
        void main() {
          vec2 q = (position.xz - 0.5) * ${(L - 0.06).toFixed(3)};
          float c = cos(uTurn), s = sin(uTurn);
          float id = float(gl_VertexID);
          vWorld = uCentre + vec3(c * q.x + s * q.y, 0.004 + position.y + h(id) * 0.008, -s * q.x + c * q.y);
          float r = length(q);
          vLight = 0.05 + 1.0 * (1.0 - smoothstep(1.75, 2.35, r)) + 0.10 * (1.0 - smoothstep(2.0, 3.0, r));
          /* Every grain turns another face to the light. */
          vTone = 0.42 + 0.75 * h(id * 1.7 + 3.0) * h(id * 0.31 + 9.0) + 0.25 * step(0.965, h(id * 2.3 + floor(position.x * 400.0)));
          vec4 p = viewMatrix * vec4(vWorld, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp((0.013 + 0.007 * h(id * 3.1)) * uResolution.y * projectionMatrix[1][1] / max(-p.z, 1e-4) * 0.5, 1.0, 9.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform float uShaft; uniform float uLit;
        in vec3 vWorld; in float vLight; in float vTone; out vec4 outColor;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          if (dot(p, p) > 0.25) discard;
          vec3 E = vec3(0.92, 0.96, 1.0) * uShaft * vLight * 2.9;
          E += lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * 0.9;
          vec3 c = vec3(0.86, 0.80, 0.70) * vTone * E * (1.0 - 0.45 * smoothstep(0.0, 0.5, length(p)));
          outColor = vec4(develop(c, vWorld), 1.0);
        }`,
    }));
    points.frustumCulled = false;
    this.group.add(points);

    // The figures that were found stand around the plate as pale prints.
    for (let i = 0; i < 7; i++) {
      const mesh = printed(0.78);
      const a = axisAngle(K) + ((i + 0.5) * Math.PI * 2) / 7 + Math.PI;
      mesh.position.set(cx + Math.sin(a) * 4.7, HIBIKI.y + 1.5, cz + Math.cos(a) * 4.7);
      mesh.rotation.y = a;
      mesh.visible = false;
      this.group.add(mesh);
      this.prints.push({ mesh, lit: 0, home: mesh.position.clone(), rest: mesh.quaternion.clone(), flight: 1 });
    }
    this.panel = printed(PANEL);
    this.panel.renderOrder = 22;
    // For whoever does not find the place: first the right distance, then the right directions.
    this.guide = new Mesh(new PlaneGeometry(L, L).rotateX(-Math.PI / 2), new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({ uAt: { value: 1 }, uCorner: { value: 0 }, uShow: { value: 0 }, uSpots: { value: 0 } }),
      vertexShader: /* glsl */ `${SAFE}
        out vec2 vP; out vec3 vWorld;
        void main() { vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform float uAt, uCorner, uShow, uSpots;
        in vec2 vP; in vec3 vWorld; out vec4 outColor;
        void main() {
          float r = length(vP);
          float line = (1.0 - smoothstep(0.008, 0.034, abs(r - uAt))) * 0.55 + exp(-abs(r - uAt) * 9.0) * 0.10;
          line *= 0.7 + 0.3 * sin(uTime * 2.1);
          float a = angle(vP.y, vP.x) - uCorner * PI * 0.25;
          a = (fract(a / (PI * 0.5) + 0.5) - 0.5) * PI * 0.5;
          float d = length(vec2(a * uAt, r - uAt));
          float spot = ((1.0 - smoothstep(0.03, 0.10, d)) * 1.6 + exp(-d * 7.0) * 0.5) * uSpots * (0.65 + 0.35 * sin(uTime * 3.4));
          outColor = vec4(develop(vec3(1.0, 0.88, 0.70) * (line + spot) * uShow, vWorld), 1.0);
        }`,
    }));
    this.guide.position.set(cx, HIBIKI.top + 0.03, cz);
    this.guide.rotation.y = this.turn;
    this.guide.renderOrder = 21;
    this.group.add(this.panel, this.guide);

    this.shaft = new Mesh(new CylinderGeometry(HIBIKI.oculus * 0.99, HIBIKI.oculus * 1.12, 11.4, 40, 1, true), new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: uniforms({ uIn: { value: 0 } }),
      vertexShader: /* glsl */ `${SAFE}
        out vec3 vWorld; out vec3 vN; out float vH;
        void main() { vH = uv.y; vN = unit(normal); vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform float uShaft; uniform float uIn;
        in vec3 vWorld; in vec3 vN; in float vH; out vec4 outColor;
        void main() {
          vec3 V = unit(cameraPosition - vWorld);
          /* Thickness of a cylinder of air along the view. */
          float through = abs(dot(unit(V.xz), vN.xz));
          float a = pow(through, 1.6) * mix(0.35, 1.0, vH) * smoothstep(0.0, 0.05, vH);
          float t = uFlowTime * 0.03;
          a *= 0.75 + 0.5 * texture(uNoise, vec2(angle(vN.x, vN.z) * 0.16, vH * 0.35 + t)).b;
          outColor = vec4(develop(vec3(0.82, 0.90, 1.0) * a * uShaft * 0.16 * uIn, vWorld), 1.0);
        }`,
    }));
    this.shaft.position.set(cx, HIBIKI.y + 6.6, cz);
    this.shaft.renderOrder = 20;
    this.group.add(this.shaft);

    for (let i = 0; i < 7; i++) if (s.save.posts & (1 << i)) this.recall(i);
    this.settleFor(this.found.size ? Math.max(...this.found) : -1);
  }

  /** Show a figure that was found on an earlier visit. */
  private recall(i: number) {
    this.found.add(i);
    this.engrave(this.prints[i].mesh, i);
    this.prints[i].mesh.visible = true;
    this.prints[i].lit = 1;
    this.solve(...this.spot(i), RESONANCE[i], 1);
  }
  /** Where the plate has to be touched for figure i, seen from direction `from` of the plate. */
  private spot(i: number, from = 0.4): [number, number] {
    const c = cornerOf(i) * EIGHTH;
    const a = c + Math.round((from - c) / (EIGHTH * 2)) * EIGHTH * 2;
    return [0.5 + (Math.sin(a) * radiusOf(i)) / L, 0.5 + (Math.cos(a) * radiusOf(i)) / L];
  }
  /** Draw figure i onto a print without disturbing the plate. */
  private engrave(mesh: Mesh<PlaneGeometry, ShaderMaterial>, i: number, from?: number) {
    const kept = [this.re, this.im, this.field].map((a) => a.slice());
    this.solve(...this.spot(i, from), RESONANCE[i], 1);
    const tex = mesh.material.uniforms.uMap.value as DataTexture;
    const data = tex.image.data as Uint8Array;
    for (let q = 0; q < data.length; q++) data[q] = Math.round(255 * Math.exp(-this.field[q] * 8.5));
    tex.needsUpdate = true;
    [this.re, this.im, this.field].forEach((a, n) => a.set(kept[n]));
  }
  private settleFor(i: number) {
    if (i < 0) return;
    for (let n = 0; n < 160; n++) this.shake(1 / 40, 1);
    this.drive = 0;
  }

  /** Bring the modes towards their response to a drive at (x, y) in 0..1. */
  private solve(x: number, y: number, omega: number, k: number) {
    const g = 0.2 + omega * 0.006;
    let peak = 0;
    for (let n = 0; n < N; n++) {
      const cx = Math.cos(n * Math.PI * x);
      for (let m = 0; m < N; m++) {
        const i = n * N + m;
        if (!i) continue;
        const d = n * n + m * m - omega;
        const f = (cx * Math.cos(m * Math.PI * y)) / (d * d + g * g);
        this.re[i] += (f * d - this.re[i]) * k;
        this.im[i] += (-f * g - this.im[i]) * k;
      }
    }
    // Two separable passes instead of one over all modes and cells.
    const field = this.field;
    field.fill(0);
    const row = new Float32Array(G);
    for (const a of [this.re, this.im]) {
      for (let gy = 0; gy < G; gy++) {
        row.fill(0);
        for (let n = 0; n < N; n++) {
          let c = 0;
          for (let m = 0; m < N; m++) c += a[n * N + m] * this.cos[m * G + gy];
          const o = n * G;
          for (let gx = 0; gx < G; gx++) row[gx] += c * this.cos[o + gx];
        }
        for (let gx = 0; gx < G; gx++) field[gy * G + gx] += row[gx] * row[gx];
      }
    }
    for (let i = 0; i < field.length; i++) {
      field[i] = Math.sqrt(field[i]);
      if (field[i] > peak) peak = field[i];
    }
    const s = 1 / (peak || 1);
    for (let i = 0; i < field.length; i++) field[i] *= s;
  }

  /** Let the grains hop for dt seconds. Returns how much they still move. */
  private shake(dt: number, drive: number) {
    const p = this.grains;
    const f = this.field;
    const rnd = Math.random;
    const wander = drive * Math.sqrt(dt) * 0.20;
    const drift = drive * dt * 0.021;
    let moving = 0;
    for (let i = 0; i < p.length; i += 3) {
      const gx = p[i] * (G - 1);
      const gy = p[i + 2] * (G - 1);
      const x0 = Math.min(G - 2, gx | 0);
      const y0 = Math.min(G - 2, gy | 0);
      const tx = gx - x0;
      const ty = gy - y0;
      const o = y0 * G + x0;
      const a = f[o];
      const b = f[o + 1];
      const c = f[o + G];
      const d = f[o + G + 1];
      const amp = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
      const sx = ((b - a) * (1 - ty) + (d - c) * ty) * (G - 1);
      const sy = ((c - a) * (1 - tx) + (d - b) * tx) * (G - 1);
      const w = wander * (amp * amp * 0.9 + amp * 0.14);
      let nx = p[i] + (rnd() + rnd() - 1) * w - sx * drift * amp;
      let ny = p[i + 2] + (rnd() + rnd() - 1) * w - sy * drift * amp;
      if (nx < 0) nx = -nx;
      else if (nx > 1) nx = 2 - nx;
      if (ny < 0) ny = -ny;
      else if (ny > 1) ny = 2 - ny;
      p[i] = nx;
      p[i + 2] = ny;
      const hop = rnd();
      p[i + 1] = amp * amp * hop * hop * drive * 0.16;
      moving += amp;
    }
    return moving / this.count;
  }

  private plate(x: number, y: number): [number, number] | null {
    const p = this.s.onPlane(x, y, HIBIKI.top);
    if (!p) return null;
    const dx = p.x - this.centre.x;
    const dz = p.z - this.centre.z;
    const c = Math.cos(this.turn);
    const s = Math.sin(this.turn);
    return [(c * dx - s * dz) / L + 0.5, (s * dx + c * dz) / L + 0.5];
  }

  claims(x: number, y: number) {
    if (this.closing || (this.s.rig.composed < 0.35 && !this.s.leaving)) return false;
    const q = this.plate(x, y);
    return !!q && q[0] > -0.03 && q[0] < 1.03 && q[1] > -0.03 && q[1] < 1.03;
  }
  outward(x: number, z: number): [number, number] {
    const r = Math.hypot(x - this.centre.x, z - this.centre.z) || 1;
    return [(x - this.centre.x) / r, (z - this.centre.z) / r];
  }

  enter() {
    const { sound } = this.s;
    sound.preload('sand', 'hit', 'leap');
    sound.preloadInstrument('plate', 'glass');
    if (!this.voice && sound.ctx) {
      this.voice = sound.drone([[1, 0.5], [2.003, 0.2], [2.76, 0.09], [4.07, 0.05], [5.4, 0.022]], 0.9);
      this.hum = sound.drone([[1, 0.4], [1.5, 0.22], [2, 0.14], [2.4, 0.08]], 0.7);
      this.hum.tone(hz(38));
    }
  }
  leave() {
    this.voice?.level(0, 0.6);
    this.hum?.level(0, 2);
    this.sand?.level(0, 0.4);
    this.drive = 0;
    this.keyBand = -1;
  }

  remember(save: Save) {
    save.posts = [...this.found].reduce((a, i) => a | (1 << i), 0);
  }

  private places() {
    const { player } = this.s;
    return Math.hypot(player.x - this.centre.x, player.z - this.centre.z);
  }

  update(dt: number, here: boolean) {
    const { s } = this;
    const away = this.places();
    this.shaft.material.uniforms.uIn.value = clamp((16 - away) / 5);
    this.group.visible = away < 46;
    s.sound.room(clamp((10.5 - away) / 3));
    for (const p of this.prints) {
      const u = p.mesh.material.uniforms.uLit;
      u.value += (p.lit * (here ? 1 : 0.55) - u.value) * (1 - Math.exp(-dt * 1.6));
      if (p.flight < 1) this.carry(p, dt);
    }
    if (!here) {
      this.bearing = NaN;
      this.light = 0.3;
      this.panel.visible = this.guide.visible = false;
      return;
    }

    // Look down on the plate from the visitor's side.
    const b = Math.atan2(s.player.x - this.centre.x, s.player.z - this.centre.z);
    if (Number.isNaN(this.bearing)) this.bearing = b;
    this.bearing += Math.atan2(Math.sin(b - this.bearing), Math.cos(b - this.bearing)) * (1 - Math.exp(-dt * 1.6));
    if (away < 6.6 && s.walking && !s.director.playing) {
      const up = this.leap > 0 ? this.leap : 0;
      // An upright screen has room above the plate; a wide one has to look a little higher.
      const tall = clamp((1 - s.engine.camera.aspect) / 0.5);
      const near = mix(0.2, 0.3, tall);
      this.view.eye.set(this.centre.x + Math.sin(this.bearing) * 6.6, HIBIKI.y + 5.1 - up * 2.2, this.centre.z + Math.cos(this.bearing) * 6.6);
      this.view.at.set(this.centre.x + Math.sin(this.bearing) * near, HIBIKI.top + 0.18 + 0.82 * tall + up * 1.2, this.centre.z + Math.cos(this.bearing) * near);
      this.view.fov = mix(47, 46, tall);
      s.rig.view = this.view;
    }

    // Finger, mouse or the touching key.
    let touch: [number, number] | null = null;
    const { input } = s;
    if (input.held && !this.closing) {
      touch = this.plate(input.held.x, input.held.y);
    } else if (input.action && !this.closing) {
      // Every press takes the next note; a key that stays down moves on by itself.
      if (!this.keyDown || this.held > 5) this.keyBand = (this.keyBand + 1) % 7;
      this.keyDown = true;
      const r = radiusOf(this.keyBand);
      const c = (this.goal < 0 ? 0 : cornerOf(this.goal)) * EIGHTH;
      const a = c + Math.round((this.bearing - this.turn - c) / (EIGHTH * 2)) * EIGHTH * 2;
      touch = [(Math.sin(a) * r) / L + 0.5, (Math.cos(a) * r) / L + 0.5];
    } else this.keyDown = false;
    if (!input.held && !input.action) {
      const hover = input.pointer.active && !input.touch && s.rig.composed > 0.5 ? this.plate(input.pointer.x, input.pointer.y) : null;
      if (hover && hover[0] > 0 && hover[0] < 1 && hover[1] > 0 && hover[1] < 1) s.lamp.target = this.toWorld(hover, 0.34);
    }

    this.aim(dt);
    let match = false;
    if (touch) {
      let x = clamp(touch[0], 0.004, 0.996);
      let y = clamp(touch[1], 0.004, 0.996);
      const r = Math.hypot(x - 0.5, y - 0.5) * L;
      // The direction, too, holds on to the eight in which the figures are regular.
      const a = Math.atan2(x - 0.5, y - 0.5);
      const o = Math.round(a / EIGHTH);
      const off = a - o * EIGHTH;
      const fits = this.goal >= 0 && Math.abs(o) % 2 === cornerOf(this.goal);
      const lead = fits ? LEAD_WANTED : LEAD;
      const led = Math.sign(off) * Math.max(0, Math.abs(off) - lead) * (EIGHTH / 2 / (EIGHTH / 2 - lead));
      const reach = Math.min(r / L, 0.496 / Math.max(Math.abs(Math.sin(o * EIGHTH + led)), Math.abs(Math.cos(o * EIGHTH + led))));
      x = 0.5 + Math.sin(o * EIGHTH + led) * reach;
      y = 0.5 + Math.cos(o * EIGHTH + led) * reach;
      // Pitch follows the radius but holds on to each resonance for a while.
      const q = clamp((r / 2.3) * 7 - 0.5, 0, 6);
      const i = Math.min(5, Math.floor(q));
      // The wanted resonance has a little more room than the others.
      const f = clamp((q - i - (i === this.goal ? 0.5 : i + 1 === this.goal ? 0.22 : 0.34)) / 0.28);
      const e = ease(f);
      const omega = mix(RESONANCE[i], RESONANCE[i + 1], e);
      const band = f <= 0 ? i : f >= 1 ? i + 1 : -1;
      if (band !== this.band) this.held = 0;
      this.band = band;
      if (!this.touching) {
        this.touching = true;
        this.re.fill(0);
        this.im.fill(0);
        s.sound.play('hit', { gain: 0.22, rate: 0.8 + 0.1 * i, at: this.centre });
        if (!this.sand) this.sand = s.sound.has('sand') ? s.sound.play('sand', { gain: 0, loop: true, at: this.centre, echo: 0.3 }) : null;
      }
      this.omega += (omega - this.omega) * (1 - Math.exp(-dt * 14));
      this.solve(x, y, this.omega, 1 - Math.exp(-dt * 9));
      this.drive += (1 - this.drive) * (1 - Math.exp(-dt * 5));
      s.lamp.target = this.toWorld([x, y], 0.13);
      s.lamp.press = Math.min(1, s.lamp.press + dt * 8);
      const midi = mix(NOTES[i], NOTES[i + 1], e);
      this.voice?.tone(hz(midi) * (1 + 0.0025 * Math.sin(s.time * 31) * (band < 0 ? 4 : 1)), 0.08);
      this.voice?.level(0.20 * this.drive * (band < 0 ? 0.55 : 1), 0.3);
      if (this.goal >= 0) {
        // The floating figure turns with the finger, so that it lies the way the sand does.
        this.quarter = Math.round((a - this.facing) / (EIGHTH * 2));
        // How far the direction is from the next one that fits; close to the middle it does not matter.
        const miss = (fits ? Math.abs(led) : EIGHTH - Math.abs(led)) * clamp((r - 0.25) / 0.3);
        const want = Math.exp(-(((q - this.goal) / 0.95) ** 2)) * (0.4 + 0.6 * Math.exp(-((miss / 0.3) ** 2)));
        this.near += (want - this.near) * (1 - Math.exp(-dt * 6));
        match = band === this.goal && miss < 0.02;
      }
    } else {
      if (this.touching) {
        this.touching = false;
        this.held = this.fits = 0;
        this.voice?.level(0, 1.4);
        this.sand?.level(0, 0.5);
      }
      this.drive *= Math.exp(-dt * 3.2);
    }

    if (this.leap <= 0 && this.drive > 0.01) {
      const moving = this.shake(dt, this.drive);
      this.attr.needsUpdate = true;
      this.sand?.level(clamp(moving * 1.5) * this.drive * 0.3, 0.1);
      if (this.touching && this.band >= 0) {
        // Only the wanted figure counts, but the time a key rests on a note always runs.
        this.held += dt;
        this.fits = match ? this.fits + dt : Math.max(0, this.fits - dt * 2);
        if (this.fits > 1.9) this.discover(this.goal);
      }
    }
    this.light = 0.3 + 1.1 * this.drive;
    if (this.found.size) this.hum?.level(0.035 + 0.012 * this.found.size, 3);
  }

  /** Hold up the figure that is wanted, turned the way the plate is seen from here, and help whoever searches for long. */
  private aim(dt: number) {
    const { s } = this;
    const next = this.closing || this.prints.some((p) => p.flight < 1) ? -1 : (FIGURES.find(([b]) => !this.found.has(b))?.[0] ?? -1);
    if (next !== this.goal) {
      this.goal = next;
      this.searching = this.near = this.fits = 0;
      if (next >= 0) {
        const [x, y] = this.spot(next, this.bearing - this.turn);
        this.facing = Math.atan2(x - 0.5, y - 0.5);
        this.quarter = this.turned = 0;
        this.engrave(this.panel, next, this.facing);
        this.guide.material.uniforms.uAt.value = radiusOf(next);
        this.guide.material.uniforms.uCorner.value = cornerOf(next);
      }
    }
    if (!this.touching) this.near *= Math.exp(-dt * 2);
    const seen = this.goal >= 0 && s.walking && !s.director.playing && !s.leaving ? clamp((s.rig.composed - 0.4) / 0.5) : 0;
    this.searching += dt * seen;
    const u = this.panel.material.uniforms;
    u.uLit.value += ((seen * (0.5 + 0.75 * this.near)) - u.uLit.value) * (1 - Math.exp(-dt * (seen ? 3 : 7)));
    u.uFill.value = clamp(this.fits / 1.9);
    this.panel.visible = u.uLit.value > 0.01;
    if (this.panel.visible) {
      const b = this.bearing;
      const tall = clamp((1 - s.engine.camera.aspect) / 0.5);
      this.panel.position.set(this.centre.x - Math.sin(b) * 3.3, HIBIKI.top + 1.42 + 0.06 * tall + Math.sin(s.time * 0.7) * 0.02, this.centre.z - Math.cos(b) * 3.3);
      this.panel.lookAt(s.rig.eye);
      const rest = this.quarter - this.turned;
      this.turned += (rest - 4 * Math.round(rest / 4)) * (1 - Math.exp(-dt * 7));
      this.panel.rotateZ(this.turn - b + this.turned * EIGHTH * 2);
      this.panel.scale.setScalar(1 + 0.12 * tall);
    }
    const g = this.guide.material.uniforms;
    g.uShow.value += (seen * clamp((this.searching - 9) / 3) - g.uShow.value) * (1 - Math.exp(-dt * 3));
    g.uSpots.value = clamp((this.searching - 20) / 3);
    this.guide.visible = g.uShow.value > 0.01;
  }

  /** A figure that was found flies from beyond the plate to its post. */
  private carry(p: Hibiki['prints'][number], dt: number) {
    p.flight = Math.min(1, p.flight + dt / 1.7);
    const t = ease(p.flight);
    const { mesh } = p;
    mesh.position.lerpVectors(this.panel.position, p.home, t);
    mesh.position.y += Math.sin(Math.PI * t) * 0.7;
    mesh.quaternion.slerpQuaternions(this.panel.quaternion, p.rest, t);
    mesh.scale.setScalar(mix(PANEL / 0.78, 1, t));
    if (p.flight >= 1) mesh.position.copy(p.home);
  }

  private toWorld([x, y]: [number, number], up: number) {
    const u = (x - 0.5) * L;
    const v = (y - 0.5) * L;
    const c = Math.cos(this.turn);
    const s = Math.sin(this.turn);
    return new Vector3(this.centre.x + c * u + s * v, HIBIKI.top + up, this.centre.z - s * u + c * v);
  }

  private discover(i: number) {
    const { s } = this;
    this.found.add(i);
    const p = this.prints[i];
    // The print on the post is the one that was floating there.
    const [from, to] = [this.panel, p.mesh].map((m) => m.material.uniforms.uMap.value as DataTexture);
    (to.image.data as Uint8Array).set(from.image.data as Uint8Array);
    to.needsUpdate = true;
    p.mesh.visible = true;
    p.mesh.material.uniforms.uLit.value = 2.2;
    p.lit = 1;
    p.flight = 0;
    this.carry(p, 0);
    this.panel.material.uniforms.uLit.value = 0;
    this.fits = 0;
    s.sound.note('plate', NOTES[i], { gain: 0.6, at: this.prints[i].mesh.position, reach: 14, echo: 1.2 });
    s.sound.note('glass', NOTES[i] + 12, { gain: 0.3, at: this.prints[i].mesh.position, reach: 14, echo: 1.2 });
    const left = WANTED - this.found.size;
    if (this.awake) return;
    if (left > 0) s.ui.how(s.text.figures(left));
    else void this.finish();
  }

  /** The plate has been heard: the sand stands up in the light once. */
  private async finish() {
    const { s } = this;
    this.closing = true;
    this.voice?.level(0, 2);
    s.input.held = null;
    await s.director.wait(1.1);
    s.sound.play('leap', { gain: 0.9, at: this.centre, reach: 14, echo: 1 });
    [...this.found].forEach((i, n) => s.sound.note('plate', NOTES[i], { gain: 0.55, when: s.sound.now + 0.5 + n * 0.42, at: this.prints[i].mesh.position, reach: 16, echo: 1.3 }));
    const p = this.grains;
    const f = this.field;
    const reach = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const o = Math.min(G - 1, Math.round(p[i * 3 + 2] * (G - 1))) * G + Math.min(G - 1, Math.round(p[i * 3] * (G - 1)));
      reach[i] = (0.25 + Math.random() ** 2 * 2.6) * (1 - 0.5 * f[o]);
    }
    await s.director.to(5.6, (t) => {
      // Up quickly, a long hang, and down like rain.
      this.leap = Math.sin(Math.PI * clamp(t * 1.05)) ** 0.8;
      const h = t < 0.3 ? 1 - (1 - t / 0.3) ** 3 : t < 0.62 ? 1 - ((t - 0.3) / 0.32) ** 2 * 0.12 : 0.88 * (1 - ((t - 0.62) / 0.38) ** 2);
      for (let i = 0; i < this.count; i++) {
        const w = Math.sin(t * 22 + reach[i] * 9) * 0.02 * h;
        p[i * 3 + 1] = Math.max(0, h * reach[i] + w);
      }
      this.attr.needsUpdate = true;
    });
    this.leap = 0;
    this.closing = false;
    await s.awaken(K);
  }

  mirror(on: boolean) {
    this.group.visible = on ? false : this.places() < 46;
  }
}

/** A square print of sand lines, drawn in light. */
function printed(size: number) {
  const tex = new DataTexture(new Uint8Array(G * G), G, G, RedFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = LinearFilter;
  const mesh = new Mesh(new PlaneGeometry(size, size), new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    uniforms: uniforms({ uMap: { value: tex }, uLit: { value: 0 }, uFill: { value: 0 } }),
    vertexShader: /* glsl */ `${SAFE}
      out vec2 vUv; out vec3 vWorld;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      uniform sampler2D uMap; uniform float uLit, uFill;
      in vec2 vUv; in vec3 vWorld; out vec4 outColor;
      void main() {
        /* Seen from the visitor's side the far edge of the plate is up. */
        float line = texture(uMap, vec2(vUv.x, 1.0 - vUv.y)).r;
        line = pow(max(line, 0.0), 2.2);
        vec2 e = min(vUv, 1.0 - vUv);
        float w = fwidth(vUv.x);
        float frame = (1.0 - smoothstep(0.006, 0.006 + max(w, 0.004), min(e.x, e.y))) * 0.42;
        float grain = 0.55 + 0.9 * texture(uNoise, vUv * 2.7).b * texture(uNoise, vUv * 7.0 + 0.3).b * 2.0;
        /* While the sand keeps the shape, light runs into it from the middle. */
        float full = (1.0 - smoothstep(-0.02, 0.08, length(vUv - 0.5) - uFill * 0.80)) * step(0.001, uFill);
        vec3 c = vec3(1.0, 0.90, 0.74) * (line * grain * 1.15 * (1.0 + 1.9 * full) + frame * (1.0 + uFill)) * uLit;
        outColor = vec4(develop(c, vWorld), 1.0);
      }`,
  }));
  return mesh;
}
