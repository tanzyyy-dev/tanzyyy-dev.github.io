import { Group } from 'three';
import type { Stage } from '../stage';
import { HALLS } from './place';

/** Those who have gathered in one of the halls. */
export abstract class Gathering {
  group = new Group();
  /** They have answered the visitor, today or on another visit. */
  met = false;
  /** Called at the moment they do. */
  onMet: () => void = () => {};
  protected hall;

  constructor(protected s: Stage, readonly n: number) {
    this.hall = HALLS[n];
  }
  /** `away` is the distance of the visitor from the middle of the hall. */
  abstract update(dt: number, away: number): void;
  /** Everything as it is after they have answered. */
  abstract remember(): void;
  protected answer() {
    if (this.met) return;
    this.met = true;
    this.onMet();
  }
}
