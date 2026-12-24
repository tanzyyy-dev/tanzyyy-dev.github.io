import { clamp } from '../core/director';
import type { Deep } from '../deep/deep';
import type { Stage } from '../stage';
import { ISLAND, PLAZA } from './plan';

/**
 * The pool in the middle, for whoever already has a dog: something shines at its
 * bottom, and a jump into it does not lead back to the edge but down.
 */
export class Depths {
  private deep: Deep | null = null;
  private asked = false;
  private told = 0;
  private bell = 3;

  constructor(private s: Stage) {
    s.onFrame.push((dt) => this.update(dt));
  }

  /** Is the way down open? */
  private get open() {
    const { save, arena } = this.s;
    return !!save.pup && save.done && !arena;
  }

  /** Whoever falls into the water here goes down; false leaves them to the sea. */
  take() {
    const { player } = this.s;
    const r = Math.hypot(player.x, player.z);
    if (!this.open || !this.deep || r < ISLAND.r - 0.5 || r > PLAZA.r0 + 1) return false;
    void this.deep.dive();
    return true;
  }

  private update(dt: number) {
    const { s } = this;
    const { player, sea } = s;
    const glow = sea.uniforms.uBelow;
    const r = Math.hypot(player.x, player.z);
    const near = this.open && r < 46;
    glow.value += ((near && this.deep ? 1 : 0) - glow.value) * (1 - Math.exp(-dt * 0.9));
    if (!near || !s.walking) return;
    if (!this.asked) {
      this.asked = true;
      import('../deep/deep').then((m) => {
        this.deep = new m.Deep(s);
        return this.deep.prepare();
      }).catch(() => {
        // Perhaps only the connection: ask again later. Until then the pool is a pool.
        this.deep = null;
        setTimeout(() => (this.asked = false), 6000);
      });
    }
    if (!this.deep || s.director.playing) return;
    this.bell -= dt;
    if (this.bell < 0) {
      this.bell = 5 + Math.random() * 6;
      const a = Math.random() * Math.PI * 2;
      const at = { x: Math.sin(a) * 8.5, y: 0, z: Math.cos(a) * 8.5 };
      sea.ring(at.x, at.z, 0.35);
      s.sound.note('glass', [69, 74, 81][Math.floor(Math.random() * 3)], { gain: 0.16 * clamp((34 - r) / 14), at, reach: 14, echo: 1 });
    }
    // Said once a visit, and only for as long as nobody has been down there.
    if (s.save.sea === undefined && this.told < 2 && r < 24 && r > ISLAND.r && !s.ui.asking) {
      if (!this.told) {
        this.told = 1;
        s.ui.say(s.text.deep.call, 6);
        void s.director.wait(3).then(() => {
          if (s.save.sea === undefined && this.open && !s.ui.asking) s.ui.hint(s.text.deep.jump);
          void s.director.wait(9).then(() => {
            this.told = 2;
            if (this.open) s.ui.hint(null);
          });
        });
      }
    }
  }
}
