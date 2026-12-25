import { Group, type Vector3 } from 'three';
import type { Framing } from '../core/rig';
import type { Save } from '../core/state';
import type { Stage } from '../stage';
import type { WorkText } from '../ui/text';

/** One exhibited work. `k` is the axis it stands on; 0 is the centre. */
export abstract class Work {
  abstract readonly k: number;
  group = new Group();
  awake = false;
  /** Walking speed limit inside the work. */
  pace?: number;
  /** Brightness of the companion light inside the work. */
  glow?: number;
  framing?: Framing;
  /** Strength of the lamp that was baked for this place, 0 to 1, and its colour. */
  light = 0;
  hue: [number, number, number] | null = null;

  constructor(protected s: Stage) {}

  label(): WorkText {
    return this.k ? this.s.text.works[this.k] : this.s.text.centre;
  }
  /** Called every frame; `here` is true while the visitor stands in it. */
  abstract update(dt: number, here: boolean): void;
  enter?(): void;
  leave?(): void;
  /** Made of things one aims at: a finger on them never starts the walking stick. */
  firm = false;
  /** Whether a press at this point of the screen belongs to the work. */
  claims(_x: number, _y: number): boolean {
    return false;
  }
  /** A tap; true if the work has used it. */
  tap?(x: number, y: number): boolean;
  /** Unit vector that leads away from the work at this place of the world, for works that hold the camera. */
  outward?(x: number, z: number): [number, number];
  /** Holds the following camera inside this place. */
  confine?(eye: Vector3): void;
  /** Swap to simpler drawing for the reflection. */
  mirror?(on: boolean): void;
  /** Give back what is not needed until somebody comes near again. */
  giveBack?(): void;
  /** Write what should survive a reload. */
  remember?(save: Save): void;
}
