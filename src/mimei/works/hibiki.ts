import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CylinderGeometry, DataTexture, DoubleSide, DynamicDrawUsage, GLSL3, LinearFilter,
  Mesh, PlaneGeometry, Points, RedFormat, ShaderMaterial, UnsignedByteType, Vector3,
} from 'three';
import { clamp, ease, mix } from '../core/director';
import type { View } from '../core/rig';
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
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * 1. The sand is listening.
 *
 * The plate is solved as a sum of its own modes, driven at the point that is
 * touched: u(x) = sum f(x0) f(x) / (w_mode - w + i g). The place of the touch
 * decides which modes answer, its distance from the centre decides the pitch,
 * and the grains only ever wander away from whatever moves.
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
  private view: View = { eye: new Vector3(), at: new Vector3(), fov: 42 };
  private bearing = NaN;
  private touching = false;
  private keyBand = -1;
  private keyDown = false;
  found = new Set<number>();
  private prints: { mesh: Mesh<PlaneGeometry, ShaderMaterial>; tex: DataTexture; lit: number }[] = [];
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
      vertexShader: /* glsl */ `
        uniform float uTurn; uniform vec3 uCentre; uniform vec2 uResolution; uniform vec3 uLamp; uniform float uLampPower;
        out vec3 vWorld; out float vLight; out float vTone;
        float h(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
        void main() {
          vec2 q = (position.xz - 0.5) * ${(L - 0.06).toFixed(3)};
          float c = cos(uTurn), s = sin(uTurn);
          float id = float(gl_VertexID);
          vWorld = uCentre + vec3(c * q.x + s * q.y, 0.004 + position.y + h(id) * 0.008, -s * q.x + c * q.y);
          float r = length(q);
          vLight = 0.05 + 1.0 * smoothstep(2.35, 1.75, r) + 0.10 * smoothstep(3.0, 2.0, r);
          /* Every grain turns another face to the light. */
          vTone = 0.42 + 0.75 * h(id * 1.7 + 3.0) * h(id * 0.31 + 9.0) + 0.25 * step(0.965, h(id * 2.3 + floor(position.x * 400.0)));
          vec4 p = viewMatrix * vec4(vWorld, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp((0.013 + 0.007 * h(id * 3.1)) * uResolution.y * projectionMatrix[1][1] / -p.z * 0.5, 1.0, 9.0);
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
      const tex = new DataTexture(new Uint8Array(G * G), G, G, RedFormat, UnsignedByteType);
      tex.minFilter = tex.magFilter = LinearFilter;
      const mesh = new Mesh(new PlaneGeometry(0.78, 0.78), new ShaderMaterial({
        glslVersion: GLSL3, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
        uniforms: uniforms({ uMap: { value: tex }, uLit: { value: 0 } }),
        vertexShader: /* glsl */ `
          out vec2 vUv; out vec3 vWorld;
          void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */ `
          ${GLSL}
          uniform sampler2D uMap; uniform float uLit;
          in vec2 vUv; in vec3 vWorld; out vec4 outColor;
          void main() {
            float line = texture(uMap, vUv).r;
            line = pow(line, 2.2);
            vec2 e = min(vUv, 1.0 - vUv);
            float frame = smoothstep(0.012, 0.004, min(e.x, e.y)) * 0.25;
            float grain = 0.55 + 0.9 * texture(uNoise, vUv * 2.7).b * texture(uNoise, vUv * 7.0 + 0.3).b * 2.0;
            vec3 c = vec3(1.0, 0.90, 0.74) * (line * grain * 1.15 + frame) * uLit;
            outColor = vec4(develop(c, vWorld), 1.0);
          }`,
      }));
      const a = axisAngle(K) + ((i + 0.5) * Math.PI * 2) / 7 + Math.PI;
      mesh.position.set(cx + Math.sin(a) * 4.7, HIBIKI.y + 1.5, cz + Math.cos(a) * 4.7);
      mesh.rotation.y = a;
      mesh.visible = false;
      this.group.add(mesh);
      this.prints.push({ mesh, tex, lit: 0 });
    }

    this.shaft = new Mesh(new CylinderGeometry(HIBIKI.oculus * 0.99, HIBIKI.oculus * 1.12, 11.4, 40, 1, true), new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: uniforms({ uIn: { value: 0 } }),
      vertexShader: /* glsl */ `
        out vec3 vWorld; out vec3 vN; out float vH;
        void main() { vH = uv.y; vN = normalize(normal); vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform float uShaft; uniform float uIn;
        in vec3 vWorld; in vec3 vN; in float vH; out vec4 outColor;
        void main() {
          vec3 V = normalize(cameraPosition - vWorld);
          /* Thickness of a cylinder of air along the view. */
          float through = abs(dot(normalize(V.xz), vN.xz));
          float a = pow(through, 1.6) * mix(0.35, 1.0, vH) * smoothstep(0.0, 0.05, vH);
          float t = uFlowTime * 0.03;
          a *= 0.75 + 0.5 * texture(uNoise, vec2(atan(vN.x, vN.z) * 0.16, vH * 0.35 + t)).b;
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
    const a = 0.7 + i * 1.3;
    this.solve(0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3, RESONANCE[i], 1);
    this.print(i);
    this.prints[i].lit = 1;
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

  private print(i: number) {
    const data = this.prints[i].tex.image.data as Uint8Array;
    for (let q = 0; q < data.length; q++) data[q] = Math.round(255 * Math.exp(-this.field[q] * 8.5));
    this.prints[i].tex.needsUpdate = true;
    this.prints[i].mesh.visible = true;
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
    if (this.closing || this.s.rig.composed < 0.35) return false;
    const q = this.plate(x, y);
    return !!q && q[0] > -0.03 && q[0] < 1.03 && q[1] > -0.03 && q[1] < 1.03;
  }
  tap() {
    return false;
  }

  enter() {
    const { sound } = this.s;
    sound.preload('sand', 'hit', 'leap');
    sound.preloadInstrument('plate');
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
    for (const p of this.prints) p.mesh.material.uniforms.uLit.value += (p.lit * (here ? 1 : 0.55) - p.mesh.material.uniforms.uLit.value) * (1 - Math.exp(-dt * 1.6));
    if (!here) {
      this.bearing = NaN;
      this.light = 0.3;
      return;
    }

    // Look down on the plate from the visitor's side.
    const b = Math.atan2(s.player.x - this.centre.x, s.player.z - this.centre.z);
    if (Number.isNaN(this.bearing)) this.bearing = b;
    this.bearing += Math.atan2(Math.sin(b - this.bearing), Math.cos(b - this.bearing)) * (1 - Math.exp(-dt * 1.6));
    if (away < 6.6 && s.walking && !s.director.playing) {
      const up = this.leap > 0 ? this.leap : 0;
      this.view.eye.set(this.centre.x + Math.sin(this.bearing) * 6.5, HIBIKI.y + 5.2 - up * 2.2, this.centre.z + Math.cos(this.bearing) * 6.5);
      this.view.at.set(this.centre.x + Math.sin(this.bearing) * 0.75, HIBIKI.top - 0.35 + up * 1.5, this.centre.z + Math.cos(this.bearing) * 0.75);
      s.rig.view = this.view;
    }

    // Finger, mouse or the space bar.
    let touch: [number, number] | null = null;
    const { input } = s;
    if (input.held && !this.closing) {
      touch = this.plate(input.held.x, input.held.y);
    } else if (input.action && !this.closing) {
      // Every press takes the next note; a key that stays down moves on by itself.
      if (!this.keyDown || this.held > 5) this.keyBand = (this.keyBand + 1) % 7;
      this.keyDown = true;
      const r = ((this.keyBand + 0.5) / 7) * 2.3;
      const a = this.bearing - this.turn;
      touch = [(Math.sin(a) * r) / L + 0.5, (Math.cos(a) * r) / L + 0.5];
    } else this.keyDown = false;
    if (!input.held && !input.action) {
      const hover = input.pointer.active && !input.touch && s.rig.composed > 0.5 ? this.plate(input.pointer.x, input.pointer.y) : null;
      if (hover && hover[0] > 0 && hover[0] < 1 && hover[1] > 0 && hover[1] < 1) s.lamp.target = this.toWorld(hover, 0.34);
    }

    if (touch) {
      const x = clamp(touch[0], 0.004, 0.996);
      const y = clamp(touch[1], 0.004, 0.996);
      const r = Math.hypot(x - 0.5, y - 0.5) * L;
      // Pitch follows the radius but holds on to each resonance for a while.
      const q = clamp((r / 2.3) * 7 - 0.5, 0, 6);
      const i = Math.min(5, Math.floor(q));
      const f = clamp((q - i - 0.25) / 0.5);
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
    } else {
      if (this.touching) {
        this.touching = false;
        this.held = 0;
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
        this.held += dt;
        if (this.held > 2.4 && !this.found.has(this.band)) this.discover(this.band);
      }
    }
    this.light = 0.3 + 1.1 * this.drive;
    if (this.found.size) this.hum?.level(0.035 + 0.012 * this.found.size, 3);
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
    this.print(i);
    this.prints[i].lit = 1;
    s.sound.note('plate', NOTES[i], { gain: 0.6, at: this.prints[i].mesh.position, reach: 14, echo: 1.2 });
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
