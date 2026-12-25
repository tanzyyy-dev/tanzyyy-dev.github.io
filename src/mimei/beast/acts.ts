import { clamp, ease, mix } from '../core/director';
import { REST, type Body, type Pose } from './body';
import { Fight } from './fight';

/**
 * How the beast moves its body for everything it does. Each function writes the
 * pose wanted at a moment of the act; the body itself sees to the steps and to
 * the weight. Feet are given in the beast's own space, in metres of the giant.
 */
const { sin, cos, abs, exp, max } = Math;
/** 0 before a, 1 after b, smooth between. */
const ramp = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));

export function rest(b: Body, time: number, patience = 1) {
  const breath = sin(time * 1.9);
  const p = Object.assign(b.pose, REST) as Pose;
  p.lift = 0.05 * breath;
  p.neck = REST.neck + 0.03 * sin(time * 1.9 - 0.6);
  p.jaw = 0.10 + 0.05 * breath * patience;
  p.wag = 0.10 * sin(time * 2.3);
  p.ears = 0.1 * sin(time * 0.7);
  for (const f of b.feet) f.w = 0;
  b.quick = 9;
  return p;
}
const foot = (b: Body, i: number, x: number, y: number, z: number, w = 1) => Object.assign(b.feet[i], { x, y, z, w });

/** Turn the face towards something: angles in the beast's own space. */
export function face(b: Body, x: number, y: number, z: number, much = 1) {
  const [dx, dz] = [x - b.x, z - b.z];
  const [c, s] = [cos(b.heading), sin(b.heading)];
  const [lx, lz] = [(dx * c - dz * s) / b.size, (dx * s + dz * c) / b.size];
  const yaw = clamp(Math.atan2(lx, Math.max(0.5, lz)), -1.1, 1.1) * much;
  b.pose.neckYaw += yaw * 0.55;
  b.pose.headYaw += yaw * 0.45;
  const d = Math.hypot(lx, lz);
  b.pose.head += clamp(Math.atan2((y - b.y) / b.size - 7, Math.max(2, d - 3)), -0.75, 0.5) * much;
}

/** Give a paw: lifted at t = 0..up, held, brought down at `down` on (x, z) of the beast's own space. */
export function paw(b: Body, time: number, t: number, side: number, up: number, down: number, x: number, z: number) {
  const p = rest(b, time);
  const lift = ramp(t, 0, up);
  const hit = clamp((t - down + 0.16) / 0.16) ** 2;
  const after = ramp(t, down + 1.1, down + 1.9);
  const s = side ? -1 : 1;
  p.pitch = mix(0.30 * lift, -0.20, hit) * (1 - after);
  p.lift = mix(0.25 * lift, -0.75, hit) * (1 - after);
  p.surge = mix(-0.5 * lift, 0.8, hit) * (1 - after);
  p.roll = s * mix(0.10 * lift, -0.10, hit) * (1 - after);
  p.sway = -s * 0.35 * lift * (1 - after);
  p.neck += mix(0.18 * lift, -0.42, hit) * (1 - after);
  p.head = mix(-0.35 * lift, -0.30, hit) * (1 - after);
  p.jaw = mix(0.18, 0.5, hit) * (1 - after) + 0.1;
  p.ears = 0.5 * lift * (1 - hit);
  p.wag = 0.35 * sin(time * 9) * (1 - hit);
  const w = (1 - after) * clamp(t * 8);
  const rx = s * 1.08;
  foot(b, side, mix(mix(rx, s * 1.2, lift), x, hit), mix(5.4 * lift, 0, hit), mix(2.35 + 1.7 * lift, z, hit), w);
  b.quick = hit > 0 && after === 0 ? 26 : 11;
}

/** Bow, rump up, before the run. */
export function bow(b: Body, time: number, t: number) {
  const p = rest(b, time);
  const k = ramp(t, 0, 0.35);
  p.pitch = -0.52 * k;
  p.lift = -0.95 * k;
  p.surge = -0.7 * k;
  p.neck -= 0.15 * k;
  p.head = 0.12 * k;
  p.jaw = 0.42;
  p.ears = 0.6 * k;
  p.wag = 0.65 * k * sin(time * 17);
  for (const i of [0, 1]) foot(b, i, i ? -1.35 : 1.35, 0, 3.7, k);
  for (const i of [2, 3]) foot(b, i, i === 3 ? -1.3 : 1.3, 0, -2.3, k);
}
/** Flat out, ears back. */
export function dash(b: Body, time: number) {
  const p = rest(b, time);
  p.lift = -0.35;
  p.neck = 0.42;
  p.head = 0.02;
  p.jaw = 0.55;
  p.ears = -0.9;
  p.tail = 0.5;
  b.quick = 14;
}
/** Skidding to a stop: hind legs under the body. */
export function skid(b: Body, time: number, t: number) {
  const p = rest(b, time);
  const k = 1 - ramp(t, 0.35, 0.8);
  p.pitch = 0.26 * k;
  p.lift = -0.8 * k;
  p.surge = -0.7 * k;
  p.neck += 0.2 * k;
  for (const i of [0, 1]) foot(b, i, i ? -1.4 : 1.4, 0, 3.5, k);
  for (const i of [2, 3]) foot(b, i, i === 3 ? -1.4 : 1.4, 0, -1.2, k);
  b.quick = 14;
}
/** Gathers itself, and is gone; `t` counts from the crouch, `off` and `down` are the moments at which it leaves the water and is back. */
export function leap(b: Body, time: number, t: number, off: number, down: number) {
  const p = rest(b, time);
  const load = ramp(t, 0, off * 0.7) * (1 - ramp(t, off - 0.12, off));
  const air = ramp(t, off - 0.12, off + 0.1) * (1 - ramp(t, down - 0.1, down));
  const fall = air * ramp(t, (off + down) / 2 - 0.3, (off + down) / 2 + 0.5);
  const hit = clamp((t - down) * 12) * (1 - ramp(t, down + 0.35, down + 1));
  p.lift = -1.5 * load + 0.3 * air - 1.5 * hit;
  p.pitch = 0.2 * load + mix(0.55, -0.25, fall) * air - 0.06 * hit;
  p.neck += 0.15 * load + 0.2 * air * (1 - fall) - 0.35 * hit;
  p.head = 0.35 * load - 0.45 * fall - 0.2 * hit;
  p.jaw = 0.15 + 0.5 * air;
  p.ears = 0.4 * load - 0.9 * air * (1 - fall) + 0.8 * fall;
  p.wag = 0.5 * sin(time * 15) * load;
  p.tail = -0.4 * air;
  for (const i of [0, 1, 2, 3]) {
    const s = i % 2 ? -1 : 1;
    // Legs drawn up under it, and stretched out again before they touch the water.
    const z = i < 2 ? mix(2.9, 2.6, fall) : mix(-3.4, -2.5, fall);
    foot(b, i, s * mix(1.1, 1.55, max(fall, hit)), mix(1.1, 0.1, fall) * air, z, max(air, hit, load * 0.9));
  }
  b.quick = hit ? 26 : 13;
}
/** Lies down and watches, paws ahead: nobody moves now. */
export function lie(b: Body, time: number, k: number) {
  const p = rest(b, time);
  p.lift = -2.55 * k + 0.03 * sin(time * 1.9);
  p.neck -= 0.32 * k;
  p.head = -0.06 * k;
  p.ears = 0.7 * k;
  p.jaw = 0.06;
  p.squat = 0.8 * k;
  p.tail = 0.35 * k;
  p.wag = 0.2 * sin(time * 2.1) * k;
  for (const i of [0, 1]) foot(b, i, i ? -1.0 : 1.0, 0, 4.1, k);
  for (const i of [2, 3]) foot(b, i, i === 3 ? -1.75 : 1.75, 0, -0.5, k);
  b.quick = 8;
  return p;
}
/** Out of breath: this is when it can be reached. */
export function pant(b: Body, time: number, t: number, deep = 1) {
  const p = rest(b, time);
  const k = ramp(t, 0, 0.4) * deep;
  const breath = sin(time * 8.5);
  p.lift = (-0.35 + 0.07 * breath) * k;
  p.neck -= 0.28 * k;
  p.head = -0.12 * k + 0.03 * breath * k;
  p.jaw = mix(0.1, 0.62 + 0.12 * breath, k);
  p.ears = -0.25 * k;
  p.wag = 0.12 * sin(time * 3);
}
/** Barks at the given moments. */
export function speak(b: Body, time: number, t: number, barks: number[]) {
  const p = rest(b, time);
  const ready = ramp(t, 0, 0.4) * (1 - ramp(t, barks[barks.length - 1] + 0.3, barks[barks.length - 1] + 0.7));
  p.neck += 0.10 * ready;
  p.head = 0.16 * ready;
  p.ears = 0.5 * ready;
  p.tail = -0.25 * ready;
  for (const at of barks) {
    const d = t - at;
    const load = d < 0 && d > -0.22 ? 1 + d / 0.22 : 0;
    const k = d >= 0 ? exp(-d * 6) : 0;
    p.surge += 0.9 * k - 0.45 * load;
    p.lift += 0.25 * k - 0.2 * load;
    p.pitch += 0.12 * k;
    p.head += 0.34 * k - 0.15 * load;
    p.jaw += 0.95 * k;
    p.ears += 0.5 * k;
  }
  b.quick = 20;
}
/** Shakes itself from the nose to the tail, as after a bath. */
export function shudder(b: Body, time: number, t: number, length: number) {
  const p = rest(b, time);
  const k = ramp(t, 0.1, 0.45) * (1 - ramp(t, length - 0.35, length));
  const w = time * 27;
  p.roll = 0.30 * k * sin(w - 1.3);
  p.headRoll = 0.62 * k * sin(w);
  p.bend = 0.20 * k * sin(w - 0.8);
  p.lift = -0.45 * k;
  p.neck -= 0.32 * k;
  p.wag = 0.85 * k * sin(w - 2.6);
  p.ears = 0.9 * k * sin(w * 1.0 + 0.7);
  p.jaw = 0.2 + 0.15 * k * abs(sin(w));
  for (const i of [0, 1, 2, 3]) foot(b, i, (i % 2 ? -1.5 : 1.5), 0, i < 2 ? 2.6 : -2.7, k);
  b.quick = 30;
}
/** After its own tail; `way` is the direction it turns in. */
export function chase(b: Body, time: number, t: number, length: number, way: number) {
  const p = rest(b, time);
  const k = ramp(t, 0, 0.5) * (1 - ramp(t, length - 0.3, length));
  p.bend = 0.85 * way * k;
  p.neckYaw = 0.75 * way * k;
  p.headYaw = 0.55 * way * k;
  p.neck -= 0.55 * k;
  p.head = -0.1 * k;
  p.jaw = 0.35 + 0.4 * k * abs(sin(time * 9));
  p.roll = -0.16 * way * k;
  p.lift = -0.3 * k;
  p.wag = -0.6 * way * k;
  p.ears = -0.4 * k;
  b.quick = 10;
}
/** Sits, more or less upright. */
export function sit(b: Body, time: number, k: number) {
  const p = rest(b, time);
  p.pitch = 0.92 * k;
  p.lift = -1.55 * k + 0.03 * sin(time * 1.9);
  p.surge = -0.55 * k;
  p.neck += 0.10 * k;
  p.squat = k;
  for (const i of [0, 1]) foot(b, i, i ? -0.92 : 0.92, 0, 1.75, k);
  for (const i of [2, 3]) foot(b, i, i === 3 ? -1.45 : 1.45, 0, -0.55, k);
  return p;
}
/** Sits and sings; `voice` is 0 to 1. */
export function howl(b: Body, time: number, k: number, voice: number) {
  const p = sit(b, time, k);
  p.neck += 0.35 * voice;
  p.head = 0.95 * voice + 0.03 * sin(time * 23) * voice;
  p.jaw = 0.08 + 0.5 * voice;
  p.ears = -0.8 * voice;
  b.quick = 7;
}
/** Sits down hard and sees stars. */
export function dizzy(b: Body, time: number, t: number, length: number) {
  const k = ramp(t, 0, 0.4) * (1 - ramp(t, length - 0.6, length));
  const p = sit(b, time, k);
  p.sway = 0.35 * k * sin(time * 2.6);
  p.roll = 0.12 * k * sin(time * 2.6 + 0.7);
  p.neckYaw = 0.35 * k * sin(time * 2.6 + 1);
  p.neck -= 0.12 * k - 0.12 * k * cos(time * 2.6 + 1);
  p.headRoll = 0.38 * k * sin(time * 2.6 + 1.6);
  p.head = -0.1 * k;
  p.jaw = 0.4 * k;
  p.ears = -0.3 * k;
}
/** Nose to the ground, reading. */
export function sniff(b: Body, time: number, k: number) {
  const p = rest(b, time);
  p.pitch = -0.66 * k;
  p.lift = -1.75 * k;
  p.neck -= 0.46 * k;
  p.head = (-0.86 + 0.05 * sin(time * 11)) * k;
  p.neckYaw = 0.32 * k * sin(time * 1.3);
  p.jaw = 0.03;
  p.ears = 0.25 * k;
  p.wag = 0.4 * sin(time * 7);
}
/** Low, and quite still but for the rump: something is about to be caught. */
export function crouch(b: Body, time: number, k: number) {
  const p = rest(b, time);
  p.lift = -1.35 * k;
  p.pitch = -0.10 * k;
  p.surge = -0.25 * k;
  p.neck -= 0.55 * k;
  p.head = 0.12 * k;
  p.jaw = 0.04;
  p.ears = 0.7 * k;
  p.sway = 0.16 * k * sin(time * 9);
  p.wag = 0.25 * k * sin(time * 9);
  b.quick = 12;
}
/** Both forepaws in the sand, one after the other. */
export function dig(b: Body, time: number, k: number) {
  const p = rest(b, time);
  const w = time * 13;
  p.pitch = (-0.60 + 0.03 * sin(w * 2)) * k;
  p.lift = -1.5 * k;
  p.surge = 0.15 * k;
  p.sway = 0.10 * k * sin(w);
  p.neck -= 0.42 * k;
  p.head = -0.7 * k;
  p.jaw = 0.12;
  p.ears = 0.3 * k * sin(w);
  p.wag = 0.55 * sin(time * 12);
  for (const i of [0, 1]) {
    const a = w + i * 3.1416;
    foot(b, i, (i ? -1 : 1) * 0.72, max(0, sin(a)) * 1.0 - 0.25, 2.5 + 1.15 * cos(a), k);
  }
  for (const i of [2, 3]) foot(b, i, i === 3 ? -1.35 : 1.35, 0, -2.3, k);
  b.quick = 26;
}
/** On its back and wriggling; `t` of `length` seconds, `way` is the side it goes down on. */
export function roll(b: Body, time: number, t: number, length: number, way: number) {
  const p = rest(b, time);
  const down = ramp(t, 0, 0.45);
  const over = ramp(t, 0.35, 0.95) * (1 - ramp(t, length - 0.9, length - 0.3));
  const up = ramp(t, length - 0.55, length);
  const k = down * (1 - up);
  const w = sin(time * 6.5) * over;
  p.lift = -2.75 * k;
  p.roll = way * (0.9 * k * (1 - over) + (2.95 + 0.28 * w) * over);
  p.headRoll = p.roll * 0.96 - way * 0.2 * over;
  p.bend = 0.42 * w;
  p.neck = REST.neck * (1 - k) + (0.05 - 0.15 * over) * k;
  p.neckYaw = -0.4 * w;
  p.head = 0.15 * over;
  p.jaw = 0.1 + 0.2 * over;
  p.wag = 0.5 * w;
  p.ears = -0.4 * over;
  for (const i of [0, 1, 2, 3]) {
    const s = i % 2 ? -1 : 1;
    const kick = sin(time * 8 + i * 1.9);
    // The legs go over with the body, and paw at the sky.
    const side = s * mix(1.1, -0.8, over);
    foot(b, i, side + way * 0.9 * k * (1 - over), (4.3 + 0.5 * kick) * over, (i < 2 ? 2.0 : -1.7) + 0.5 * over * cos(time * 8 + i * 1.9), k);
  }
  b.quick = 14;
}
/** A knot has burst: thrown sideways, almost to its knees. */
export function reel(b: Body, time: number, t: number, side: number) {
  const p = rest(b, time);
  const k = exp(-t * 1.5) * clamp(t * 12);
  p.roll = side * 0.34 * k * cos(t * 5);
  p.sway = side * 1.1 * k;
  p.lift = -1.25 * k;
  p.pitch = -0.20 * k * cos(t * 3);
  p.neck -= 0.55 * k;
  p.head = -0.25 * k + 0.25 * k * sin(t * 9);
  p.headRoll = side * 0.5 * k * sin(t * 7 + 1);
  p.jaw = 0.7 * k + 0.1;
  p.ears = -0.7 * k;
  b.quick = 16;
}

/**
 * From the rules of the fight to a pose. `tired` counts the seconds since it ran
 * out of breath, `side` is where the last knot burst.
 */
export function follow(b: Body, f: Fight, time: number, tired: number, side: number, me: { x: number; z: number }) {
  const { t } = f;
  if (f.open > 0) {
    if (f.act === 'spin') dizzy(b, time, t - Fight.spins, 3.4);
    else {
      pant(b, time, tired);
      face(b, me.x, 1.4, me.z, 0.4);
    }
    return;
  }
  switch (f.act) {
    case 'ready':
      rest(b, time);
      face(b, me.x, 1.4, me.z);
      break;
    case 'paw':
    case 'paws':
      paw(b, time, f.lifted, f.side, 0.42, f.down - f.beats[0], f.reach[0], f.reach[1]);
      break;
    case 'fetch':
      if (f.lane?.done) dash(b, time);
      else if (f.lane || !f.step) bow(b, time, t);
      else skid(b, time, max(0, t));
      break;
    case 'speak':
      speak(b, time, t, f.beats);
      face(b, me.x, 1.4, me.z, 0.6);
      break;
    case 'shake':
      shudder(b, time, t, Fight.shakes);
      break;
    case 'spin':
      chase(b, time, t, Fight.spins, f.way);
      break;
    case 'howl': {
      const sung = f.beats.reduce((a, at) => max(a, ramp(t, at - 0.3, at) * (1 - ramp(t, at + 0.85, at + 1.25))), 0);
      howl(b, time, ramp(t, 0, 0.8), sung);
      break;
    }
    case 'leap':
      leap(b, time, t, Fight.leaps.off, Fight.leaps.down);
      break;
    case 'stay': {
      const { burn, end } = Fight.stays;
      const k = ramp(t, 0, burn * 0.7);
      lie(b, time, k * (1 - 0.6 * ramp(t, end - 0.5, end)));
      face(b, me.x, 1.4, me.z, k);
      break;
    }
    case 'reel':
      reel(b, time, t, side);
      break;
    default:
      break;
  }
}
