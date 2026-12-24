import type { Ground } from './ground';

export interface Step {
  x: number;
  y: number;
  z: number;
  wet: boolean;
  left: boolean;
  pace: number;
}

const DASH = 9.2;
/** A jump rises 1.4 m and takes a little over a second: a cloak is not in a hurry to come down. */
const GRAVITY = 8.6;
const LEAP = 4.9;
/** Under water: the pull that is left, a stroke upwards, and how fast one rises for as long as one keeps swimming. */
const FLOAT = { gravity: 1.9, stroke: 2.5, rise: 2.3, sink: 1.7 };

/** The visitor's body: walks on floors, slides along walls and edges, and leaves the ground only to jump. */
export class Player {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  heading = Math.PI;
  turning = 0;
  speed = 0;
  /** Phase of the gait; one unit is one step. */
  stride = 0;
  wet = false;
  air = false;
  /** In water from head to foot: slow to fall, and free to swim upwards. */
  afloat = false;
  /** Knees, 1 at the moment of a hard landing. */
  squash = 0;
  /** Under water, and waiting to be brought back. */
  sunk = false;
  /** Pace limit that places can impose; time itself is walked slowly. */
  limit = 9;
  /** What is left of the pace in shallow water. */
  wade = 0.62;
  /** How well one steers in the air: with a wish to go somewhere, and without one. */
  reins = { hold: 2.6, loose: 0.35 };
  /** Thrown up by something springy: letting go of the key does not shorten that. */
  private flung = false;
  /** Where a click has sent the visitor; `near` is the least distance so far, `since` the time that has passed since then. */
  goal: { x: number; z: number; since: number; near?: number; run?: boolean } | null = null;
  /** The last place where one could stand with room on all sides. */
  safe = { x: 0, y: 0, z: 0, heading: Math.PI };
  onStep: (s: Step) => void = () => {};
  onJump: () => void = () => {};
  onLand: (impact: number) => void = () => {};
  onSink: () => void = () => {};
  distance = 0;
  steps = 0;
  private strolling = 0;
  /** Height one jumped from: in the air the walls are as high as they are on foot. */
  private base = 0;
  private wish = 0;
  private sure = 0;
  static readonly radius = 0.34;

  constructor(private ground: Ground) {}

  place(x: number, z: number, heading: number, near = 1) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = this.vy = this.vz = this.speed = this.squash = 0;
    this.air = this.sunk = this.flung = false;
    this.goal = null;
    const f = this.ground.height(x, z, near, 3, 3);
    this.y = this.base = f?.y ?? near;
    this.wet = f?.wet ?? false;
    this.safe = { x, y: this.y, z, heading };
  }

  /** Where to look for the visitor next time: never in the air, and never under water. */
  get footing(): { x: number; y: number; z: number; heading: number } {
    return this.air || this.sunk ? this.safe : this;
  }

  /** Ask for a jump. It is remembered for a moment, so that one can ask shortly before landing. */
  jump() {
    this.wish = 0.14;
  }
  /** Something throws the visitor: metres per second, and how much of it upwards. */
  throw(vx: number, vz: number, up: number) {
    this.vx = vx;
    this.vz = vz;
    this.goal = null;
    if (up > 0) {
      this.vy = up;
      if (!this.air) this.base = this.y;
      this.air = true;
    }
  }

  /** Something springy underfoot: up it goes, and further than one could jump. */
  bounce(up: number) {
    this.vy = up;
    this.base = this.y;
    this.air = this.flung = true;
    this.wet = false;
    this.wish = 0;
  }
  /** The floor is gone from under one's feet. */
  drop() {
    if (this.air) return;
    this.vy = 0;
    this.base = this.y;
    this.air = true;
  }

  /** (wx, wz) is the wanted direction in the world with length 0..1; `held` keeps a jump rising. */
  update(dt: number, wx: number, wz: number, run: boolean, held = true) {
    if (this.sunk) {
      this.vx *= Math.exp(-dt * 3);
      this.vz *= Math.exp(-dt * 3);
      this.vy += (-0.5 - this.vy) * (1 - Math.exp(-dt * 5));
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.z += this.vz * dt;
      this.speed = 0;
      return;
    }
    let want = Math.min(1, Math.hypot(wx, wz));
    if (want > 0.05) this.goal = null;
    else if (this.goal) {
      const gx = this.goal.x - this.x;
      const gz = this.goal.z - this.z;
      const d = Math.hypot(gx, gz);
      if (d < (this.goal.near ?? Infinity) - 0.04) {
        this.goal.near = d;
        this.goal.since = 0;
      } else this.goal.since += dt;
      run ||= !!this.goal.run && d > 2;
      if (d < 0.25 || this.goal.since > 1.2) this.goal = null;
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
    const top = (run ? Math.min(DASH, this.limit * 1.9) : Math.min(this.limit, 3.2 + 2.1 * easy)) * (this.wet ? this.wade : 1);
    const l = Math.hypot(wx, wz) || 1;
    const tx = (wx / l) * want * top;
    const tz = (wz / l) * want * top;
    const k = 1 - Math.exp(-dt * (this.afloat ? (this.air ? 1.9 : 4.5) : this.air ? (want ? this.reins.hold : this.reins.loose) : want ? 7 : 9));
    this.vx += (tx - this.vx) * k;
    this.vz += (tz - this.vz) * k;

    this.wish -= dt;
    if (this.wish > 0 && (!this.air || this.afloat)) {
      this.wish = 0;
      this.vy = this.afloat ? FLOAT.stroke : LEAP;
      this.base = this.y;
      this.air = true;
      this.wet = false;
      this.onJump();
    }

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
      const turn = d * (1 - Math.exp(-dt * (this.air ? 5 : 9)));
      this.heading += turn;
      this.turning += (turn / Math.max(dt, 1e-3) - this.turning) * (1 - Math.exp(-dt * 8));
    } else this.turning *= Math.exp(-dt * 6);
    this.squash *= Math.exp(-dt * 6.5);

    if (this.air) {
      this.fly(dt, held);
      return;
    }
    const f = this.ground.height(this.x, this.z, this.y, 0.7, 1.4);
    if (f) {
      this.y += (f.y - this.y) * (1 - Math.exp(-dt * 13));
      this.wet = f.wet;
    }
    this.sure += dt;
    if (this.sure > 0.2) {
      this.sure = 0;
      const { x, y, z, heading } = this;
      if ([[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].every(([a, b]) => this.ground.height(x + a, z + b, y))) this.safe = { x, y, z, heading };
    }
    if (made > 1e-5) {
      const before = Math.floor(this.stride);
      // A runner's steps grow longer rather than quicker.
      this.stride += made / (0.66 + 0.09 * Math.min(6, this.speed) + 0.26 * Math.max(0, this.speed - 5));
      if (Math.floor(this.stride) !== before) {
        this.steps++;
        this.onStep({ x: this.x, y: this.y, z: this.z, wet: this.wet, left: before % 2 === 0, pace: this.speed });
      }
    }
  }

  private fly(dt: number, held: boolean) {
    // Letting go early makes a small hop of it.
    if (!held && !this.flung && this.vy > 2.4) this.vy = 2.4;
    const before = this.y;
    if (this.afloat) {
      // Whoever goes on swimming rises; whoever stops is let down gently.
      if (held) this.vy += (FLOAT.rise - this.vy) * (1 - Math.exp(-dt * 3));
      else this.vy = Math.max(-FLOAT.sink, this.vy - FLOAT.gravity * dt);
      // The walls are as high as they are from here.
      this.base = this.y;
    } else this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;
    if (this.vy > 0) return;
    const under = this.ground.height(this.x, this.z, before, 0.25, 99);
    if (under) {
      if (this.y <= under.y) this.land(under);
      return;
    }
    // Stone reaches a little farther than the floors do: whoever comes down on its edge finds a footing.
    for (const r of [0.2, 0.4, 0.6]) {
      for (let i = 0; i < 8; i++) {
        const [x, z] = [this.x + Math.sin((i * Math.PI) / 4) * r, this.z + Math.cos((i * Math.PI) / 4) * r];
        const f = this.ground.height(x, z, before, 0.25, before - this.y + 0.02);
        if (!f) continue;
        this.x = x;
        this.z = z;
        this.land(f);
        return;
      }
    }
    if (this.y < -0.2) {
      this.sunk = true;
      this.air = false;
      this.onSink();
    }
  }
  private land(f: { y: number; wet: boolean }) {
    const impact = -this.vy;
    this.y = this.base = f.y;
    this.vy = 0;
    this.air = this.flung = false;
    this.wet = f.wet;
    this.squash = Math.min(1, impact / 5.2);
    this.onLand(impact);
  }

  private advance(dx: number, dz: number) {
    const reach = Math.hypot(dx, dz);
    if (reach < 1e-6) return;
    const ok = (x: number, z: number) => {
      if (!this.air) return this.ground.height(x, z, this.y) !== null;
      // In the air anything goes, except into the side of a higher terrace.
      const f = this.ground.height(x, z, this.y, 1.7, 99);
      return !f || f.y < this.y + 0.3;
    };
    const put = ([x, z]: [number, number]) => {
      this.x = x;
      this.z = z;
    };
    // Straight ahead, or along whichever edge leaves the most progress.
    for (const turn of [0, 0.35, -0.35, 0.75, -0.75, 1.15, -1.15, 1.45, -1.45]) {
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const nx = this.x + (dx * c - dz * s) * c;
      const nz = this.z + (dx * s + dz * c) * c;
      const [rx, rz] = this.ground.resolve(nx, nz, this.air ? this.base : this.y, Player.radius);
      if (!ok(rx, rz)) continue;
      const gain = ((rx - this.x) * dx + (rz - this.z) * dz) / reach ** 2;
      return put((gain < 0.3 && !this.air && this.aside(dx / reach, dz / reach, reach, ok)) || [rx, rz]);
    }
    const way = !this.air && this.aside(dx / reach, dz / reach, reach, ok);
    if (way) put(way);
  }

  /** Something narrow is in the way, a post, a corner or a missing slab: a step to the side on which the way goes on. */
  private aside(ux: number, uz: number, reach: number, ok: (x: number, z: number) => boolean): [number, number] | null {
    const { x, z, y } = this;
    const push = (px: number, pz: number) => this.ground.resolve(px, pz, y, Player.radius);
    const brink = !ok(x + ux * 0.45, z + uz * 0.45);
    for (const far of [0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) {
      for (const side of [1, -1]) {
        const [sx, sz] = [side * uz, -side * ux];
        // Whoever walks up to something wider means to stand before it, unless there is water ahead or on the other side.
        if (far > 0.65 && !brink && ok(x - sx * far, z - sz * far)) continue;
        // A wall would be in the way again a little farther on.
        const open = [0.45, 0.95].every((on) => {
          const [px, pz] = [x + sx * far + ux * on, z + sz * far + uz * on];
          const [rx, rz] = push(px, pz);
          return Math.hypot(rx - px, rz - pz) < 0.03 && ok(px, pz);
        });
        if (!open) continue;
        const step = Math.min(reach * 0.6, far);
        for (const [a, b] of [[0.9, 0.44], [1, 0], [0.9, -0.44]]) {
          const to = push(x + (sx * a + ux * b) * step, z + (sz * a + uz * b) * step);
          if (ok(...to) && (to[0] - x) * sx + (to[1] - z) * sz > step * 0.3) return to;
        }
      }
    }
    return null;
  }
}
