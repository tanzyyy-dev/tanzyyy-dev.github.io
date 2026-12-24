import { Quaternion, Vector3 } from 'three';
import { clamp, ease, easeInOut, mix } from '../core/director';
import type { Stage } from '../stage';
import { ISLET } from '../world/plan';
import { Strand, thread } from '../world/thread';
import { ARENA, KNOTS } from './fight';
import { GLOW, type Glow } from './glow';
import type { Hunt } from './hunt';

/**
 * The dream of the small dog. It lies down where it once lay as a stone, and
 * is large again: the beast has eaten the stars this time, and every knot that
 * comes undone lets a part of them go home. In the end its stones follow them.
 */
const { sin, cos, PI, min, max, floor, random } = Math;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const ramp = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));

/** A schnauzer from the side: to the right and up, in lengths of its trunk's half. */
const NODES: [number, number][] = [
  [2.62, 1.52], [2.12, 2.02], [1.78, 2.62], [1.42, 1.92], [1.08, 1.38], [-0.1, 1.36], [-1.3, 1.30], [-1.72, 2.12], [-1.12, 0.52], [-1.55, -0.12], [-1.36, -0.82],
  [-0.62, 0.62], [0.55, 0.42], [1.12, 0.60], [1.10, -0.12], [1.22, -0.82], [2.34, 0.98], [1.62, 1.18],
];
const LINES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [6, 8], [8, 9], [9, 10], [8, 11], [11, 12], [12, 13], [13, 14], [14, 15], [13, 17], [17, 16], [16, 0],
];
/** Where on the plinth the dog lies. */
export const BED = { x: ISLET.x, y: ISLET.y + 0.5, z: ISLET.z + 0.86, heading: PI - 0.16 };
const SLEEP = 5.4;
const RISING = 6.2;
const HOWL = 2.6;
export const NIGHTFALL = SLEEP + RISING + HOWL;
const DAYBREAK = 15.5;
const WAKING = 6.4;

interface Loose { t: number; long: number; from: Vector3; way: Vector3; size: number }

/** The stars of the dream: in the belly, on their way home, and at last in a shape of their own. */
export class Stars {
  /** Part of the sky that is there, and the part that is on its way. */
  private share = 0;
  want = 0;
  /** What still lies in the belly. */
  held = 1;
  private loose: Loose[] = [];
  private strand = new Strand(LINES.length);
  private lines = thread(this.strand);
  nodes: Vector3[] = [];
  /** How far the shape is drawn. */
  drawn = 0;
  private lit: number[] = [];
  private whole: number;
  private dust = 1;

  constructor(private s: Stage) {
    this.whole = s.sky.stars.geometry.getAttribute('position').count;
    this.lines.mesh.visible = false;
    this.lines.uniforms.uWidth.value = 0.10;
    this.lines.uniforms.uLeast.value = 1.2;
    this.lines.uniforms.uInk.value.setRGB(0.80, 0.90, 1);
    s.engine.scene.add(this.lines.mesh);
  }

  begin() {
    this.share = this.want = this.drawn = 0;
    // Motes in the lamplight would pass for stars.
    this.dust = this.s.dust.uniforms.uAmount.value;
    this.s.dust.uniforms.uAmount.value = 0;
    this.held = 1;
    this.loose = [];
    this.lit = NODES.map(() => 0);
    this.lines.mesh.visible = false;
    this.sky();
  }
  end() {
    this.share = 1;
    this.s.dust.uniforms.uAmount.value = this.dust;
    this.loose = [];
    this.lines.mesh.visible = false;
    this.sky();
  }
  private sky() {
    this.s.sky.stars.geometry.setDrawRange(0, floor(this.whole * this.share ** 1.5));
  }

  /** A knot has come undone at this place. */
  free(from: Vector3, knot: number) {
    this.want = (knot + 1) / KNOTS;
    this.held = 1 - this.want;
    for (let i = 0; i < 26; i++) {
      const a = random() * PI * 2;
      this.loose.push({ t: -0.03 * i, long: 2.6 + random() * 1.6, from: from.clone(), way: v(sin(a) * (14 + 40 * random()), 60 + 45 * random(), cos(a) * (14 + 40 * random())), size: 0.7 + 0.6 * random() });
    }
  }

  /** Hang the shape where these eyes are going to look for it. */
  place(eye: Vector3, middle: Vector3, wide: number) {
    const out = middle.clone().sub(eye).normalize();
    const right = v().crossVectors(out, v(0, 1)).normalize();
    const up = v().crossVectors(right, out);
    this.nodes = NODES.map(([x, y]) => middle.clone().addScaledVector(right, (x - 0.45) * wide).addScaledVector(up, (y - 0.9) * wide));
    this.strand.clear();
    LINES.forEach(([a, b], i) => this.strand.add([...this.nodes[a].toArray(), i], [...this.nodes[b].toArray(), i + 1]));
  }
  /** One of its stars has arrived. */
  arrive(i: number) {
    this.lit[i] = 1.8;
  }

  shine(glow: Glow, dt: number, belly: Vector3) {
    const { time } = this.s;
    this.share += (this.want - this.share) * (1 - Math.exp(-dt * 0.7));
    this.sky();
    // They go round in there like sparks in a lantern.
    const many = Math.round(30 * this.held);
    for (let i = 0; i < many; i++) {
      const [a, b] = [i * 2.4 + time * (0.35 + 0.03 * (i % 7)), i * 1.7 + time * 0.23];
      const r = 0.55 + 0.75 * ((i * 0.618) % 1);
      p0.set(belly.x + sin(a) * cos(b) * r, belly.y + sin(b) * r * 0.75, belly.z + cos(a) * cos(b) * r);
      glow.add(p0, 0.42 + 0.3 * ((i * 0.37) % 1), 0.55 + 0.35 * sin(time * 3 + i * 2), GLOW.star, i);
    }
    if (many) glow.add(belly, 4.6, 0.20 + 0.45 * this.held, GLOW.star, 0);
    for (const l of [...this.loose]) {
      l.t += dt;
      if (l.t < 0) continue;
      const u = l.t / l.long;
      if (u >= 1) {
        this.loose.splice(this.loose.indexOf(l), 1);
        continue;
      }
      p0.copy(l.from).addScaledVector(l.way, u * u * (1.2 - 0.2 * u));
      p0.x += 1.2 * sin(u * 9 + l.long * 20) * min(1, u * 5) * (1 - u);
      const far = p0.distanceTo(this.s.rig.eye);
      glow.add(p0, l.size * mix(1, max(1, far * 0.05), u), 1.2 * clamp(u * 12) * (1 - u ** 3), GLOW.star, l.long * 9);
    }
    if (!this.nodes.length) return;
    this.lines.mesh.visible = this.drawn > 0;
    this.lines.uniforms.uHead.value = this.drawn * (LINES.length + 1.5);
    this.lines.uniforms.uGlow.value = 0.42;
    this.lit.forEach((k, i) => {
      if (!k) return;
      this.lit[i] = k + (1 - k) * (1 - Math.exp(-dt * 1.6));
      glow.add(this.nodes[i], (i === 1 ? 6.4 : 4.4) * (0.8 + 0.2 * k), 1.1 * k * (0.86 + 0.14 * sin(time * 2.4 + i * 1.9)), GLOW.star, i);
    });
  }
}

/** From the islet into the dream. Ends with the beast on its feet and the visitor before it. */
export async function nightfall(h: Hunt) {
  const { s, pup } = h;
  const body = h.body!;
  const stars = h.stars!;
  const { view } = h;
  const words = s.text.dream;
  const shot = (ex: number, ey: number, ez: number, ax: number, ay: number, az: number, fov: number) => {
    view.eye.set(ex, ey, ez);
    view.at.set(ax, ay, az);
    view.fov = fov;
  };
  const cues = new Set<number>();
  let t = 0;
  const once = (at: number, fn: () => void) => {
    if (t >= at && !cues.has(at)) {
      cues.add(at);
      fn();
    }
  };
  const order = h.rising();
  const [bx, bz] = [ARENA.x, ARENA.z + 9];
  const jaws = v();
  const B = SLEEP;
  s.ui.say('', 0);
  h.islet.away = true;
  pup.held = { ...BED };
  pup.asleep = 0;
  pup.show(true);
  await s.director.to(NIGHTFALL, (q) => {
    t = q * NIGHTFALL;
    const E = B + RISING;
    s.engine.fade = clamp(t / 0.35) * clamp((B - t) / 0.7 + (t >= B ? 99 : 0)) * (t < B ? 1 : ramp(t, B + 0.1, B + 1)) * clamp(Math.abs(t - E) / 0.1);
    if (t < B) {
      // It turns to stone's old place, looks once more, and lays down its chin.
      const k = easeInOut(clamp(t / B));
      shot(BED.x + mix(0.85, 0.42, k), BED.y + mix(0.62, 0.36, k), BED.z - mix(2.3, 1.95, k), BED.x + 0.02, BED.y + mix(0.27, 0.15, k), BED.z - 0.2, mix(26, 19, k));
      pup.asleep = mix(0, 1, ramp(t, 0.9, 3.4));
      once(1.2, () => s.ui.say(words.begins, 3.6));
      once(2.2, () => h.cue('sigh', { gain: 0.6, rate: 1.25, at: BED, reach: 6, echo: 0.4 }));
      return;
    }
    once(B, () => {
      pup.show(false);
      h.asleep = true;
      stars.begin();
      s.stand(ARENA.x, ARENA.z - 9, 0, 0);
      h.settle(true);
      body.heading = PI;
      body.sun = 0;
      body.eyes = 0;
      body.fire = 0.2;
      body.group.visible = h.fx!.group.visible = true;
      for (const [n, i] of order.entries()) {
        const st = body.stones[i];
        const a = n * 2.4;
        st.from.set(bx + sin(a) * (3.4 + n * 0.26), -3.2, bz + cos(a) * (2.8 + n * 0.22));
        st.spun.setFromAxisAngle(v(sin(a * 3), cos(a), sin(a * 2)).normalize(), 2.4);
        st.join = -(n * 0.12) / 1.7;
      }
      h.cue('heap', { gain: 0.8, rate: 0.85, echo: 1 });
    });
    if (t < E) {
      const u = t - B;
      const k = easeInOut(clamp(u / RISING));
      shot(ARENA.x - mix(11, 5.5, k), mix(0.7, 1.5, k), mix(104, 108.5, k), ARENA.x, mix(2.6, 4.7, k), bz, 44);
      once(B + 1.2, () => s.ui.say(words.eaten, 3.4));
      once(B + 0.8, () => h.cue('rise', { gain: 0.45, rate: 0.84, echo: 0.8 }));
      for (const [n, i] of order.entries()) {
        const st = body.stones[i];
        const before = st.join;
        st.join = max(before, (u - 0.3 - n * 0.12) / 1.7);
        if (before < 0.12 && st.join >= 0.12) {
          s.sea.ring(st.from.x, st.from.z, 0.9);
          s.spray.burst({ x: st.from.x, y: 0.05, z: st.from.z }, { count: 46, out: 1.3, up: 5, wide: 0.8, size: 0.045, life: 1.5 });
        }
      }
      return;
    }
    // Eyes, and then its voice. The music begins with it.
    for (const st of body.stones) st.join = 1;
    const u = t - E;
    const k = easeInOut(clamp(u / HOWL));
    body.on('skull', 0, 0.35, 2, jaws);
    if (u < 0.9) shot(bx + 6.4 - 0.5 * u, 5.2, bz - 14.5, bx + 0.4, 7.3, bz - 4, 34);
    else shot(ARENA.x + mix(2.2, 1.1, k), mix(1.3, 2, k), mix(103.6, 103, k), ARENA.x, 5.2, bz, 45);
    body.eyes = ramp(u, 0.12, 0.35);
    body.fire = mix(0.2, 1, ramp(u, 0.12, 0.8));
    once(E + 0.12, () => {
      h.cue('ignite', { gain: 0.9, echo: 0.8 });
      h.cue('growl2', { gain: 0.8, echo: 0.6 });
    });
    once(E + 0.9, () => {
      h.cue('howl2', { gain: 1, rate: 0.94, echo: 1 });
      s.score.hunt(3);
      s.rig.shake = 0.1;
    });
    h.singing = ramp(u, 0.8, 1.1) * (1 - ramp(u, 2.2, 2.6));
  });
  h.asleep = true;
  pup.show(false);
  h.singing = 0;
  body.eyes = body.fire = 1;
}

/** The last stones become stars, and the dog wakes up on the plinth. Returns when the visitor may walk again. */
export async function daybreak(h: Hunt, seconds: number, blows: number) {
  const { s, pup } = h;
  const body = h.body!;
  const stars = h.stars!;
  const { view } = h;
  const words = s.text.dream;
  const { player } = s;
  const from = { eye: view.eye.clone(), at: view.at.clone(), fov: view.fov ?? 46 };
  const wide = v(body.x + 3.5, 1.5, body.z - 25);
  const half = Math.tan((s.engine.camera.fov * PI) / 360) * s.engine.camera.aspect;
  const stand = v(body.x + 1.75 + 12.5 * min(0.38, half * 0.55), 0, body.z - 12.5);
  // High over the sea behind it, and never wider than the picture.
  const middle = v(body.x + 1, 58, body.z + 92);
  stars.place(wide, middle, clamp(half * 24, 9, 17));
  const order = body.stones.map((_, i) => i).sort((a, b) => body.stones[b].goal.y - body.stones[a].goal.y);
  const rest = new Quaternion();
  const cues = new Set<number>();
  let t = 0;
  const once = (at: number, fn: () => void) => {
    if (t >= at && !cues.has(at)) {
      cues.add(at);
      fn();
    }
  };
  await s.director.to(DAYBREAK, (q) => {
    t = q * DAYBREAK;
    const k = easeInOut(clamp(t / 2.6));
    const up = easeInOut(clamp((t - 3.2) / 5));
    view.eye.lerpVectors(from.eye, wide, k);
    view.at.lerpVectors(from.at, p1.set(body.x, 5, body.z), k).lerp(p2.set(middle.x, middle.y * 0.80, middle.z), up);
    view.fov = mix(mix(from.fov, 44, k), 46, up);
    once(1.5, () => player.place(stand.x, stand.z, Math.atan2(body.x - stand.x, body.z - stand.z), 0));
    body.eyes = 1 - ramp(t, 1.6, 2.6);
    body.pale = ramp(t, 1.4, 3.2) * 0.8;
    body.fire = 0.45 * (1 - ramp(t, 2, 4));
    h.sitting(1 - ramp(t, 1.8, 2.6));
    order.forEach((i, n) => {
      const st = body.stones[i];
      const u = (t - 2.7 - n * 0.22) / 2.8;
      if (u < 0) return;
      if (st.join >= 1) {
        // A stone that joins goes from `from` to its place; this is the same way back.
        st.from.copy(stars.nodes[n % stars.nodes.length]);
        st.spun.copy(rest.setFromAxisAngle(v(sin(n), 1, cos(n)).normalize(), 2.6));
        s.spray.burst(st.p, { count: 16, out: 1.2, up: 1.6, wide: 0.5, size: 0.05, glow: 1, life: 1, weight: 0.3 });
        if (n % 3 === 0) h.cue(`touch${1 + (n / 3) % 3}`, { gain: 0.3, rate: 0.8 + 0.05 * n, echo: 1 });
      }
      st.join = min(0.999, 1 - clamp(u));
      if (u >= 1 && !cues.has(-n - 1)) {
        cues.add(-n - 1);
        stars.arrive(n % stars.nodes.length);
      }
      const p = st.p;
      if (u > 0.04 && u < 1) h.sparks.push({ x: p.x, y: p.y, z: p.z, size: 1.2 + 2.6 * u, power: 0.9 * clamp(u * 5) });
    });
    stars.drawn = clamp((t - 7.4) / 3.2);
    once(3.4, () => h.cue('release', { gain: 0.45, bus: 'music', echo: 0.7 }));
    once(9.4, () => s.ui.say(words.shape, 4));
    // Nobody is large any more.
    if (t > 9.4) body.group.visible = false;
    s.engine.fade = 1 - ramp(t, DAYBREAK - 1.1, DAYBREAK - 0.1);
  });

  // Morning, on the plinth.
  const old = s.save.dream;
  const best = !old || seconds < old.best;
  const fewer = !old || blows < old.blows;
  s.save.dream = { best: best ? seconds : old.best, blows: fewer ? blows : old.blows, runs: (old?.runs ?? 0) + 1 };
  h.home();
  s.ui.quiet(true);
  s.ui.skippable(true);
  s.stand(ISLET.x - 0.25, ISLET.z - 1.15, 0, ISLET.y);
  pup.held = { ...BED };
  pup.asleep = 1;
  pup.show(true);
  cues.clear();
  t = 0;
  await s.director.to(WAKING, (q) => {
    t = q * WAKING;
    const k = easeInOut(q);
    view.eye.set(BED.x + mix(0.42, 0.85, k), BED.y + mix(0.36, 0.62, k), BED.z - mix(1.95, 2.3, k));
    view.at.set(BED.x, BED.y + mix(0.15, 0.27, k), BED.z - 0.2);
    view.fov = mix(19, 26, k);
    s.rig.view = view;
    s.rig.cut();
    s.engine.fade = ramp(t, 0.1, 1.4) * (1 - ramp(t, WAKING - 0.35, WAKING));
    pup.asleep = 1 - ramp(t, 1.7, 2.6);
    once(1.2, () => s.ui.say(words.done(seconds, blows), 5));
    once(2.7, () => s.director.rate < 2 && pup.yap(0.45));
    once(3.7, () => {
      pup.held = null;
      pup.stay = true;
      pup.shake();
    });
  });
  pup.held = null;
  pup.asleep = 0;
  pup.join();
  pup.come();
  s.rig.view = null;
  s.rig.snap(player, PI);
  s.rig.cut();
  s.ui.quiet(false);
  s.ui.skippable(false);
  s.persist();
  s.ui.say(!old ? words.first : best ? words.better : fewer ? words.fewer : words.behind(seconds - old.best), 5);
  await s.fade(1, 0.6);
}
const [p0, p1, p2] = [v(), v(), v()];
