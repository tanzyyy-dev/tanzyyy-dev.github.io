import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, mix } from '../core/director';
import { ARM } from '../wear/cut';
import type { Ground, Limb, P } from './drape';

/**
 * The visitor's bones, in the space of the figure: x is the left hand, z the
 * way one looks. Lengths follow GNM Body, made as tall as she is. Standing,
 * every bone lies where the clothes were cut around it, so that nothing moves
 * when the bones take over.
 */
const { cos, sin, min, max, acos, PI } = Math;
const v = (p: readonly number[] = [0, 0, 0]) => new Vector3(p[0], p[1], p[2]);
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
export const wrapped = (a: number) => Math.atan2(sin(a), cos(a));

const [S0, E0, W0] = ARM.map((p) => v(p));
const HIPS = v([0, 0.86, -0.04]);
const WAIST = v([0, 1.06, -0.04]);
const [UPPER, FORE] = [0.246, 0.226];
const [THIGH, SHIN] = [0.39, 0.385];
/** From the wrist to the middle of the palm. */
const PALM = v([0, -0.022, 0.082]);

/** What a hand is asked to do; written for the left hand, the right one does it in the glass. */
export interface Grip {
  /** Middle of the palm, where the fingers point to, and where the back of the hand faces. */
  at: Vector3;
  fingers: Vector3;
  back: Vector3;
  /** Bent fingers: thumb, then index to little finger, 0 to 1; and how far apart they are. */
  curl: [number, number, number, number, number];
  spread: number;
}
export class Hand {
  /** Where it is now: wrist, and its frame (x to the little finger, y out of the back, z along the fingers). */
  readonly wrist = W0.clone();
  readonly turn = new Quaternion();
  readonly curl = [0.25, 0.28, 0.32, 0.36, 0.4];
  spread = 0;
  /** The arm above it. */
  readonly shoulder = S0.clone();
  readonly elbow = E0.clone();
  readonly end = W0.clone();
  readonly axis = v([1, 0, 0]);
  wish: Grip | null = null;
  /** How fast it gets there, per second. */
  quick = 6;
  /** The palm as it is, in the figure. */
  palm(out: Vector3) {
    return out.copy(PALM).applyQuaternion(this.turn).add(this.end).setX(out.x * this.side);
  }
  /** Metres that are missing to where it was asked to be. */
  short = 0;
  constructor(readonly side: 1 | -1) {
    this.turn.copy(frame(v([0.0, -1, 0.10]), v([1, 0, 0]), new Quaternion()));
  }
}
const m = new Matrix4();
const [a0, a1, a2, a3, a4, a5] = Array.from({ length: 6 }, () => new Vector3());
const [q0, q1] = [new Quaternion(), new Quaternion()];
/** From fingers and back of the hand to a rotation. */
export function frame(fingers: Vector3, back: Vector3, out: Quaternion) {
  const z = a0.copy(fingers).normalize();
  const x = a1.crossVectors(back, z).normalize();
  const y = a2.crossVectors(z, x);
  return out.setFromRotationMatrix(m.makeBasis(x, y, z));
}
const HANG: Grip = { at: v(), fingers: v([0.0, -1, 0.10]), back: v([1, 0, 0]), curl: [0.25, 0.28, 0.32, 0.36, 0.4], spread: 0 };
HANG.at.copy(PALM).applyQuaternion(frame(HANG.fingers, HANG.back, new Quaternion())).add(W0);

/** A joint between two ends; `way` is where it points to. `axis`, if given, becomes what it turns about. */
function joint(a: Vector3, b: Vector3, la: number, lb: number, way: Vector3, out: Vector3, axis?: Vector3) {
  const d = a3.subVectors(b, a);
  const long = d.length();
  const l = min(long, (la + lb) * 0.999);
  d.divideScalar(long || 1);
  const c = clamp((la * la - lb * lb + l * l) / (2 * l * la), -1, 1);
  const w = a4.copy(way).addScaledVector(d, -way.dot(d)).normalize();
  out.copy(a).addScaledVector(d, la * c).addScaledVector(w, la * sin(acos(c)));
  axis?.crossVectors(d, w).normalize();
  if (long > l) b.copy(a).addScaledVector(d, l);
}

export class Limbs {
  /** 0 standing, 1 kneeling. */
  k = 0;
  down = false;
  /** Under a cape the elbows stay close. */
  cloaked = false;
  hips = new Matrix4();
  chest = new Matrix4();
  hands = [new Hand(1), new Hand(-1)] as const;
  /** Left and right, upper arm and forearm: from the clothes as they were cut to where they are. */
  arms = Array.from({ length: 4 }, () => new Matrix4());
  legs: Limb[] = [];
  /** What a cloak has to lie on as well. */
  trunk: Limb[] = [];
  lean = 0;
  twist = 0;
  /** Seconds since anything was in motion. */
  private restless = 0;
  moving = true;
  ground: Ground = [0, 0, 0];
  private was = [v(), v()];

  /** Where the hands lie when nothing is asked of them. */
  private lap(): Grip {
    const [g, , gz] = this.ground;
    return { at: v([0.098, g + 0.262, 0.055]), fingers: v([-0.42, -0.30 + gz, 1]), back: v([0.10, 1, 0.32]), curl: [0.12, 0.22, 0.24, 0.26, 0.30], spread: 0.1 };
  }

  update(dt: number) {
    const long = this.down ? 1.25 : 1.1;
    this.k = clamp(this.k + (this.down ? dt : -dt) / long);
    const { ground } = this;
    const go = smooth(this.k);
    const rate = (r: number) => 1 - Math.exp(-dt * r);

    // Trunk: it leans as far as the hands need it to.
    let [lean, twist] = [0.10 * go + 0.20 * sin(PI * go), 0];
    if (this.k > 0.6) for (const h of this.hands) if (h.wish) {
      lean = max(lean, this.lean + clamp(h.short, -0.08, 0.16) * 2.2);
      twist -= h.side * 0.16;
    }
    this.lean += (clamp(lean, 0, 0.62) - this.lean) * rate(4);
    this.twist += (twist * go - this.twist) * rate(4);
    const hip = v([0, mix(HIPS.y, ground[0] + 0.285, go), mix(HIPS.z, -0.16, smooth(this.k * 1.15))]);
    this.hips.makeRotationX(this.lean * 0.45).setPosition(hip).multiply(m.makeTranslation(-HIPS.x, -HIPS.y, -HIPS.z));
    const waist = WAIST.clone().applyMatrix4(this.hips);
    this.chest.makeRotationX(this.lean).multiply(m.makeRotationY(this.twist)).setPosition(waist).multiply(m.makeTranslation(-WAIST.x, -WAIST.y, -WAIST.z));

    let most = 0;
    this.hands.forEach((h, i) => {
      const { side } = h;
      h.shoulder.copy(S0).setX(S0.x * side).applyMatrix4(this.chest);
      h.shoulder.x *= side;
      const wish = go < 0.45 ? HANG : (h.wish ?? this.lap());
      const goal = frame(wish.fingers, wish.back, q0);
      const at = a5.copy(PALM).applyQuaternion(goal).negate().add(wish.at);
      const grown = smooth(this.k * 2);
      const [la, lb] = [mix(S0.distanceTo(E0), UPPER, grown), mix(E0.distanceTo(W0), FORE, grown)];
      // While the arms hang they go with the shoulders.
      if (wish === HANG) at.sub(S0).multiplyScalar((la + lb) / (S0.distanceTo(E0) + E0.distanceTo(W0))).add(h.shoulder);
      const r = rate(wish === HANG ? (this.down ? 40 : mix(60, 7, go)) : h.quick);
      h.wrist.lerp(at, r);
      h.turn.slerp(goal, r);
      h.short = h.wish ? at.distanceTo(h.shoulder) - (UPPER + FORE) * 0.965 : 0;
      wish.curl.forEach((c, n) => (h.curl[n] += (c - h.curl[n]) * rate(h.quick + 2)));
      h.spread += (wish.spread - h.spread) * rate(6);

      h.end.copy(h.wrist);
      // The shoulder blade gives a little.
      const far = h.end.distanceTo(h.shoulder) - (la + lb) * 0.95;
      if (far > 0) h.shoulder.addScaledVector(a0.subVectors(h.end, h.shoulder).normalize(), min(0.035, far) * grown);
      // Elbows point back and down, and a little outwards when the arm is raised in front.
      joint(h.shoulder, h.end, la, lb, a5.copy(BENT).lerp(this.cloaked ? CLOSE : FOLD, go), h.elbow, h.axis);
      this.sleeve(i, h, la, lb);
      most = max(most, h.end.distanceTo(this.was[i]));
      this.was[i].copy(h.end);
    });
    this.restless = most > 0.0006 || (this.k > 0 && this.k < 1) ? 0 : this.restless + dt;
    this.moving = this.restless < 0.25;
    this.bones(hip, go);
  }

  private sleeve(i: number, h: Hand, la: number, lb: number) {
    const place = (n: number, a: Vector3, b: Vector3, p: Vector3, q: Vector3, k: number) => {
      const base = (from: Vector3, to: Vector3, axis: Vector3, scale: number) => {
        const d = to.clone().sub(from).normalize();
        const x = axis.clone().addScaledVector(d, -axis.dot(d)).normalize();
        return new Matrix4().makeBasis(x, d.clone().multiplyScalar(scale), new Vector3().crossVectors(x, d)).setPosition(from);
      };
      const to = base(p, q, h.axis, k).multiply(base(a, b, REST, 1).invert());
      if (h.side < 0) to.premultiply(GLASS).multiply(GLASS);
      this.arms[i * 2 + n].copy(to);
    };
    place(0, S0, E0, h.shoulder, h.elbow, la / S0.distanceTo(E0));
    place(1, E0, W0, h.elbow, h.end, lb / E0.distanceTo(W0));
  }

  private bones(hip: Vector3, go: number) {
    const [g, gx, gz] = this.ground;
    this.legs = [];
    this.trunk = [];
    const arr = (p: Vector3): P => [p.x, p.y, p.z];
    for (const s of [1, -1]) {
      const top = v([0.085 * s, -0.03, 0]).add(hip);
      const heel = v([mix(0.09, 0.075, go) * s, 0, mix(-0.05, -0.215, go)]);
      heel.y = g + gx * heel.x + gz * heel.z + mix(0.08, 0.05, go) + 0.04 * sin(PI * go);
      const knee = v();
      joint(top, heel, THIGH, SHIN, v([0.10 * s, 0.05, 1]), knee);
      const toe = heel.clone().add(v([0, -0.02, mix(0.13, -0.11, go)]));
      this.legs.push({ a: arr(top), b: arr(knee), r: 0.092, q: 0.066 }, { a: arr(knee), b: arr(heel), r: 0.064, q: 0.045 }, { a: arr(heel), b: arr(toe), r: 0.045, q: 0.032 });
    }
    this.legs.push({ a: [hip.x - 0.05, hip.y + 0.01, hip.z - 0.01], b: [hip.x + 0.05, hip.y + 0.01, hip.z - 0.01], r: 0.125, q: 0.125 });
    for (const h of this.hands) {
      const [a, b, c] = [h.shoulder, h.elbow, h.end].map((p): P => [p.x * h.side, p.y, p.z]);
      this.trunk.push({ a, b, r: 0.058, q: 0.055 }, { a: b, b: c, r: 0.055, q: 0.056 });
    }
    const [low, high] = [HIPS, v([0, 1.20, -0.045])].map((p, i) => arr(p.clone().applyMatrix4(i ? this.chest : this.hips)));
    this.trunk.push({ a: low, b: high, r: 0.135, q: 0.125 });
  }
}
/** Which way the elbow points: hanging, as the sleeves were cut, and with the hands in front. */
const BENT = E0.clone().sub(S0).addScaledVector(W0.clone().sub(S0).normalize(), -E0.clone().sub(S0).dot(W0.clone().sub(S0).normalize())).normalize();
const FOLD = v([0.24, -0.75, -0.45]);
const CLOSE = v([0.05, -1, -0.12]);
const GLASS = new Matrix4().makeScale(-1, 1, 1);
/** What the elbow turns about while the arm hangs. */
const REST = new Vector3().crossVectors(W0.clone().sub(S0).normalize(), BENT).normalize();
