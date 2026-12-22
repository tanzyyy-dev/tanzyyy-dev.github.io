import type { Ground } from './ground';

export interface Step {
  x: number;
  y: number;
  z: number;
  wet: boolean;
  left: boolean;
  pace: number;
}

/** The visitor's body: walks on floors, slides along walls and edges. */
export class Player {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vz = 0;
  heading = Math.PI;
  turning = 0;
  speed = 0;
  /** Phase of the gait; one unit is one step. */
  stride = 0;
  wet = false;
  /** Pace limit that places can impose; time itself is walked slowly. */
  limit = 9;
  goal: { x: number; z: number; since: number } | null = null;
  onStep: (s: Step) => void = () => {};
  distance = 0;
  steps = 0;
  private strolling = 0;
  static readonly radius = 0.34;

  constructor(private ground: Ground) {}

  place(x: number, z: number, heading: number, near = 1) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = this.vz = this.speed = 0;
    this.goal = null;
    const f = this.ground.height(x, z, near, 3, 3);
    this.y = f?.y ?? near;
    this.wet = f?.wet ?? false;
  }

  /** (wx, wz) is the wanted direction in the world with length 0..1. */
  update(dt: number, wx: number, wz: number, run: boolean) {
    let want = Math.min(1, Math.hypot(wx, wz));
    if (want > 0.05) this.goal = null;
    else if (this.goal) {
      const gx = this.goal.x - this.x;
      const gz = this.goal.z - this.z;
      const d = Math.hypot(gx, gz);
      this.goal.since += dt;
      if (d < 0.25 || (this.goal.since > 1.2 && this.speed < 0.25)) this.goal = null;
      else {
        want = Math.min(1, d / 0.9 + 0.2);
        wx = (gx / d) * want;
        wz = (gz / d) * want;
      }
    }
    if (want < 0.05) want = 0;
    // After a few seconds of steady walking the pace lengthens by itself.
    this.strolling = want > 0.7 ? this.strolling + dt : Math.max(0, this.strolling - dt * 4);
    const easy = Math.min(1, Math.max(0, (this.strolling - 1.6) / 2.4));
    const top = Math.min(this.limit, run ? 6.4 : 3.2 + 2.1 * easy) * (this.wet ? 0.62 : 1);
    const l = Math.hypot(wx, wz) || 1;
    const tx = (wx / l) * want * top;
    const tz = (wz / l) * want * top;
    const k = 1 - Math.exp(-dt * (want ? 7 : 9));
    this.vx += (tx - this.vx) * k;
    this.vz += (tz - this.vz) * k;

    const x0 = this.x;
    const z0 = this.z;
    const move = Math.hypot(this.vx, this.vz) * dt;
    const n = Math.max(1, Math.ceil(move / 0.12));
    for (let i = 0; i < n; i++) this.advance((this.vx * dt) / n, (this.vz * dt) / n);

    const mx = this.x - x0;
    const mz = this.z - z0;
    const made = Math.hypot(mx, mz);
    const pace = dt > 0 ? made / dt : 0;
    this.speed += (pace - this.speed) * (1 - Math.exp(-dt * 14));
    this.distance += made;

    if (want > 0) {
      let d = Math.atan2(wx, wz) - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const turn = d * (1 - Math.exp(-dt * 9));
      this.heading += turn;
      this.turning += (turn / Math.max(dt, 1e-3) - this.turning) * (1 - Math.exp(-dt * 8));
    } else this.turning *= Math.exp(-dt * 6);

    const f = this.ground.height(this.x, this.z, this.y, 0.7, 1.4);
    if (f) {
      this.y += (f.y - this.y) * (1 - Math.exp(-dt * 13));
      this.wet = f.wet;
    }
    if (made > 1e-5) {
      const before = Math.floor(this.stride);
      this.stride += made / (0.66 + 0.09 * Math.min(6, this.speed));
      if (Math.floor(this.stride) !== before) {
        this.steps++;
        this.onStep({ x: this.x, y: this.y, z: this.z, wet: this.wet, left: before % 2 === 0, pace: this.speed });
      }
    }
  }

  private advance(dx: number, dz: number) {
    const ok = (x: number, z: number) => this.ground.height(x, z, this.y) !== null;
    const reach = Math.hypot(dx, dz);
    if (reach < 1e-6) return;
    // Straight ahead, or along whichever edge leaves the most progress.
    for (const turn of [0, 0.35, -0.35, 0.75, -0.75, 1.15, -1.15, 1.45, -1.45]) {
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const nx = this.x + (dx * c - dz * s) * c;
      const nz = this.z + (dx * s + dz * c) * c;
      const [rx, rz] = this.ground.resolve(nx, nz, this.y, Player.radius);
      if (ok(rx, rz)) {
        this.x = rx;
        this.z = rz;
        return;
      }
    }
  }
}
