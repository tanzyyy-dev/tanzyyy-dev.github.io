import { Vector3 } from 'three';
import { clamp, ease, easeInOut, mix } from '../core/director';
import { lens, widening, type View } from '../core/rig';
import type { Stage } from '../stage';

/** Whoever returns in the finale: the fine portrait, or on a lighter device the face that is walked about in. */
export interface Finale {
  readonly length: number;
  /** Second t of the scene; returns how bright the picture is. */
  play(t: number, view: View): number;
  /** `keep`: nothing is given back to the graphics card, to find out whether that is what fails. */
  leave(keep?: boolean): void;
  /** Told how long a picture took; returns true when the size of the picture has changed. */
  pace(ms: number): boolean;
}
export const UP = new Vector3(0, 1, 0);

/** Seconds from the dark before the face to the dark after it. */
export const SCENE = 14.4;
const FOV = 25;
/** The lower edge of the picture, seen from the eyes: the cape ends 0.41 m under them. */
const LOWEST = -0.306;
export const rad = Math.PI / 180;
export const soft = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
const slow = (t: number, a: number, b: number) => easeInOut(clamp((t - a) / (b - a)));
const blink = (t: number, at: number) => (t < at || t > at + 0.42 ? 0 : t < at + 0.12 ? soft(t, at, at + 0.12) : 1 - soft(t, at + 0.12, at + 0.42));

/** Eyes are never quite still: every half second or so they jump by a fraction of a degree. */
const jumps = (() => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = [[0, 0, 0]];
  for (let t = 0; t < 30; ) list.push([(t += 0.45 + 0.95 * random()), (random() - 0.5) * 1.1, (random() - 0.5) * 0.6]);
  return list;
})();
function dart(t: number) {
  let i = 0;
  while (i < jumps.length - 1 && jumps[i + 1][0] <= t) i++;
  const [a, b] = [jumps[Math.max(0, i - 1)], jumps[i]];
  const k = soft(t, b[0], b[0] + 0.045);
  return [mix(a[1], b[1], k), mix(a[2], b[2], k)];
}

/**
 * What a second of the scene asks for: the sun comes down over the face, she
 * lifts her head, opens her eyes, finds the one who is looking, and smiles.
 * Angles in degrees; `veil` is the height down to which the sun has come, in
 * millimetres above the eyes. With `calm` only light and face move.
 */
export function moment(t: number, calm: boolean) {
  const near = calm ? 1 : slow(t, -2.5, 10);
  const late = calm ? 0.45 : slow(t, 8.6, 14.6);
  const wake = soft(t, 6.3, 8.3);
  const [dx, dy] = dart(t);
  return {
    fade: soft(t, 0, 1.2) * (1 - soft(t, SCENE - 0.8, SCENE)),
    dawn: mix(0.84, 1, soft(t, 0, 7)),
    veil: mix(150, -300, soft(t, 0.9, 6.6)),
    camera: { round: mix(84, 47, near) - 5 * late, up: mix(-3, -2.5, near), far: mix(1.3, 0.94, near) - 0.27 * late, height: mix(-18, -30, near) + 13 * late },
    turn: calm ? 27 : mix(6, 27, slow(t, 2.6, 8.4)),
    nod: calm ? 0.5 : mix(13, 0.5, slow(t, 1.2, 7.4)),
    tilt: calm ? 0 : -2.2 * slow(t, 9, 11.4),
    open: 0.9 * wake * (1 - 0.94 * blink(t, 8.75) - 0.94 * blink(t, 11.6)),
    smile: 0.92 * slow(t, 9.5, 12.1),
    /** First past the viewer into the morning, then at them. */
    gaze: mix(-0.14, 0, soft(t, 6.6, 8.6)),
    meet: slow(t, 8.9, 10),
    dart: [dx * wake, dy * wake],
    lamp: [mix(-330, -430, near), calm ? 40 : 40 + 14 * Math.sin(t * 1.3), 120],
  };
}

const at = new Vector3();
/** Puts the camera in its place, `eyes` metres from where she stands; `eye` is where it is then. */
export function frame(s: Stage, m: ReturnType<typeof moment>, eyes: readonly number[], view: View, eye: Vector3) {
  // The camera stands before her with the same lens on every screen. Upright ones step back until the hood has
  // room. None looks below its hem.
  const p = s.player;
  const { round, up, height } = m.camera;
  const { aspect } = s.engine.camera;
  const away = m.camera.far * Math.max(1, 0.56 / aspect);
  const lowest = LOWEST + away * Math.tan((FOV / 2) * rad);
  at.set(0, Math.max(height * 0.001, lowest), 0).applyAxisAngle(UP, p.heading).add(eye.set(p.x + eyes[0], p.y + eyes[1], p.z + eyes[2]));
  eye.set(Math.sin(round * rad) * Math.cos(up * rad), Math.sin(up * rad), Math.cos(round * rad) * Math.cos(up * rad)).multiplyScalar(away).add(at);
  view.eye.copy(eye);
  view.at.copy(at);
  view.fov = lens(FOV, 1 / widening(aspect));
}
