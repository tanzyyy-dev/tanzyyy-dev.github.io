import { Vector3 } from 'three';
import type { View } from '../core/rig';
import type { Stage } from '../stage';
import { SCENE, UP, frame, moment, rad, type Finale } from './scene';
import { EYES } from './worn';

/**
 * The same scene for devices without the memory for the fine portrait: she
 * plays it with the face she walks about in afterwards. Nothing is fetched or
 * built for it that the morning does not need anyway.
 */
export class Gentle implements Finale {
  readonly length = SCENE;
  private on = false;
  private eye = new Vector3();
  private lamp = new Vector3();
  constructor(private s: Stage) {}

  play(t: number, view: View) {
    const { s, eye, lamp } = this;
    const m = moment(t, s.settings.calm);
    const p = s.player;
    if (!this.on) {
      this.on = true;
      s.portrait = this;
      s.lamp.size = 0.16;
    }
    s.dawn(m.dawn);
    p.heading = m.turn * rad;
    frame(s, m, lamp.copy(EYES).applyAxisAngle(UP, p.heading).toArray(), view, eye);
    s.lamp.jump(lamp.fromArray(m.lamp).multiplyScalar(0.001).add(EYES).applyAxisAngle(UP, p.heading).add(this.floor.set(p.x, p.y, p.z)));
    s.figure.act({ nod: m.nod * rad, open: m.open / 0.9, smile: m.smile, meet: m.meet, veil: EYES.y + m.veil * 0.001 });
    return m.fade;
  }
  private floor = new Vector3();

  leave() {
    if (!this.on) return;
    const { s } = this;
    this.on = false;
    s.portrait = null;
    s.lamp.size = 1;
    s.player.heading = 0;
    s.figure.act(null);
  }
  /** The size of the picture is looked after as everywhere else. */
  pace(ms: number) {
    return this.s.settings.quality === 'auto' && this.s.engine.pace(ms);
  }
}
