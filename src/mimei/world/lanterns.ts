import { Glow, GLOW } from '../beast/glow';
import type { Stage } from '../stage';
import { PLAZA, axisAngle } from './plan';
import { Signs } from './signs';

const { sin, cos, hypot, atan2, random } = Math;
const RADIUS = 26.2;

interface Way {
  /** The work whose gate it stands beside; the seventh stands beside the causeway. */
  k: number;
  /** Loads what lies behind it. */
  load: () => Promise<() => Promise<void>>;
  known: () => boolean;
  text: { call: string; place: string; kind: string };
}

/**
 * Lanterns around the plaza, one beside the gate of every work. In the morning,
 * for whoever has a dog, some of them go on burning: touching one leads to a
 * world of its own.
 */
export class Lanterns {
  glow = new Glow(24);
  /** Where each of them leads, written above it. */
  signs: Signs;
  private ways: Way[];
  private near: Way | null = null;
  private told = false;
  private spark = 0;
  private ready = new Map<Way, () => Promise<void>>();
  private asked = new Set<Way>();
  private going = false;

  constructor(private s: Stage) {
    this.ways = [{
      k: 1,
      known: () => !!s.save.songs,
      text: s.text.song,
      load: async () => {
        const { Hall } = await import('../song/hall');
        const h = new Hall(s);
        await h.prepare();
        return () => h.enter();
      },
    }, {
      k: 2,
      known: () => !!s.save.dog,
      text: s.text.dress,
      load: async () => {
        const { Room } = await import('../dress/room');
        const r = new Room(s);
        await r.prepare();
        return () => r.enter();
      },
    }, {
      k: 3,
      known: () => !!s.save.race,
      text: s.text.race,
      load: async () => {
        const { Race } = await import('../race/race');
        const r = new Race(s);
        await r.prepare();
        return () => r.enter();
      },
    }, {
      k: 4,
      known: () => !!s.save.parade,
      text: s.text.parade,
      load: async () => {
        const { Parade } = await import('../parade/parade');
        const p = new Parade(s);
        await p.prepare();
        return () => p.enter();
      },
    }, {
      k: 5,
      known: () => !!s.save.words,
      text: s.text.words,
      load: async () => {
        const { Scatter } = await import('../words/scatter');
        const w = new Scatter(s);
        await w.prepare();
        return () => w.enter();
      },
    }, {
      k: 6,
      known: () => !!s.save.climb,
      text: s.text.climb,
      load: async () => {
        const { Climb } = await import('../climb/climb');
        const c = new Climb(s);
        await c.prepare();
        return () => c.enter();
      },
    }, {
      k: 7,
      known: () => !!s.save.romp,
      text: s.text.romp,
      load: async () => {
        const { Romp } = await import('../romp/romp');
        const r = new Romp(s);
        await r.prepare();
        return () => r.enter();
      },
    }];
    this.signs = new Signs(this.ways.map((w) => ({ at: Lanterns.at(w.k), name: w.text.place, kind: w.text.kind })));
    s.onFrame.push((dt) => this.update(dt));
  }

  static at(k: number) {
    const a = axisAngle(k - 0.5);
    return { x: sin(a) * RADIUS, y: PLAZA.y + 1, z: cos(a) * RADIUS };
  }
  /** A step in front of it. */
  static before(k: number): [number, number, number] {
    const a = axisAngle(k - 0.5);
    return [sin(a) * (RADIUS - 3.4), cos(a) * (RADIUS - 3.4), a];
  }

  private fetch(w: Way) {
    if (this.asked.has(w)) return;
    this.asked.add(w);
    w.load().then((go) => this.ready.set(w, go)).catch(() => {
      // Perhaps only the connection: ask again later.
      setTimeout(() => this.asked.delete(w), 6000);
    });
  }

  private update(dt: number) {
    const { s, glow } = this;
    const { player, save } = s;
    const open = !!save.pup && save.done && !s.arena;
    glow.points.visible = open;
    this.signs.show(open && s.walking, dt, player);
    if (!open || !s.walking) {
      if (this.near) this.leave();
      return;
    }
    glow.begin();
    this.spark -= dt;
    let near: Way | null = null;
    for (const w of this.ways) {
      const p = Lanterns.at(w.k);
      const away = hypot(player.x - p.x, player.z - p.z);
      const beat = 0.85 + 0.15 * sin(s.time * 2.2 + w.k);
      glow.add(p, 1.5, 1.5 * beat, GLOW.light, w.k);
      glow.add(p, 0.5, 2 * beat, GLOW.light, w.k + 1);
      if (away > 40) continue;
      this.fetch(w);
      if (this.spark < 0) s.spray.burst(p, { count: 2, out: 0.12, up: 0.7, wide: 0.08, size: 0.03, glow: 1, weight: 0.01, life: 3.2 });
      if (away < (this.near === w ? 3 : 2.5)) near = w;
      if (away < 9 && !this.told && !w.known() && !s.director.playing && !s.ui.asking) {
        this.told = true;
        s.ui.say(w.text.call, 5);
      }
    }
    if (this.spark < 0) this.spark = 0.35 + random() * 0.3;
    glow.end();
    if (near && !this.ready.has(near)) near = null;
    if (s.director.playing || this.going) near = null;
    if (near === this.near) return;
    if (!near) this.leave();
    else if (!s.ui.asking) {
      this.near = near;
      const w = near;
      s.ui.ask([[s.text.into(w.text.place), () => void this.enter(w)]]);
    }
  }
  private leave() {
    this.near = null;
    if (!this.going) this.s.ui.ask(null);
  }

  /** Through one of them without walking there. Whatever does not arrive leaves the visitor in front of it. */
  async straight(k: number) {
    const w = this.ways.find((q) => q.k === k)!;
    const { s } = this;
    this.going = true;
    await s.director.scene(async () => {
      s.input.release();
      await s.fade(0, 0.5);
      s.stand(...Lanterns.before(k), 1.2);
      for (const until = performance.now() + 20000; performance.now() < until && !(this.ready.has(w) && s.companion);) {
        this.fetch(w);
        await s.director.wait(0.1);
      }
      if (!this.ready.has(w) || !s.companion) await s.fade(1, 0.8);
    });
    this.going = false;
    if (this.ready.has(w) && s.companion) await this.enter(w);
  }

  private async enter(w: Way) {
    if (this.going) return;
    this.going = true;
    this.near = null;
    const { s } = this;
    const p = Lanterns.at(w.k);
    s.player.goal = null;
    s.player.heading = atan2(p.x - s.player.x, p.z - s.player.z);
    s.sound.play('flame', { gain: 0.5, at: p });
    s.spray.burst(p, { count: 60, out: 0.7, up: 1.6, wide: 0.1, size: 0.03, glow: 1, weight: 0.1, life: 1.8 });
    try {
      await this.ready.get(w)!();
    } finally {
      this.going = false;
    }
  }
}
