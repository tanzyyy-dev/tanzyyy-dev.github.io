import {
  BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { clamp, ease, mix } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { block, carve, egg, facing, limb, smin, type P } from './carve';
import { PLAZA } from './plan';

const { sin, cos, hypot, atan2, abs, max, min, random, PI, exp, floor } = Math;

/* ------------------------------------------------------------ the shape */

/** A pigeon standing at the origin, +z forwards, in metres. */
function pigeon(x: number, y: number, z: number) {
  const p: P = [x, y, z];
  let d = egg(p, [0, 0.142, 0.002], [0.060, 0.062, 0.112], -0.26);
  d = smin(d, limb(p, [0, 0.168, 0.066], [0, 0.236, 0.098], 0.044, 0.026), 0.045);
  d = smin(d, egg(p, [0, 0.257, 0.106], [0.0245, 0.025, 0.031]), 0.016);
  d = smin(d, limb(p, [0, 0.250, 0.130], [0, 0.244, 0.156], 0.0085, 0.004), 0.006);
  d = smin(d, block(p, [0, 0.104, -0.150], [0.032, 0.008, 0.068], 0.007), 0.03);
  // The wings lie folded along the back.
  return smin(d, egg([abs(x), y, z], [0.050, 0.146, -0.030], [0.017, 0.043, 0.112], -0.2), 0.008);
}

/** Body, two wings that can be opened, and two legs. aPart: 0 body, 1 wing, 2 leg; aAlong: how far out on the wing, or how much of the head. */
function shape() {
  const h = 0.0072;
  const { pos, idx } = carve(pigeon, [-0.09, 0.05, -0.24], [0.09, 0.30, 0.18], h);
  const n: number[] = [];
  const info: number[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    n.push(...facing(pigeon, pos[i], pos[i + 1], pos[i + 2], 0.004));
    info.push(0, clamp((pos[i + 1] - 0.175) / 0.05) * clamp((pos[i + 2] - 0.02) / 0.04), 0);
  }
  for (const side of [-1, 1]) {
    const from = pos.length / 3;
    const [U, V] = [8, 3];
    for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
      const [u, v] = [i / U, j / V];
      const lead = 0.062 + 0.030 * sin(u * 2.4) - 0.075 * u * u;
      const chord = 0.125 * (1 - 0.35 * u) * Math.sqrt(max(0.04, 1 - u ** 5));
      pos.push(side * (0.036 + 0.29 * u), 0.172 + 0.010 * sin(v * PI), lead - v * chord);
      n.push(0, 1, 0);
      info.push(1, u, side);
      if (i < U && j < V) {
        const a = from + i * (V + 1) + j;
        idx.push(a, a + 1, a + V + 1, a + 1, a + V + 2, a + V + 1);
      }
    }
    // A leg and three toes.
    const stick = (a: P, b: P, r: number) => {
      const at = pos.length / 3;
      for (const q of [a, b]) for (let e = 0; e < 4; e++) {
        const [c, s] = [cos((e * PI) / 2), sin((e * PI) / 2)];
        const lying = abs(b[1] - a[1]) < 0.02;
        pos.push(q[0] + c * r, q[1] + (lying ? s * r : 0), q[2] + (lying ? 0 : s * r));
        n.push(c, lying ? s : 0, lying ? 0 : s);
        info.push(2, 0, side);
      }
      for (let e = 0; e < 4; e++) idx.push(at + e, at + ((e + 1) % 4), at + 4 + e, at + ((e + 1) % 4), at + 4 + ((e + 1) % 4), at + 4 + e);
    };
    const x = side * 0.026;
    stick([x, 0.10, 0.004], [x, 0.006, 0.010], 0.0045);
    for (const t of [-0.016, 0, 0.016]) stick([x, 0.005, 0.008], [x + t, 0.004, 0.044], 0.0034);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('aInfo', new BufferAttribute(new Float32Array(info), 3));
  g.setIndex(idx);
  return g;
}

const feathers = () => new ShaderMaterial({
  glslVersion: GLSL3, side: DoubleSide, uniforms: uniforms({}),
  vertexShader: /* glsl */ `${SAFE}
    in vec3 aInfo; in vec4 aPlace; in vec4 aPose; in vec4 aLean;
    out vec3 vWorld; out vec3 vN; out vec3 vForm; out vec3 vInfo; out float vTone;
    mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
    void main() {
      vec3 p = position, n = normal;
      vForm = p; vInfo = aInfo; vTone = aLean.z;
      int part = int(aInfo.x + 0.5);
      if (part == 2) {
        /* Legs swing in turn, and are drawn up in flight. */
        float a = sin(aPose.w + (aInfo.z > 0.0 ? 0.0 : 3.14159)) * 0.42 * (1.0 - aPose.x) + 1.25 * aPose.x * (1.0 - aLean.y);
        p.y -= 0.10; p.yz = turn(a) * p.yz; p.y += 0.10;
      } else {
        if (part == 1) {
          float a = aPose.y - 0.35 * aInfo.y * cos(aPose.w), r = (abs(p.x) - 0.036) * aPose.x;
          p.x = aInfo.z * (0.036 + r * cos(a)); p.y += r * sin(a);
          p.z = mix(-0.03, p.z, aPose.x);
          n = unit(vec3(-aInfo.z * sin(a), cos(a), 0.0));
        } else {
          p.z += aPose.z * aInfo.y;
          /* The folded wings are only there while the others are not. */
          p.x *= 1.0 - 0.18 * aPose.x * step(p.y, 0.19);
          p.yz -= vec2(0.215, 0.085) * step(0.001, aInfo.y); 
          p.yz = mix(p.yz, turn(-0.85 * aLean.y * (1.0 - aPose.x)) * p.yz, aInfo.y);
          p.yz += vec2(0.215, 0.085) * step(0.001, aInfo.y);
        }
        p.y -= 0.11; mat2 m = turn(-aLean.x); p.yz = m * p.yz; n.yz = m * n.yz; p.y += 0.11;
      }
      mat2 h = turn(-aPlace.w);
      p.xz = h * p.xz; n.xz = h * n.xz;
      vWorld = aPlace.xyz + p * 1.12; vN = n;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    ${GLSL}
    in vec3 vWorld; in vec3 vN; in vec3 vForm; in vec3 vInfo; in float vTone; out vec4 outColor;
    void main() {
      vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
      if (vInfo.x > 0.5 && dot(N, V) < 0.0) N = -N;
      vec3 grey = vec3(0.215, 0.240, 0.285), c = grey;
      float x = abs(vForm.x);
      if (vInfo.x > 1.5) c = vec3(0.42, 0.10, 0.075);
      else if (vInfo.x > 0.5) {
        float back = (0.09 - vForm.z) / 0.15;
        c = mix(vec3(0.34, 0.37, 0.42), vec3(0.060, 0.064, 0.075), max(smoothstep(0.62, 0.95, vInfo.y), smoothstep(0.80, 0.96, back)));
      } else {
        float folded = smoothstep(0.046, 0.056, x) * (1.0 - smoothstep(0.03, 0.07, vForm.z));
        c = mix(c, vec3(0.36, 0.39, 0.44), folded);
        /* Two dark bars across the folded wing, and a dark end of the tail. */
        float s = vForm.z + (vForm.y - 0.14) * 0.6;
        c *= 1.0 - 0.80 * folded * max(1.0 - smoothstep(0.006, 0.010, abs(s + 0.060)), 1.0 - smoothstep(0.006, 0.010, abs(s + 0.096)));
        c *= 1.0 - 0.72 * (1.0 - smoothstep(-0.192, -0.180, vForm.z));
        float head = smoothstep(0.232, 0.244, vForm.y);
        float neck = smoothstep(0.165, 0.195, vForm.y) * (1.0 - head) * smoothstep(0.03, 0.06, vForm.z);
        /* The neck changes its colour with the eye that looks at it. */
        float f = dot(N, V);
        c = mix(c, mix(vec3(0.040, 0.205, 0.130), vec3(0.235, 0.070, 0.205), smoothstep(0.35, 0.80, f)), 0.62 * neck);
        c = mix(c, vec3(0.115, 0.135, 0.170), head);
        c = mix(c, vec3(0.050), smoothstep(0.137, 0.142, vForm.z) * head);
        float eye = length(vec2(vForm.z - 0.116, vForm.y - 0.261)) ;
        if (x > 0.012) c = mix(c, vec3(0.75, 0.20, 0.04), 1.0 - smoothstep(0.0058, 0.0072, eye)), c = mix(c, vec3(0.005), 1.0 - smoothstep(0.0028, 0.0040, eye));
      }
      if (vInfo.x < 1.5) c = vTone > 0.72 ? mix(c, vec3(0.62, 0.60, 0.57), 0.78) : vTone > 0.45 ? c * vec3(1.02, 0.80, 0.66) : c;
      vec3 E = atmosphere(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.5 * N.y) * 1.2 + atmosphere(unit(vec3(N.x, 0.04, N.z) + 1e-4)) * 1.35 * (1.0 - 0.4 * abs(N.y));
      float sun = sat(dot(N, uSunDir));
      /* Thin feathers let the sun through. */
      if (vInfo.x > 0.5 && vInfo.x < 1.5) sun = max(sun, 0.45 * sat(-dot(N, uSunDir)));
      E += sun * smoothstep(0.35, 1.0, uDawn) * vec3(1.55, 1.06, 0.74);
      E *= mix(0.62, 1.0, smoothstep(0.05, 0.15, vForm.y));
      E += lampLight(vWorld, N) * 0.6;
      outColor = vec4(develop(applyFog(c * E, vWorld, cameraPosition), vWorld), 1.0);
    }`,
});

/** What a small body takes from the light around its feet. */
const shades = () => new ShaderMaterial({
  glslVersion: GLSL3, transparent: true, depthWrite: false, uniforms: uniforms({}),
  blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  vertexShader: /* glsl */ `${SAFE}
    uniform vec3 uSunDir; in vec4 aPlace; in vec4 aLean; out vec2 vQ; out float vDark;
    void main() {
      vQ = position.xy * 2.0; vDark = aLean.w;
      vec2 away = -unit(uSunDir.xz + 1e-4), side = vec2(-away.y, away.x);
      vec2 p = away * (position.y * 0.62 + 0.16) + side * position.x * 0.26;
      gl_Position = projectionMatrix * viewMatrix * vec4(aPlace.xyz + vec3(p.x, 0.022, p.y), 1.0);
    }`,
  fragmentShader: /* glsl */ `${SAFE}
    precision highp float; in vec2 vQ; in float vDark; out vec4 outColor;
    void main() { float a = 0.62 * vDark * (1.0 - smoothstep(0.1, 1.0, length(vQ))); if (a < 0.004) discard; outColor = vec4(0.0, 0.0, 0.0, a); }`,
});

/* ------------------------------------------------------------ the flock far away */

/** Birds far out over the sea: hardly more than their wings. */
const FAR = 13;
function flock() {
  const g = new InstancedBufferGeometry();
  // Body as a thin diamond, then two wings of two pieces each.
  const pos = [0, 0, 0.36, 0.06, 0, 0, -0.06, 0, 0, 0, 0, -0.42];
  const info = [0, 0, 0, 0];
  const idx = [0, 1, 2, 1, 3, 2];
  for (const side of [-1, 1]) {
    const a = pos.length / 3;
    pos.push(side * 0.04, 0, 0.15, side * 0.04, 0, -0.10, side * 0.46, 0, 0.21, side * 0.46, 0, -0.01, side * 1.02, 0, -0.04);
    info.push(0, 0, 0.45, 0.45, 1);
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 2, a + 3, a + 4);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aOut', new BufferAttribute(new Float32Array(info), 1));
  g.setIndex(idx);
  const seat = new Float32Array(FAR * 4);
  for (let i = 0; i < FAR; i++) {
    // A loose wedge: one ahead, the others to both sides behind.
    const row = floor((i + 1) / 2);
    const side = i % 2 ? 1 : -1;
    seat.set([side * row * 2.3 + sin(i * 5.1) * 0.7, sin(i * 2.7) * 0.8, -row * 2.5 + sin(i * 3.3) * 0.9, i * 1.7], i * 4);
  }
  g.setAttribute('aSeat', new InstancedBufferAttribute(seat, 4));
  g.instanceCount = FAR;
  const own = uniforms({ uLead: { value: new Vector3() }, uWay: { value: 0 }, uShown: { value: 0 } });
  const mesh = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, transparent: true, depthWrite: false, uniforms: own,
    vertexShader: /* glsl */ `${SAFE}
      uniform float uTime; uniform vec3 uLead; uniform float uWay;
      in float aOut; in vec4 aSeat; out vec3 vWorld;
      void main() {
        /* A few strokes, and then they glide. */
        float t = uTime * 1.0 + aSeat.w, stroke = smoothstep(-0.35, 0.25, sin(t * 0.8));
        float a = mix(0.16, 0.62 * sin(t * 9.0) + 0.12, stroke);
        vec3 p = position;
        float r = abs(p.x), bend = a - 0.55 * max(0.0, aOut - 0.45) * (0.4 + cos(t * 9.0) * stroke);
        p.y += r * sin(bend); p.x *= cos(bend);
        p *= 1.55; p += aSeat.xyz * 1.35 + 0.5 * vec3(sin(t * 0.5), 0.6 * sin(t * 0.37), cos(t * 0.43));
        float c = cos(uWay), s = sin(uWay);
        vWorld = uLead + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      uniform float uShown; in vec3 vWorld; out vec4 outColor;
      void main() {
        vec3 c = mix(applyFog(vec3(0.055, 0.060, 0.080), vWorld, cameraPosition), vec3(0.055, 0.060, 0.080), 0.72);
        outColor = vec4(develop(c, vWorld), uShown);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return { mesh, own };
}

/* ------------------------------------------------------------ their mornings */

interface Bird {
  state: 'away' | 'in' | 'down' | 'out';
  /** Seconds in this state, and how many it lasts. */
  t: number;
  long: number;
  p: Vector3;
  heading: number;
  from: Vector3;
  home: Vector3;
  goal: Vector3 | null;
  /** How far it may stroll from where it came down. */
  range: number;
  wait: number;
  step: number;
  bob: number;
  peck: number;
  open: number;
  pitch: number;
  flap: number;
  tone: number;
}
const TONES = [0.1, 0.9, 0.3, 0.6, 0.2, 0.15];
const v = new Vector3();

/**
 * The morning has birds: some fly past far out over the sea, and pigeons come
 * down to the plaza, walk about, and fly up when somebody runs at them.
 */
export class Birds {
  group = new Group();
  private birds: Bird[] = [];
  private mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private place: InstancedBufferAttribute;
  private pose: InstancedBufferAttribute;
  private lean: InstancedBufferAttribute;
  private far = flock();
  /** The flight past: seconds since it began, or until the next one when negative. */
  private pass = -24;
  private path = { from: new Vector3(), way: 0 };
  private greeted = false;
  private since = 0;
  private cooing = 9;
  /** When wings were last heard coming down. */
  private heard = -99;

  constructor(private s: Stage) {
    const count = s.quality.mobile ? 4 : 6;
    for (let i = 0; i < count; i++) {
      this.birds.push({
        state: 'away', t: 0, long: 4 + i * 0.7, p: new Vector3(0, -50, 0), heading: 0, from: new Vector3(), home: new Vector3(), goal: null, range: 2.4, wait: 0, step: 0, bob: 0, peck: 0, open: 1,
        pitch: 0, flap: 0, tone: TONES[i],
      });
    }
    const g = shape();
    const live = () => new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    [this.place, this.pose, this.lean] = [live(), live(), live()];
    const flat = new InstancedBufferGeometry();
    const plane: BufferGeometry = new PlaneGeometry(1, 1);
    flat.setIndex(plane.index);
    flat.setAttribute('position', plane.attributes.position);
    for (const q of [g, flat]) {
      q.setAttribute('aPlace', this.place);
      q.setAttribute('aLean', this.lean);
      q.instanceCount = count;
    }
    g.setAttribute('aPose', this.pose);
    this.mesh = new Mesh(g, feathers());
    const shade = new Mesh(flat, shades());
    shade.renderOrder = 4;
    for (const m of [this.mesh, shade]) m.frustumCulled = false;
    this.group.add(this.mesh, shade, this.far.mesh);
    s.engine.notMirrored.push(shade);
    s.engine.scene.add(this.group);
    s.sound.preload('wings', 'takeoff', 'coo');
    s.onFrame.push((dt) => this.update(dt));
    this.write();
  }

  /** The first morning: they come into the last picture of the finale. */
  greet() {
    this.greeted = true;
    this.fly(new Vector3(-46, 27, 92), new Vector3(60, 34, 104));
    void this.s.sound.cue('wings', { gain: 0.42, echo: 0.3, when: this.s.sound.now + 1.9 });
    // Two on the bridge beside the visitor, the others on the plaza behind it: the first ones where a narrow screen sees them, too.
    const spots: [x: number, z: number, range: number][] = [[0.6, 11, 0.4], [2.5, 15.2, 1.1], [3.5, 16.2, 1.2], [-0.62, 7, 0.3], [1.7, 17.2, 1.2], [-2.8, 15.6, 1.6]];
    this.birds.forEach((b, i) => {
      const [x, z, range] = spots[i];
      this.come(b, x, z, range, 3.4 + i * 0.5, new Vector3(-20 + i * 2.5, 11 + (i % 3) * 1.4, 34 + i * 2));
    });
  }

  private fly(from: Vector3, to: Vector3) {
    this.pass = 0;
    this.path.from.copy(from);
    this.path.way = atan2(to.x - from.x, to.z - from.z);
  }

  private floor(x: number, z: number) {
    return this.s.ground.height(x, z, PLAZA.y + 0.3, 0.4, 0.5)?.y ?? null;
  }

  private come(b: Bird, x: number, z: number, range: number, long: number, from: Vector3) {
    Object.assign(b, { state: 'in', t: 0, long, range, goal: null, wait: 0.8 + random() * 1.6, peck: 0 });
    b.home.set(x, this.floor(x, z) ?? PLAZA.y, z);
    b.from.copy(from);
    b.p.copy(from);
    b.heading = atan2(x - from.x, z - from.z);
  }

  /** Somewhere on the plaza, not too near to the visitor. */
  private alight(b: Bird) {
    const { player } = this.s;
    for (let n = 0; n < 12; n++) {
      const a = random() * PI * 2;
      const r = mix(15.5, 23, random());
      const [x, z] = [sin(a) * r, cos(a) * r];
      const away = hypot(x - player.x, z - player.z);
      if (away < 5 || away > 17 || this.floor(x, z) === null) continue;
      const w = random() * PI * 2;
      this.come(b, x, z, 2.4, 3.2 + random() * 1.4, v.set(x + sin(w) * 26, 12 + random() * 5, z + cos(w) * 26).clone());
      return true;
    }
    return false;
  }

  private flee(b: Bird, x: number, z: number) {
    const a = atan2(b.p.x - x, b.p.z - z) + (random() - 0.5) * 0.9;
    b.state = 'out';
    b.t = 0;
    b.long = 3.6;
    b.peck = 0;
    b.home.copy(b.p);
    b.from.set(b.p.x + sin(a) * 30, 14 + random() * 5, b.p.z + cos(a) * 30);
  }

  private update(dt: number) {
    const { s } = this;
    this.group.visible = !s.arena && !s.realm && (s.save.done || this.greeted);
    if (!this.group.visible) return;
    const { player } = s;
    const mine = s.walking && !s.director.playing;
    if (mine) this.since += dt;
    const onPlaza = hypot(player.x, player.z) < 34;
    const pup = s.companion?.group.visible ? s.companion.group.position : null;
    let up = 0;
    for (const b of this.birds) {
      b.t += dt;
      if (b.state === 'away') {
        if (mine && onPlaza && this.since > 3.5 && b.t > b.long && this.alight(b) && s.time - this.heard > 12) {
          this.heard = s.time;
          s.sound.play('wings', { gain: 0.3, at: b.home, reach: 9, echo: 0.4, when: s.sound.now + 1.2 });
        }
        continue;
      }
      if (b.state === 'down') {
        const threat = mine && hypot(player.x - b.p.x, player.z - b.p.z) < (player.speed > 4 ? 3.4 : player.speed > 0.5 ? 1.7 : 0.7) ? player : pup && hypot(pup.x - b.p.x, pup.z - b.p.z) < 1.1 ? pup : null;
        if (threat || (!onPlaza && b.t > 20)) {
          this.flee(b, (threat ?? player).x, (threat ?? player).z);
          up++;
        } else this.stroll(b, dt);
      }
      if (b.state !== 'down') this.travel(b, dt);
    }
    if (up) s.sound.play('takeoff', { gain: 0.5, rate: 0.95 + random() * 0.1, at: this.birds.find((b) => b.state === 'out')!.home, reach: 9, echo: 0.4 });
    const calm = this.birds.find((b) => b.state === 'down');
    if (calm && mine && (this.cooing -= dt) < 0) {
      this.cooing = 14 + random() * 16;
      s.sound.play('coo', { gain: 0.32, rate: 0.96 + random() * 0.08, at: calm.p, reach: 6, echo: 0.3 });
    }
    this.write();
    this.overhead(dt, mine);
  }

  /** Through the air, in a curve that ends in a flare over the landing place. */
  private travel(b: Bird, dt: number) {
    const k = clamp(b.t / b.long);
    const was = v.copy(b.p);
    const [ground, air] = [b.home, b.from];
    if (b.state === 'in') {
      const e = 1 - (1 - k) ** 1.9;
      b.p.set(mix(air.x, ground.x, e), 0, mix(air.z, ground.z, e));
      b.p.y = ground.y + (air.y - ground.y) * (1 - ease(k)) ** 1.25;
      const flare = clamp((k - 0.70) / 0.2) * clamp((1 - k) / 0.08);
      b.pitch += (0.75 * flare - b.pitch) * (1 - exp(-dt * 9));
      b.peck = clamp((k - 0.8) / 0.15);
      b.open = 1;
    } else {
      const e = k ** 1.55;
      b.p.set(mix(ground.x, air.x, e), ground.y + (air.y - ground.y) * k ** 1.15, mix(ground.z, air.z, e));
      b.open = min(1, b.open + dt * 9);
      b.pitch += ((k < 0.4 ? 0.5 : 0.12) - b.pitch) * (1 - exp(-dt * 7));
      b.peck = 0;
    }
    const [dx, dz] = [b.p.x - was.x, b.p.z - was.z];
    if (hypot(dx, dz) > 1e-4) b.heading += atan2(sin(atan2(dx, dz) - b.heading), cos(atan2(dx, dz) - b.heading)) * (1 - exp(-dt * 8));
    // Quick strokes near the ground, and a glide in between far from it.
    const effort = b.state === 'out' ? 1 : k > 0.62 ? 1 : 0.35 + 0.65 * clamp(sin(b.t * 4.4 + b.tone * 9) * 2);
    b.step += dt * (b.state === 'out' ? 50 : k > 0.62 ? 46 : 34);
    b.flap = 0.18 + sin(b.step) * 0.95 * effort;
    b.bob *= exp(-dt * 8);
    if (k < 1) return;
    b.t = 0;
    if (b.state === 'in') {
      b.state = 'down';
      b.p.copy(ground);
      b.pitch = 0;
      b.peck = 0;
    } else {
      b.state = 'away';
      b.long = 9 + random() * 14;
      b.p.y = -50;
    }
  }

  private stroll(b: Bird, dt: number) {
    b.open = max(0, b.open - dt * 4.5);
    b.pitch *= exp(-dt * 8);
    b.flap += (0.1 - b.flap) * (1 - exp(-dt * 12));
    const pick = b.wait > 0 && !b.goal && b.tone * 7 + floor(b.t * 0.9 + b.tone * 5) * 1.7;
    // Now and then it finds something between the stones.
    const down = pick && sin(pick * 12.9) > 0.1 ? clamp(sin((b.t * 0.9 + b.tone * 5) * PI * 4) * 1.6) : 0;
    b.peck += (down - b.peck) * (1 - exp(-dt * 14));
    if (b.goal) {
      const [dx, dz] = [b.goal.x - b.p.x, b.goal.z - b.p.z];
      const far = hypot(dx, dz);
      const off = atan2(sin(atan2(dx, dz) - b.heading), cos(atan2(dx, dz) - b.heading));
      b.heading += clamp(off, -dt * 4.5, dt * 4.5);
      const speed = 0.34 * clamp(1.3 - abs(off));
      b.p.x += sin(b.heading) * speed * dt;
      b.p.z += cos(b.heading) * speed * dt;
      b.p.y += ((this.floor(b.p.x, b.p.z) ?? b.p.y) - b.p.y) * (1 - exp(-dt * 12));
      b.step += dt * speed * 34;
      // The head stays where it is while the body walks on, then it is thrust forwards.
      const beat = ((b.step / PI) % 1 + 1) % 1;
      b.bob = beat < 0.3 ? mix(-0.017, 0.020, beat / 0.3) : mix(0.020, -0.017, (beat - 0.3) / 0.7);
      if (far < 0.08 || b.t > 14 + b.tone * 5) {
        b.goal = null;
        b.t = 0;
        b.wait = 1 + random() * 3.2;
      }
      return;
    }
    b.bob *= exp(-dt * 6);
    // Standing on both feet.
    b.step += (Math.round(b.step / PI) * PI - b.step) * (1 - exp(-dt * 10));
    if ((b.wait -= dt) > 0) return;
    for (let n = 0; n < 6; n++) {
      const [a, r] = [random() * PI * 2, b.range * (0.35 + 0.65 * random())];
      const [x, z] = [b.home.x + sin(a) * r, b.home.z + cos(a) * r];
      // The whole way has to lie on the stones.
      if ([0.25, 0.5, 0.75, 1, 1.12].every((k) => this.floor(mix(b.p.x, x, k), mix(b.p.z, z, k)) !== null)) {
        b.goal = new Vector3(x, 0, z);
        b.t = 0;
        break;
      }
    }
    b.wait = 0.5;
  }

  /** The ones far out. */
  private overhead(dt: number, mine: boolean) {
    const { far, path } = this;
    if (this.pass < 0) {
      if (mine || this.greeted) this.pass += dt;
      far.mesh.visible = false;
      if (this.pass < 0) return;
      const { player } = this.s;
      const a = this.s.rig.yaw + (random() - 0.5) * 0.8;
      const [cx, cz] = [player.x - sin(a) * 95, player.z - cos(a) * 95];
      const side = random() < 0.5 ? 1 : -1;
      this.fly(v.set(cx + cos(a) * 62 * side, 26 + random() * 12, cz - sin(a) * 62 * side).clone(), new Vector3(cx - cos(a) * 62 * side, 30, cz + sin(a) * 62 * side));
    }
    this.pass += dt;
    const LONG = 21;
    const d = this.pass * 6.2;
    far.mesh.visible = true;
    far.own.uLead.value.set(path.from.x + sin(path.way) * d, path.from.y + 1.6 * sin(this.pass * 0.4), path.from.z + cos(path.way) * d);
    far.own.uWay.value = path.way;
    far.own.uShown.value = 0.9 * clamp(this.pass / 2) * clamp((LONG - this.pass) / 3);
    if (this.pass > LONG) this.pass = -(38 + random() * 40);
  }

  private write() {
    this.birds.forEach((b, i) => {
      this.place.setXYZW(i, b.p.x, b.p.y, b.p.z, b.heading);
      this.pose.setXYZW(i, b.open, b.flap, b.bob, b.step);
      const low = b.state === 'down' ? 1 : b.state === 'away' ? 0 : clamp(1 - (b.p.y - b.home.y) / 0.7);
      // Pecking bows the whole bird; in the air the same number lowers the legs.
      this.lean.setXYZW(i, b.state === 'down' ? -1.02 * b.peck : b.pitch, b.peck, b.tone, low);
    });
    for (const a of [this.place, this.pose, this.lean]) a.needsUpdate = true;
  }
}
