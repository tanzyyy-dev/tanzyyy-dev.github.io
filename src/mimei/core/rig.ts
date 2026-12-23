import { PerspectiveCamera, Vector3 } from 'three';
import type { Ground } from './ground';
import type { Input } from './input';
import type { Player } from './player';

/** A fixed composition that a work or an event asks for. */
export interface View {
  eye: Vector3;
  at: Vector3;
  fov?: number;
}
/** How the following camera likes to stand in a given place. */
export interface Framing {
  distance: number;
  pitch: number;
  rise: number;
  fov: number;
}

/** How far one can look up and down, in radians: almost to the zenith, almost to one's feet. */
const UP = -1.3;
const DOWN = 1.32;

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Upright screens need a wider lens to keep the same width of world: by this factor. */
export const widening = (aspect: number) => (aspect < 1 ? Math.min(1.55, 1 / aspect ** 0.62) : 1);
/** The angle of view whose picture is k times as large. */
export const lens = (fov: number, k: number) => 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * k) * (180 / Math.PI);

export class Rig {
  yaw = 0;
  pitch = 0.12;
  framing: Framing = { distance: 6.4, pitch: 0.1, rise: 1.9, fov: 46 };
  /** The view currently asked for, and how much of it is applied. */
  view: View | null = null;
  private held: View | null = null;
  private blend = 0;
  blendTime = 2.2;
  private distance = 6.4;
  private pulled = 6.4;
  private rise = 1.9;
  private fov = 46;
  private zoom = 1;
  private offset = 0;
  /** Looking around within a composed view. */
  private peek = [0, 0];
  /** How far one may look away from it: 1 almost all the way round, less where something must stay in sight. */
  give = 1;
  /** Lowest place for the eye: just above whatever floor is under it. */
  private low = 0.35;
  private rush = 0;
  /** Trembling of the ground in metres; it dies down by itself. */
  shake = 0;
  private lookedAt = -1e9;
  /** Keeps the following camera inside narrow places. */
  confine: ((eye: Vector3) => void) | null = null;
  /** Small drift that keeps still pictures alive. */
  breathe = 1;
  eye = new Vector3();
  at = new Vector3();
  private follow = new Vector3();
  private started = false;

  constructor(private camera: PerspectiveCamera, private ground: Ground) {}

  /** Jump without travelling. */
  snap(p: Player, yaw: number) {
    this.yaw = yaw;
    this.offset = 0;
    this.pitch = this.framing.pitch;
    this.distance = this.pulled = this.framing.distance;
    this.rise = this.framing.rise;
    this.fov = this.framing.fov;
    this.follow.set(p.x, p.y, p.z);
    this.started = true;
  }

  /** Arrive at the current view (or back behind the visitor) at once. */
  cut() {
    this.blend = this.view ? 1 : 0;
    this.held = this.view;
  }

  update(dt: number, time: number, p: Player, input: Input) {
    const now = performance.now();
    const free = 1 - this.blend;
    if (input.lookX || input.lookY) {
      this.yaw -= input.lookX * 2.6 * (0.35 + 0.65 * free);
      this.offset += input.lookY * 2.5 * (0.35 + 0.65 * free);
      const soft = this.blend * Math.sqrt(this.give);
      const [x, y] = [2.6 * this.give, 1.3 * this.give];
      this.peek[0] = Math.max(-x, Math.min(x, this.peek[0] - input.lookX * 2.1 * soft));
      this.peek[1] = Math.max(-y, Math.min(y, this.peek[1] - input.lookY * 1.9 * soft));
      this.lookedAt = now;
    }
    if (now - this.lookedAt > 2600 * this.give) {
      const back = Math.exp((-dt * 1.1) / this.give);
      this.peek[0] *= back;
      this.peek[1] *= back;
    }
    if (input.zoom) this.zoom = Math.min(1.9, Math.max(0.42, this.zoom * Math.exp(input.zoom * 0.09)));
    const rest = now - this.lookedAt > 1700;
    if (rest && p.speed > 0.6) {
      // Fall in behind the visitor, slowly enough not to be noticed.
      const d = wrap(p.heading + Math.PI - this.yaw);
      const strength = Math.min(1, p.speed / 3) * (Math.abs(d) > 2.5 ? 0.12 : 0.85);
      this.yaw += d * (1 - Math.exp(-dt * strength));
      this.offset *= Math.exp(-dt * 0.4);
    }
    const f = this.framing;
    const k = 1 - Math.exp(-dt * 1.5);
    // Running opens the view; looking up brings the eye close to the visitor.
    const fast = Math.max(0, Math.min(1, (p.speed - 5.6) / 3));
    this.rush += (fast - this.rush) * (1 - Math.exp(-dt * (fast > this.rush ? 2.6 : 1.6)));
    const near = 1 - 0.45 * Math.max(0, Math.min(1, (-0.35 - this.pitch) / 0.6));
    this.distance += ((f.distance * near + 0.7 * this.rush) * this.zoom - this.distance) * k;
    this.rise += (f.rise - this.rise) * k;
    this.fov += (f.fov - this.fov) * k;
    this.offset = Math.min(DOWN - f.pitch, Math.max(UP - f.pitch, this.offset));
    const pitch = f.pitch + this.offset;
    this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * (rest ? 2.2 : 16)));

    if (!this.started) this.snap(p, this.yaw);
    const q = 1 - Math.exp(-dt * 10);
    this.follow.x += (p.x - this.follow.x) * q;
    this.follow.z += (p.z - this.follow.z) * q;
    if (!p.sunk) this.follow.y += (p.y - this.follow.y) * (1 - Math.exp(-dt * 5));

    const tx = this.follow.x;
    const ty = this.follow.y + this.rise;
    const tz = this.follow.z;
    const cp = Math.cos(this.pitch);
    const dir = [Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp];
    let reach = this.distance;
    for (let s = 0.6; s < this.distance; s += 0.22) {
      if (this.ground.solid(tx + dir[0] * s, ty + dir[1] * s, tz + dir[2] * s, 0.22)) {
        reach = Math.max(0.7, s - 0.35);
        break;
      }
    }
    this.pulled += (reach - this.pulled) * (1 - Math.exp(-dt * (reach < this.pulled ? 14 : 2.2)));
    const e = new Vector3(tx + dir[0] * this.pulled, ty + dir[1] * this.pulled, tz + dir[2] * this.pulled);
    const a = new Vector3(tx, ty, tz);
    const floor = Math.max(0.35, (this.ground.height(e.x, e.z, p.y, 0.7, 4)?.y ?? 0) + 0.32);
    this.low += (floor - this.low) * (1 - Math.exp(-dt * 7));
    e.y = Math.max(this.low, e.y);
    this.confine?.(e);
    // Where the eye cannot go any lower (or higher), the gaze goes on by itself.
    const gaze = a.clone().sub(e);
    const tilt = -this.pitch - Math.asin(gaze.y / (gaze.length() || 1));
    if (Math.abs(tilt) > 0.002) a.copy(e).add(gaze.applyAxisAngle(new Vector3(-gaze.z, 0, gaze.x).normalize(), tilt));

    // Travel between following and a composed view.
    if (this.view) this.held = this.view;
    const goal = this.view ? 1 : 0;
    const step = dt / this.blendTime;
    this.blend = goal > this.blend ? Math.min(1, this.blend + step) : Math.max(0, this.blend - step);
    let fov = this.fov + 8 * this.rush * (0.25 + 0.75 * this.breathe);
    if (this.held && this.blend > 0) {
      const t = ease(this.blend);
      e.lerp(this.held.eye, t);
      a.lerp(this.held.at, t);
      fov += ((this.held.fov ?? 46) - fov) * t;
      if (this.peek[0] || this.peek[1]) {
        const v = a.clone().sub(e);
        v.applyAxisAngle(new Vector3(0, 1, 0), this.peek[0] * t);
        v.applyAxisAngle(new Vector3(-v.z, 0, v.x).normalize(), this.peek[1] * t);
        a.copy(e).add(v);
      }
    } else this.held = null;

    const b = this.breathe * 0.018;
    e.x += Math.sin(time * 0.31) * b;
    e.y += Math.sin(time * 0.43 + 1) * b - p.squash * 0.05 * this.breathe;
    if (this.shake > 0.001) {
      const s = this.shake * (0.12 + 0.88 * this.breathe);
      const [x, y] = [Math.sin(time * 47) + Math.sin(time * 71 + 2), Math.sin(time * 59 + 1) + Math.sin(time * 83)];
      e.x += x * s * 0.4;
      e.y += y * s * 0.5;
      a.y += y * s * 0.3;
      this.shake *= Math.exp(-dt * 5);
    } else this.shake = 0;
    this.eye.copy(e);
    this.at.copy(a);
    this.camera.position.copy(e);
    this.camera.lookAt(a);
    const wide = lens(fov, widening(this.camera.aspect));
    if (Math.abs(this.camera.fov - wide) > 0.01) {
      this.camera.fov = wide;
      this.camera.updateProjectionMatrix();
    }
  }

  get composed() {
    return this.blend;
  }
  /** Put the following camera behind the visitor while a composed view still hides it. */
  behind(p: Player) {
    this.yaw = p.heading + Math.PI;
    this.offset = 0;
    this.pitch = this.framing.pitch;
    this.follow.set(p.x, p.y, p.z);
    this.peek[0] = this.peek[1] = 0;
  }
}
