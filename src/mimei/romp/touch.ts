import { Vector3 } from 'three';
import { face, howl, lie, rest, roll, sit } from '../beast/acts';
import type { Body } from '../beast/body';
import type { Pup } from '../beast/pup';
import type { Ground } from '../body/drape';
import type { Grip } from '../body/limbs';
import type { Whole } from '../body/whole';
import { clamp, mix } from '../core/director';
import { smin } from '../world/carve';

/**
 * On her knees before the dog: her hands ask, and it answers. Everything here
 * is told in the visitor's own space (x her left hand, z ahead), and the paw
 * goes to where the hand really is.
 */
export type Wish = 'paw' | 'paws' | 'sit' | 'lie' | 'spin' | 'speak' | 'howl';
export const WISHES: Wish[] = ['paw', 'paws', 'sit', 'lie', 'spin', 'speak', 'howl'];
/** How long each takes, and from when on it is praised. */
const LONG: Record<Wish, number> = { paw: 3.3, paws: 3.3, sit: 2.2, lie: 2.2, spin: 2.5, speak: 1.9, howl: 3.4 };
const PRAISE = 1.9;
/** How far in front of her the middle of the dog is. */
export const APART = 0.66;
type News = 'yap' | 'howl' | 'stroke' | 'happy' | 'flop' | 'step' | 'done';

const { sin, cos, exp, max, min, PI } = Math;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const ramp = (t: number, a: number, b: number) => {
  const k = clamp((t - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const rate = (dt: number, r: number) => 1 - exp(-dt * r);

export class Touch {
  /** What the dog does by itself between two wishes. */
  base: 'sit' | 'lie' | 'belly' = 'sit';
  wish: { name: Wish; t: number } | null = null;
  /** Seconds of praise still to come. */
  private praise = 0;
  /** How much it likes this just now, and for how long it has been stroked. */
  joy = 0;
  stroked = 0;
  /** Where the finger is on the dog, in the world. */
  private spot: Vector3 | null = null;
  private skin = v(0, 1, 0);
  private last = v();
  private went = v(0, 0, 1);
  private lent: 0 | 1 = 1;
  private since = 0;
  private changed = 9;
  private rustle = 0;
  private pace = 0;
  /** Turned round itself: added to its heading. */
  spin = 0;
  private bark = 0;
  /** Where she kneels. */
  private at = { x: 0, y: 0, z: 0, heading: 0 };

  constructor(private pup: Pup, private whole: Whole, private news: (what: News, at: Vector3) => void) {}

  begin(at: { x: number; y: number; z: number; heading: number }, ground: Ground) {
    this.at = { ...at };
    this.base = 'sit';
    this.wish = this.spot = null;
    this.praise = this.joy = this.stroked = this.spin = 0;
    this.since = 0;
    this.whole.kneel(true, ground);
  }
  end() {
    this.wish = this.spot = null;
    this.praise = 0;
    for (const h of this.whole.limbs.hands) h.wish = null;
    this.whole.kneel(false);
  }

  /** Ask for something; what is going on is brought to its end first. */
  ask(name: Wish) {
    if (this.wish && this.wish.t < LONG[this.wish.name] - 0.5) return false;
    this.wish = { name, t: 0 };
    this.praise = 0;
    this.spot = null;
    if (this.base === 'belly') this.lay('lie');
    return true;
  }
  private lay(base: 'sit' | 'lie' | 'belly') {
    if (base === this.base) return;
    this.base = base;
    this.changed = 0;
    this.stroked = 0;
  }

  /* -------------------------------------------------------------- the hand */

  private own(p: Vector3, out = v()) {
    const { x, y, z, heading } = this.at;
    const [dx, dz] = [p.x - x, p.z - z];
    return out.set(dx * cos(heading) - dz * sin(heading), p.y - y, dx * sin(heading) + dz * cos(heading));
  }
  private world(p: Vector3, out = v()) {
    const { x, y, z, heading } = this.at;
    return out.set(x + p.x * cos(heading) + p.z * sin(heading), y + p.y, z - p.x * sin(heading) + p.z * cos(heading));
  }

  /** The dog as a few round forms: how far a place is from its hair. */
  private forms: { p: Vector3; r: number }[] = [];
  private measure() {
    const b = this.pup.body;
    const f = (name: 'skull' | 'neck' | 'chest' | 'hips' | 'jaw', x: number, y: number, z: number, r: number) => ({ p: b.on(name, x, y, z, v()), r: r * b.size });
    this.forms = [
      f('skull', 0, 0.40, 0.75, 1.02), f('skull', 0, 0.12, 1.5, 0.72), f('skull', 0, -0.05, 2.3, 0.60), f('jaw', 0, -0.35, 1.3, 0.55),
      f('neck', 0, 0.5, 0.05, 1.0), f('chest', 0, 0.05, 0.55, 1.35), f('chest', 0, 0.05, -0.6, 1.42), f('hips', 0, 0.1, 0.1, 1.32),
    ];
  }
  private away(p: Vector3) {
    let d = 9;
    for (const f of this.forms) d = smin(d, p.distanceTo(f.p) - f.r, 0.045);
    return d;
  }
  private facing(p: Vector3) {
    const e = 0.006;
    const q = v();
    const [x, y, z] = (['x', 'y', 'z'] as const).map((c) => this.away(q.copy(p).setComponent('xyz'.indexOf(c), p[c] + e)) - this.away(q.copy(p).setComponent('xyz'.indexOf(c), p[c] - e)));
    return v(x, y, z).normalize();
  }
  /** Where a line of sight meets the dog; while it is being stroked a miss by a hand's breadth still counts. */
  meet(o: Vector3, d: Vector3, give = 0.02): Vector3 | null {
    this.measure();
    const p = o.clone();
    let [best, t] = [9, 0];
    const near = p.clone();
    for (let i = 0; i < 60 && t < 12; i++) {
      const a = this.away(p);
      if (a < best) {
        best = a;
        near.copy(p);
      }
      if (a < 0.003) return p;
      t += max(0.004, a);
      p.copy(o).addScaledVector(d, t);
    }
    return best < give ? near.addScaledVector(this.facing(near), -best) : null;
  }
  /** A finger is on it, or has left it. */
  stroke(p: Vector3 | null) {
    if (p && this.wish) return;
    if (p && !this.spot) {
      this.last.copy(p);
      this.lent = this.own(p).x > 0.03 ? 0 : 1;
    }
    this.spot = p;
    if (p) this.praise = 0;
  }
  get stroking() {
    return !!this.spot;
  }

  /** The flat hand on the hair at this place. */
  private flat(p: Vector3, way: Vector3): Grip {
    const n = this.facing(p);
    this.skin.lerp(n, 0.35).normalize();
    const back = this.own(v().copy(this.skin).add(v(this.at.x, this.at.y, this.at.z)));
    // The hand lies along the stroke, and never points back at whoever it belongs to.
    const side = this.lent ? 1 : -1;
    const f = v(way.x * 0.6 + side * 0.5, way.y * 0.6, Math.abs(way.z) * 0.6 + 0.75);
    f.addScaledVector(back, -f.dot(back)).normalize();
    const at = this.own(p).addScaledVector(back, 0.004);
    // The right hand reckons in the glass.
    for (const q of [at, f, back]) q.x *= this.lent ? -1 : 1;
    return { at, fingers: f, back, curl: [0.16, 0.20, 0.22, 0.22, 0.24], spread: 0.35 };
  }

  update(dt: number) {
    const { limbs } = this.whole;
    const [left, right] = limbs.hands;
    this.since += dt;
    this.changed += dt;
    this.bark *= exp(-dt * 6);
    this.measure();
    for (const h of limbs.hands) {
      h.wish = null;
      h.quick = 6;
    }
    const w = this.wish;
    if (w) {
      const was = w.t;
      w.t += dt;
      this.gesture(w.name, w.t, was);
      if (w.t >= LONG[w.name]) {
        this.wish = null;
        this.spin = 0;
        this.praise = PRAISE;
        this.lent = 1;
        this.news('done', this.pup.body.mouth);
      }
    } else if (this.praise > 0) {
      // Well done: over the crown and down the neck.
      this.praise -= dt;
      const b = this.pup.body;
      const k = 0.5 + 0.5 * sin((PRAISE - this.praise) * 6.4 - 1.2);
      const p = b.on('skull', 0, 1.35, mix(1.2, -0.1, k), v());
      p.addScaledVector(this.facing(p), -this.away(p));
      right.wish = this.flat(p, v(0, 0, 1));
      right.quick = 9;
      this.feel(p, dt, 0.7);
    } else if (this.spot) {
      const h = this.lent ? right : left;
      h.wish = this.flat(this.spot, this.went);
      h.quick = 14;
      this.feel(this.spot, dt, 1);
    } else {
      this.joy = max(0, this.joy - dt * 0.35);
      this.stroked = max(0, this.stroked - dt * 0.6);
    }
  }

  private feel(p: Vector3, dt: number, much: number) {
    const moved = p.distanceTo(this.last);
    const way = this.own(p).sub(this.own(this.last));
    this.last.copy(p);
    if (moved > 1e-4) this.went.lerp(way.normalize(), rate(dt, 6));
    // A finger is heard of less often than there are pictures: what counts is how it moves in the long run.
    this.pace += (moved / max(dt, 1e-3) - this.pace) * rate(dt, 4);
    const nice = clamp(this.pace / 0.10);
    this.joy = clamp(this.joy + dt * (nice * 0.55 * much - 0.10));
    this.stroked += dt * nice * much;
    this.rustle -= dt * (0.4 + nice);
    if (this.rustle < 0 && nice > 0.3) {
      this.rustle = 0.55;
      this.news('stroke', p);
    }
    if (this.praise > 0) return;
    // It melts little by little: down on its belly, and then over on its back.
    if (this.base === 'sit' && this.stroked > 7) {
      this.lay('lie');
      this.news('happy', p);
    } else if (this.base === 'lie' && this.stroked > 6) {
      this.lay('belly');
      this.news('flop', p);
    }
  }

  /** What her hands say. */
  private gesture(name: Wish, t: number, was: number) {
    const [left, right] = this.whole.limbs.hands;
    const long = LONG[name];
    const on = t < long - 0.45;
    const g = this.whole.limbs.ground[0];
    const at0 = (m: number) => was < m && t >= m;
    if (name === 'paw' || name === 'paws') {
      const h = name === 'paw' ? left : right;
      if (on) h.wish = { at: v(0.075, g + 0.215 + 0.012 * sin(max(0, t - 1.1) * 7) * ramp(t, 1.1, 1.3), APART - 0.235), fingers: v(-0.12, 0.04, 1), back: v(0.10, -1, 0.02), curl: [0.10, 0.10, 0.12, 0.14, 0.18], spread: 0.25 };
      h.quick = 8;
      if (this.base !== 'sit' && at0(0.1)) this.lay('sit');
      if (at0(1.0)) this.news('step', this.world(v(h.side * 0.075, g + 0.22, APART - 0.23)));
    } else if (name === 'sit') {
      // Palm up, rising.
      if (on) right.wish = { at: v(0.10, g + mix(0.36, 0.60, ramp(t, 0.25, 0.8)), 0.30), fingers: v(-0.1, mix(0.1, 0.9, ramp(t, 0.25, 0.8)), 1), back: v(0.1, mix(-1, -0.6, ramp(t, 0.25, 0.8)), 0.6), curl: [0.2, 0.05, 0.10, 0.16, 0.22], spread: 0.1 };
      if (at0(0.55)) this.lay('sit');
    } else if (name === 'lie') {
      // Palm down, sinking.
      if (on) right.wish = { at: v(0.09, g + mix(0.62, 0.42, ramp(t, 0.3, 1.0)), 0.22), fingers: v(-0.15, 0.05, 1), back: v(0.05, 1, 0.05), curl: [0.1, 0.05, 0.06, 0.08, 0.10], spread: 0.15 };
      if (at0(0.6)) {
        this.lay('lie');
        this.news('flop', this.pup.body.belly);
      }
    } else if (name === 'spin') {
      const a = t * 5.4;
      if (on) right.wish = { at: v(0.07 + 0.07 * cos(a), g + 0.50 + 0.05 * sin(a), 0.32 + 0.05 * sin(a)), fingers: v(-0.1 + 0.25 * cos(a), -0.25 + 0.2 * sin(a), 1), back: v(0.2, 1, 0.3), curl: [0.55, 0.02, 0.75, 0.85, 0.9], spread: 0 };
      right.quick = 12;
      if (at0(0.1) && this.base !== 'sit') this.lay('sit');
      this.spin = PI * 2 * ramp(t, 0.45, 2.1);
    } else {
      // A mouth that opens and shuts, or a hand that lifts the tone.
      const say = name === 'speak' ? max(0, sin((t - 0.35) * 11)) * (t < 1.2 ? 1 : 0) : 0;
      if (on) right.wish = name === 'speak'
        ? { at: v(0.11, g + 0.56, 0.28), fingers: v(-0.35, 0.35, 1), back: v(0.75, 0.6, 0.1), curl: [0.5 - 0.45 * say, 0.55 - 0.45 * say, 0.55 - 0.45 * say, 0.6 - 0.45 * say, 0.6 - 0.45 * say], spread: 0 }
        : { at: v(0.12, g + 0.50 + 0.12 * ramp(t, 0.3, 1.1) + 0.02 * sin(t * 5), 0.28), fingers: v(-0.1, 0.55, 1), back: v(0.1, -1, 0.5), curl: [0.15, 0.10, 0.14, 0.18, 0.24], spread: 0.3 };
      right.quick = 10;
      if (at0(0.1) && this.base !== 'sit') this.lay('sit');
      if (name === 'speak') for (const m of [0.55, 1.05]) if (at0(m)) {
        this.bark = 1;
        this.news('yap', this.pup.body.mouth);
      }
      if (name === 'howl' && at0(0.75)) this.news('howl', this.pup.body.mouth);
    }
  }

  /* --------------------------------------------------------------- the dog */

  pose(b: Body, time: number) {
    const { wish: w, joy, base } = this;
    const [left, right] = this.whole.limbs.hands;
    const soft = v();
    const eyes = this.world(v(0, this.whole.limbs.ground[0] + 0.98, 0.10), soft);
    const quickly = sin(time * (6 + 3 * joy));
    b.shut = 0;
    b.giving = -1;
    if (w?.name === 'spin' && w.t > 0.35 && w.t < 2.2) {
      const p = rest(b, time);
      p.neckYaw = 0.5;
      p.bend = 0.5 * ramp(w.t, 0.35, 0.7) * (1 - ramp(w.t, 1.9, 2.2));
      p.wag = 0.7 * quickly;
      p.jaw = 0.3;
      return;
    }
    const settled = clamp(this.changed / 0.5);
    if (base === 'belly') {
      roll(b, time * (0.25 + 0.35 * joy), min(this.changed, 2.2), 99, this.lent ? -1 : 1);
      b.pose.wag = 0.6 * quickly;
      b.shut = 0.85 * ramp(joy, 0.4, 0.9);
      b.quick = 8;
      return;
    }
    const p = base === 'lie' ? lie(b, time, settled) : w?.name === 'howl' ? this.sing(b, time, w.t) : sit(b, time, settled);
    p.wag = (0.35 + 0.45 * joy) * quickly;
    if (w && (w.name === 'paw' || w.name === 'paws')) {
      const i = w.name === 'paw' ? 1 : 0;
      const h = i ? left : right;
      const k = ramp(w.t, 0.55, 0.95) * (1 - ramp(w.t, 2.75, 3.1));
      // To the middle of the palm, wherever that is just now.
      const palm = this.world(h.palm(v()));
      const [dx, dz] = [palm.x - b.x, palm.z - b.z];
      const [c, s] = [cos(b.heading), sin(b.heading)];
      const [x, z] = [(dx * c - dz * s) / b.size, (dx * s + dz * c) / b.size / b.form.long];
      const high = 0.5 * sin(PI * ramp(w.t, 0.55, 0.95)) * (w.t < 1 ? 1 : 0);
      Object.assign(b.feet[i], { x, y: ((palm.y + 0.012 - b.y) / b.size / b.form.tall + high) * k, z, w: k > 0.02 ? 1 : 0 });
      if (k < 1) {
        const home = { x: i ? -0.92 : 0.92, z: 1.75 };
        Object.assign(b.feet[i], { x: mix(home.x, x, k), z: mix(home.z, z, k), w: 1 });
      }
      p.sway += (i ? 0.28 : -0.28) * k;
      p.roll += (i ? -0.07 : 0.07) * k;
      b.quick = 11;
      if (k > 0.05) b.giving = i;
    }
    if (w?.name === 'speak') {
      const q = this.bark;
      p.head += 0.4 * q;
      p.jaw += 0.9 * q;
      p.surge += 0.4 * q;
      b.quick = 16;
    }
    // It looks at her; under a hand it shuts its eyes and leans into it.
    const p0 = this.praise > 0 || this.spot;
    face(b, eyes.x, eyes.y, eyes.z, w?.name === 'howl' ? 0 : p0 ? 0.65 : 0.95);
    if (p0) {
      const hand = this.whole.limbs.hands[this.lent ? 1 : 0].palm(v());
      const lean = clamp(hand.x / 0.12, -1, 1);
      p.headRoll += lean * 0.24 * joy;
      p.sway += -lean * 0.25 * joy;
      p.head += 0.16 * joy * (hand.y - this.whole.limbs.ground[0] < 0.36 ? 1.4 : -0.5);
      p.ears = -0.35 * joy;
      p.jaw = 0.06 + 0.10 * joy;
      b.shut = ramp(joy, 0.35, 0.8) * 0.92;
    } else if (!w) {
      p.headRoll += 0.30 * ramp(sin(this.since * 0.55), 0.82, 0.95) * (sin(this.since * 0.275) > 0 ? 1 : -1);
      if (base === 'lie') p.neck += 0.05;
    }
  }
  private sing(b: Body, time: number, t: number) {
    howl(b, time, 1, ramp(t, 0.55, 0.9) * (1 - ramp(t, 2.6, 3.0)));
    return b.pose;
  }
}
