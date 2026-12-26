import {
  AdditiveBlending, CatmullRomCurve3, CircleGeometry, Color, GLSL3, Group, LatheGeometry, Matrix4, Mesh, ShaderMaterial, Vector2, Vector3,
} from 'three';
import type { View } from '../core/rig';
import { clamp, ease, easeInOut, mix } from '../core/director';
import { gpu, off, rule } from '../core/gpu';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { Gentle } from '../face/gentle';
import type { Finale } from '../face/scene';
import type { Stage } from '../stage';
import type { Lang } from '../ui/text';
import { drawSeal } from '../ui/seal';
import { looseStone } from '../world/loose';
import { RING, TABLE } from '../world/plan';
import { arc } from '../world/ring';
import { createModel } from '../world/stone';
import { Strand, thread } from '../world/thread';
import { Work } from './work';

/** One metre of the museum on the table, and how much its heights are drawn out. */
const SMALL = 1.46 / 118;
const TALL = 1.4;
const SEA = TABLE.y + 0.012;
/** Longest the thread may rise above the table. */
const REACH = 1.45;
const MOST = 4200;
/** Second of the finale at which the face comes back. */
const FACE = 60;

/**
 * The seventh work: whoever is walking here.
 *
 * On the table stands the museum itself, and over it the path of the visitor,
 * a world line whose height is time. When the six others are awake the same
 * line lights up at full size, closes the ring, and lets the day begin.
 */
export class Ato extends Work {
  readonly k = 0;
  firm = true;
  pace = 3;
  framing = { distance: 6.4, pitch: 0.16, rise: 1.7, fov: 44 };
  private model: ReturnType<typeof createModel>;
  private rings: { mesh: Mesh; k: number }[] = [];
  private stones = looseStone({ lines: true, tone: 1.7 });
  private table = new Group();
  private path = new Strand(MOST);
  private line = thread(this.path);
  private trail = thread(this.path);
  /** The same path at full size, on the floors it was walked on. */
  private ground = thread(this.path);
  private knotAt = new Strand(8);
  private knots = thread(this.knotAt);
  private plumbAt = new Strand(1);
  private plumb = thread(this.plumbAt);
  private small: Mesh;
  private seventh: Mesh<ReturnType<typeof arc>, ShaderMaterial>;
  private grown = uniforms({ uGrown: { value: 0 }, uLight: { value: 1 } });
  /** Height of the floor under every point of the path. */
  private floor: number[] = [];
  private seen = 0;
  /** The moment being looked at, 0 to 1. */
  private moment = 1;
  private held = false;
  private offered = false;
  private lastPoint = 0;
  /** The face that returns in the finale, once it has arrived. */
  private portrait: Finale | null = null;
  /** Whoever comes to the table now sees the face. */
  get ready() {
    return !!this.portrait;
  }
  private asked = false;
  private view: View = { eye: new Vector3(), at: new Vector3(), fov: 42 };
  private bearing = NaN;
  private closing = false;

  constructor(s: Stage, private lang: Lang) {
    super(s);
    this.model = createModel(s.stone);
    this.model.uniforms.uSeat.value.set(0, SEA, 0, SMALL);
    this.model.uniforms.uTall.value = TALL;

    // Black water inside the rim of the table.
    const water = new Mesh(new CircleGeometry(TABLE.r - 0.05, 72).rotateX(-Math.PI / 2), new ShaderMaterial({
      glslVersion: GLSL3, uniforms: uniforms({}),
      vertexShader: /* glsl */ `${SAFE}
        out vec3 vWorld;
        void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld; out vec4 outColor;
        void main() {
          vec3 V = unit(cameraPosition - vWorld);
          float f = 0.03 + 0.97 * pow(1.0 - sat(V.y), 5.0);
          vec3 c = atmosphere(reflect(-V, vec3(0.0, 1.0, 0.0))) * f + vec3(0.010, 0.012, 0.015);
          vec3 l = uLamp - vWorld;
          float s = pow(sat(dot(reflect(-V, vec3(0.0, 1.0, 0.0)), unit(l))), 420.0);
          c += uLampColor * uLampPower * s * 0.9;
          outColor = vec4(develop(c, vWorld), 1.0);
        }`,
    }));
    water.position.y = SEA;

    for (const f of s.ring.fragments) {
      const mesh = new Mesh(f.mesh.geometry, this.stones.material);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      this.rings.push({ mesh, k: f.k });
      this.table.add(mesh);
    }
    this.stones.uniforms.uState.value.set(0, 0.5, 0, 0);

    // The visitor, as tall as a little finger.
    const outline = [[0, 0], [0.34, 0], [0.31, 0.3], [0.24, 0.9], [0.22, 1.15], [0.13, 1.32], [0.145, 1.5], [0.1, 1.68], [0, 1.76]].map(([x, y]) => new Vector2(x, y));
    this.small = new Mesh(new LatheGeometry(outline, 20), new ShaderMaterial({
      glslVersion: GLSL3, uniforms: uniforms({}),
      vertexShader: /* glsl */ `${SAFE}
        out vec3 vWorld, vN;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld, vN; out vec4 outColor;
        void main() {
          float f = sat(dot(unit(vN), unit(cameraPosition - vWorld)));
          outColor = vec4(develop(vec3(1.0, 0.42, 0.22) * (0.5 + 1.1 * f) + 0.10, vWorld), 1.0);
        }`,
    }));

    for (const t of [this.line, this.trail, this.knots, this.plumb]) this.table.add(t.mesh);
    this.table.add(this.model.mesh, water, this.small);
    this.trail.uniforms.uGlow.value = 0.32;
    this.trail.uniforms.uWidth.value = 0.004;
    this.line.uniforms.uWidth.value = 0.0062;
    this.line.uniforms.uLeast.value = 1.3;
    this.knots.uniforms.uWidth.value = 0.019;
    this.knots.uniforms.uLeast.value = 2.4;
    this.knots.uniforms.uInk.value = new Color(1, 0.86, 0.66);
    this.plumb.uniforms.uWidth.value = 0.002;
    this.plumb.uniforms.uGlow.value = 0.5;
    this.plumb.uniforms.uInk.value = new Color(1, 0.86, 0.7);
    this.plumbAt.add([0, 0, 0, 0], [0, 1, 0, 0]);
    this.ground.uniforms.uFit.value.set(1, 1, 0, 0.05);
    this.ground.uniforms.uWidth.value = 0.09;
    this.ground.uniforms.uLeast.value = 1.5;
    this.ground.uniforms.uHead.value = -10;
    this.ground.mesh.visible = false;

    // The seventh stone is made of the visitor's light.
    this.seventh = new Mesh(arc(0), new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: this.grown,
      vertexShader: /* glsl */ `${SAFE}
        out vec3 vWorld, vN, vAt;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = normal; vAt = position; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform float uGrown, uLight;
        in vec3 vWorld, vN, vAt; out vec4 outColor;
        void main() {
          float along = abs(angle(vAt.x, vAt.z)) / 0.4488;
          float n = texture(uNoise, vec2(angle(vAt.x, vAt.z) * 1.4, vAt.y * 0.08)).b;
          float k = smoothstep(along, along + 0.16, uGrown * 1.35 - 0.12 + (n - 0.5) * 0.25);
          float f = 1.0 - abs(dot(unit(vN), unit(cameraPosition - vWorld)));
          float strands = pow(sat(texture(uNoise, vec2(angle(vAt.x, vAt.z) * 0.35 + uTime * 0.004, vAt.y * 0.42 + length(vAt.xz) * 0.2)).b), 3.0);
          vec3 c = vec3(1.0, 0.40, 0.20) * (0.16 + 0.75 * f * f + 1.5 * strands) * k;
          c += vec3(1.0, 0.86, 0.7) * exp(-abs(uGrown * 1.35 - 0.05 - along) * 14.0) * step(uGrown, 0.99) * step(0.01, uGrown) * 1.6;
          outColor = vec4(develop(c, vWorld) * uLight * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    this.seventh.position.y = RING.y;
    this.seventh.frustumCulled = false;
    this.seventh.renderOrder = 8;
    this.seventh.visible = false;
    this.group.add(this.table, this.ground.mesh, this.seventh);
    if (s.save.done) this.finished();
  }

  /** How the world looks once the seventh has been given. */
  private finished() {
    this.awake = true;
    this.seventh.visible = true;
    this.grown.uGrown.value = 1;
    this.grown.uLight.value = 0.55;
    this.ground.mesh.visible = true;
    this.ground.uniforms.uHead.value = 1e9;
    this.ground.uniforms.uGlow.value = 0.05;
  }

  enter() {
    this.s.sound.preloadInstrument('glass', 'pluck');
    this.moment = 1;
  }
  leave() {
    this.bearing = NaN;
    this.held = false;
  }

  /** Follow the trace, looking up the floor under every new point. */
  private follow() {
    const { points } = this.s.trace;
    if (points.length < this.seen) {
      this.path.clear();
      this.floor = [];
      this.seen = 0;
    }
    for (let i = this.seen; i < points.length; i += 3) {
      const [x, z, t] = [points[i], points[i + 1], points[i + 2]];
      const n = i / 3;
      const before = n ? this.floor[n - 1] : 0.55;
      const y = this.s.ground.height(x, z, before + 0.3, 2.4, 3)?.y ?? before;
      this.floor.push(y);
      if (!n) continue;
      const [px, pz, pt] = [points[i - 3], points[i - 2], points[i - 1]];
      // Being carried by the plan is no walking: leave the thread open there.
      if (Math.hypot(x - px, z - pz) > 7) continue;
      this.path.add([px, before, pz, pt], [x, y, z, t]);
    }
    this.seen = points.length;
  }

  /** Where the visitor was at second t. */
  private at(t: number) {
    const { points } = this.s.trace;
    let a = 0;
    let b = points.length / 3 - 1;
    if (b < 0) return { x: 0, y: 0.55, z: 103, i: 0 };
    while (a < b) {
      const m = (a + b) >> 1;
      if (points[m * 3 + 2] < t) a = m + 1;
      else b = m;
    }
    const i = Math.max(1, a);
    const p = (i - 1) * 3;
    const q = Math.min(i, points.length / 3 - 1) * 3;
    const f = clamp((t - points[p + 2]) / Math.max(0.01, points[q + 2] - points[p + 2]));
    const far = Math.hypot(points[q] - points[p], points[q + 1] - points[p + 1]) > 7;
    return { x: mix(points[p], points[q], far ? 1 : f), y: mix(this.floor[p / 3], this.floor[q / 3], f), z: mix(points[p + 1], points[q + 1], far ? 1 : f), i };
  }

  private get length() {
    return Math.max(1, this.s.save.seconds);
  }
  /** Height of the thread's end above the little sea. */
  private get rise() {
    return REACH * (1 - Math.exp(-this.length / 420));
  }

  /** Height a point of the screen has in the upright plane through the axis. */
  private height(x: number, y: number, hold: boolean) {
    const { o, d } = this.s.ray(x, y);
    const n = new Vector3(o.x, 0, o.z).normalize();
    const t = -(n.x * o.x + n.z * o.z) / (n.x * d.x + n.z * d.z);
    if (!(t > 0)) return null;
    const p = o.addScaledVector(d, t);
    if (!hold && (Math.hypot(p.x, p.z) > TABLE.r + 0.15 || p.y < TABLE.y - 0.35 || p.y > SEA + this.rise + 0.35)) return null;
    return p.y;
  }
  claims(x: number, y: number) {
    return !this.closing && this.height(x, y, false) !== null;
  }

  outward(x: number, z: number): [number, number] {
    const r = Math.hypot(x, z) || 1;
    return [x / r, z / r];
  }

  update(dt: number, here: boolean) {
    const { s } = this;
    const { player, input } = s;
    const r = Math.hypot(player.x, player.z);
    this.table.visible = r < 27 || s.director.playing;
    this.follow();
    const offer = this.awake && r < 15 && s.walking && !s.director.playing;
    if (offer !== this.offered) {
      this.offered = offer;
      s.ui.offerSeal(offer, () => void this.seal());
    }
    if (!this.table.visible) return;

    const total = this.length;
    const { rise } = this;
    this.line.uniforms.uFit.value.set(SMALL, SMALL * TALL, rise / total, SEA + 0.006);
    this.trail.uniforms.uFit.value.set(SMALL, SMALL * TALL, 0, SEA + 0.004);
    this.knots.uniforms.uFit.value.copy(this.line.uniforms.uFit.value);
    const seat = new Matrix4().makeScale(SMALL, SMALL * TALL, SMALL).setPosition(0, SEA, 0);
    for (const { mesh, k } of this.rings) {
      const f = s.ring.at(k);
      f.mesh.updateMatrixWorld();
      mesh.visible = f.t > 0;
      mesh.matrix.multiplyMatrices(seat, f.mesh.matrixWorld);
    }
    while (this.knotAt.count < s.save.when.length) {
      const t = s.save.when[this.knotAt.count];
      const p = this.at(t);
      this.knotAt.add([p.x, p.y, p.z, t], [p.x, p.y, p.z, t]);
    }

    // Left alone, the thread tells itself from the beginning; a hand holds it still.
    let touch: number | null = null;
    if (here && s.walking && !s.director.playing) {
      const b = Math.atan2(player.x, player.z);
      if (Number.isNaN(this.bearing)) this.bearing = b;
      this.bearing += Math.atan2(Math.sin(b - this.bearing), Math.cos(b - this.bearing)) * (1 - Math.exp(-dt * 1.7));
      if (r < 4.3) {
        const side = this.bearing + 0.56 * Math.min(1, s.engine.camera.aspect / 1.3);
        this.view.eye.set(Math.sin(side) * 4, SEA + 1.2 + rise * 0.28, Math.cos(side) * 4);
        this.view.at.set(0, SEA + 0.12 + rise * 0.42, 0);
        s.rig.view = this.view;
      }
      if (input.held) touch = this.height(input.held.x, input.held.y, true);
      if (!input.held && !input.touch && input.pointer.active) {
        const h = this.height(input.pointer.x, input.pointer.y, false);
        if (h !== null) s.lamp.target = this.beside(h);
      }
    }
    if (touch !== null) {
      const want = clamp((touch - SEA) / Math.max(0.05, rise));
      this.moment += (want - this.moment) * (1 - Math.exp(-dt * 12));
      this.held = true;
    } else if (!this.closing) {
      this.held = false;
      this.moment += dt / clamp(total / 16, 9, 34) * (input.action && here ? 2.6 : 1);
      if (this.moment > 1.12) this.moment = 0;
    }
    const t = clamp(this.moment) * total;
    const p = this.at(t);
    const [mx, mz] = [p.x * SMALL, p.z * SMALL];
    const floor = SEA + p.y * SMALL * TALL;
    const h = SEA + 0.006 + p.y * SMALL * TALL + (t / total) * rise;
    this.small.position.set(mx, floor, mz);
    this.small.scale.setScalar(SMALL * 3.4);
    this.plumbAt.put(0, [mx, floor, mz, 0], [mx, h, mz, 0]);
    this.line.uniforms.uHead.value = this.closing ? 1e9 : t + 0.01;
    if (this.held) {
      s.lamp.target = new Vector3(mx, h, mz);
      s.lamp.press = Math.min(1, s.lamp.press + dt * 6);
    }
    // Tiny footsteps, and a note wherever something woke.
    if (here && !this.closing && p.i !== this.lastPoint) {
      const step = Math.abs(p.i - this.lastPoint);
      const at = { x: mx, y: floor, z: mz };
      if (step < 40 && (p.i % 3 === 0 || step > 2)) s.sound.play(`stone${1 + (p.i % 8)}`, { gain: 0.10, rate: 1.7 + (p.i % 5) * 0.05, at, reach: 5, echo: 0.6 });
      s.save.when.forEach((w, n) => {
        const j = this.at(w).i;
        if ((j - this.lastPoint) * (j - p.i) < 0 || j === p.i) s.sound.note('glass', [74, 77, 81, 82, 86, 89][n], { gain: 0.3, at, reach: 7, echo: 1.2 });
      });
      this.lastPoint = p.i;
    }

    // While the visitor walks to the table, the face is already on its way; never behind the door, or a device
    // that cannot bear it could not even be opened again.
    if (!this.asked && s.walking && !this.awake && s.save.awake.length === 6 && !s.director.playing) {
      this.asked = true;
      const ending = s.ending();
      s.watch?.facts({ finale: ending });
      if (off.has('face') || ending === 'still') this.portrait = null;
      else if (ending === 'portrait') {
        s.step('finale:portrait:load');
        void import('../face/portrait').then((m) => m.Portrait.load(s, undefined, rule.common ? (what) => s.step(`finale:portrait:${what}`) : undefined)).then((p) => {
          if (this.awake) this.release(p);
          else this.portrait = p;
          if (!s.director.playing) s.step('finale:portrait:ready');
        }).catch((e) => console.warn(e));
      } else this.portrait = new Gentle(s);
    }
    if (here && !this.awake && !this.closing && s.save.awake.length === 6 && r < 3.2 && s.walking && !s.director.playing) void (s.ending() === 'still' ? this.pictures() : this.finale());
  }

  /** The lamp waits beside the thread at the height it is pointed to. */
  private beside(h: number) {
    const e = this.s.rig.eye;
    const l = Math.hypot(e.x, e.z) || 1;
    return new Vector3((e.x / l) * 0.5, h, (e.z / l) * 0.5);
  }

  private release(face: Finale) {
    face.leave(off.has('release'));
  }

  /** The night ends in pictures: nothing is drawn meanwhile. */
  private async pictures() {
    const { s } = this;
    this.closing = true;
    s.input.release();
    s.persist();
    s.watch?.facts({ finale: 'still' });
    await s.director.scene(async () => {
      s.ui.label(null);
      const { still } = await import('../ui/still');
      await still({
        text: s.text, ui: s.ui, score: s.score, sound: s.sound, director: s.director, points: s.trace.points, calm: s.settings.calm,
        dark: () => (s.engine.resting = true),
        light: () => {
          s.player.place(0, 8.2, 0, 1.2);
          s.figure.perch(s.player, s.lamp.pos);
          this.morning();
          s.engine.fade = 1;
          s.engine.resting = false;
          void s.flock();
        },
      });
      this.told();
    });
    this.closing = false;
    s.persist();
  }
  /** The world as the finale leaves it. */
  private morning() {
    const { s } = this;
    s.dawn(1);
    s.ringLight = 0;
    s.ui.day(true);
    s.score.day();
    s.rig.snap(s.player, Math.PI);
    s.rig.view = null;
    this.finished();
    s.save.done = true;
  }
  private told() {
    const { s } = this;
    const { steps, seconds } = s.save;
    s.ui.say(s.text.record(steps, Math.round(s.walked), Math.max(1, Math.round(seconds / 60))), 9);
  }

  /** The night ends. */
  private async finale() {
    const { s } = this;
    this.closing = true;
    s.input.release();
    // Whatever happens now, the walk that led here is kept.
    s.persist();
    s.watch?.risk(true);
    s.step('finale:begin');
    if (!gpu.half) for (const w of s.works) w.giveBack?.();
    await s.director.scene(async () => {
      const { ui, text } = s;
      ui.label(null);
      ui.quiet(true);
      ui.skippable(true);
      const total = this.length;
      s.score.finale();
      const eye = s.rig.eye.clone();
      const at = s.rig.at.clone();
      const keys: Key[] = [
        [0, eye, at, 42],
        [7, new Vector3(1.9, 4.3, 3.9), new Vector3(0, 2.8, 0), 42],
        [15, new Vector3(3, 36, 9), new Vector3(0, 0, 0), 46],
        [26, new Vector3(0, 262, 12), new Vector3(0, 0, -1), 46],
        [31, new Vector3(0, 266, 10), new Vector3(0, 0, -1), 46],
        [40, new Vector3(-13, 49, -50), new Vector3(0, 6, 34), 46],
        [53, new Vector3(-9, 37, -37), new Vector3(0, 7, 50), 46],
        [59, new Vector3(-2, 19.5, -13), new Vector3(0, 6, 40), 46],
        [66, new Vector3(1.75, 2.95, 0.9), new Vector3(-0.2, 4.1, 30), 45],
        [86, new Vector3(1.6, 2.85, 1.9), new Vector3(-0.1, 4.3, 30), 43],
      ];
      const flight = s.settings.calm ? stills(keys, [[0, 0], [8, 1], [13, 2], [20, 3], [36, 5], [50, 6], [61, 8]]) : fly(keys);
      const view = { eye: eye.clone(), at: at.clone(), fov: 42 };
      const { ground, grown } = this;
      ground.mesh.visible = true;
      // Whether there is a face is decided in the dark before it: a late one leaves the flight as it is.
      let face: Finale | null = null;
      const cue = new Set<number>();
      const once = (n: number, now: number, fn: () => void) => {
        if (now >= n && !cue.has(n)) {
          cue.add(n);
          fn();
        }
      };
      const LENGTH = 86;
      // With little to spare, what the morning needs comes one after another, and long before it is seen.
      const [veil, wings] = gpu.half ? [50, 50.1] : [27, 43];
      let drawn = 0;
      const { from } = rule;
      await s.director.to(LENGTH - from, (q) => {
        const t = mix(from, LENGTH, q);
        // The gentle one has no other face than the one that is put on in the air.
        if (t < FACE - 1.2) face = this.portrait instanceof Gentle && !s.figure.faced ? null : this.portrait;
        s.dawn(off.has('sun') ? 0 : clamp((t - 30) / 38));
        const back = FACE + (face?.length ?? 0);
        if (face && t >= FACE && t < back) {
          if (!drawn) s.step('finale:face:first');
          s.engine.fade = face.play(t - FACE, view);
          if (++drawn === 5) s.step('finale:face:drawn');
          for (const [n, name] of [[4, 'dawn'], [8, 'open'], [12, 'smile']] as const) once(FACE + n, t, () => s.step(`finale:face:${name}`));
        }
        else {
          s.engine.fade = flight(t, view) * (face ? ease(clamp(Math.max(FACE - 0.1 - t, t - back))) : 1);
          if (t >= back && this.portrait) {
            s.step('finale:release');
            this.release(this.portrait);
            this.portrait = null;
            s.step('finale:back');
          }
        }
        s.rig.view = view;
        s.rig.cut();
        this.moment = clamp(t / 6);
        // The same path, now at full size.
        ground.uniforms.uHead.value = ease(clamp((t - 9) / 17)) * (total + 2);
        ground.uniforms.uGlow.value = mix(1.25, 0.05, ease(clamp((t - 40) / 14)));
        const ring = clamp((t - 24) / 6);
        this.seventh.visible = t > 24;
        grown.uGrown.value = ease(ring);
        grown.uLight.value = mix(1.5, 0.55, ease(clamp((t - 40) / 16)));
        s.ringLight = ease(clamp((t - 24) / 6)) * (1 - 0.7 * clamp((t - 42) / 10));
        once(1.5, t, () => ui.say(text.finale, 5));
        once(20, t, () => {
          s.player.place(0, 8.2, 0, 1.2);
          s.figure.perch(s.player, s.lamp.pos);
        });
        once(29.5, t, () => s.sound.play('lock', { gain: 0.55, bus: 'music' }));
        once(47, t, () => ui.day(true));
        // From up here nobody sees it being put on.
        once(veil, t, () => void s.unveil('finale:face'));
        once(wings, t, () => {
          s.step('finale:birds');
          void s.flock();
        });
        once(FACE - 2, t, () => s.step('finale:before-face'));
        once(75.4, t, () => void s.flock().then((b) => b?.greet()));
        // The music has just fallen silent.
        once(77.1, t, () => {
          void s.sound.cue('sparrows', { gain: 0.8, echo: 0.25 });
          ui.say(text.morning, 5);
        });
      });
      ui.skippable(false);
      ui.quiet(false);
      this.morning();
      this.told();
    });
    this.closing = false;
    s.persist();
    s.watch?.risk(false);
    s.step('walking');
  }

  private async seal() {
    const { s } = this;
    const poem = s.save.poem.length === 5 ? s.save.poem.map((i, j) => s.text.tanka[j][i]) : [];
    const url = await drawSeal({
      lang: this.lang, title: s.text.title, poem, points: s.trace.points, date: new Date(),
      record: s.text.record(s.save.steps, Math.round(s.walked), Math.max(1, Math.round(s.save.seconds / 60))),
      paw: !!s.save.pup,
    });
    if (url) s.ui.showSeal(url, 'mimei.png');
  }

  mirror(on: boolean) {
    this.table.visible = !on && Math.hypot(this.s.player.x, this.s.player.z) < 27;
  }
}

type Key = [second: number, eye: Vector3, at: Vector3, fov: number];
/** The same journey without the flight: pictures that follow each other through the dark. Returns the brightness. */
function stills(keys: Key[], cuts: [second: number, key: number][]) {
  return (t: number, view: View) => {
    const [, k] = [...cuts].reverse().find(([from]) => t >= from)!;
    view.eye.copy(keys[k][1]);
    view.at.copy(keys[k][2]);
    view.fov = keys[k][3];
    return Math.min(1, ...cuts.slice(1).map(([from]) => Math.abs(t - from) / 0.9));
  };
}

/** Smooth travel through the keys. */
function fly(keys: Key[]) {
  const eyes = new CatmullRomCurve3(keys.map((k) => k[1]), false, 'centripetal');
  const ats = new CatmullRomCurve3(keys.map((k) => k[2]), false, 'centripetal');
  const n = keys.length - 1;
  // Hermite interpolation of the parameter keeps the speed continuous at the keys.
  const slope = keys.map((_, i) => (i === 0 || i === n ? 0 : 2 / (keys[i + 1][0] - keys[i - 1][0])));
  // Rest at the top, so that the seal can be read.
  return (t: number, view: View) => {
    let i = 0;
    while (i < n - 1 && t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const u = clamp((t - keys[i][0]) / h);
    const [u2, u3] = [u * u, u * u * u];
    const w = (2 * u3 - 3 * u2 + 1) * i + (u3 - 2 * u2 + u) * h * slope[i] + (-2 * u3 + 3 * u2) * (i + 1) + (u3 - u2) * h * slope[i + 1];
    const k = clamp(w / n);
    eyes.getPoint(k, view.eye);
    ats.getPoint(k, view.at);
    view.fov = mix(keys[i][3], keys[i + 1][3], easeInOut(u));
    return 1;
  };
}
