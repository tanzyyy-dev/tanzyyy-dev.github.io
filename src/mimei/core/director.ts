/** Staged events told as async functions, driven by the frame loop. */
export const ease = (t: number) => t * t * (3 - 2 * t);
export const easeInOut = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

interface Cue {
  t: number;
  length: number;
  draw: (t: number) => void;
  done: () => void;
}

export class Director {
  private cues: Cue[] = [];
  /** More than 1 while the visitor is skipping ahead. */
  rate = 1;
  playing = false;

  update(dt: number) {
    const step = dt * this.rate;
    for (const c of [...this.cues]) {
      c.t += step;
      const t = c.length > 0 ? Math.min(1, c.t / c.length) : 1;
      c.draw(t);
      if (t >= 1) {
        this.cues.splice(this.cues.indexOf(c), 1);
        c.done();
      }
    }
  }

  to(length: number, draw: (t: number) => void) {
    return new Promise<void>((done) => this.cues.push({ t: 0, length, draw, done }));
  }

  wait(length: number) {
    return this.to(length, () => {});
  }

  /** Only one scene plays at a time; a second one waits for the first, however that one ends. */
  private last: Promise<void> = Promise.resolve();
  scene(fn: () => Promise<void>) {
    const play = async () => {
      this.playing = true;
      try {
        await fn();
      } finally {
        this.playing = false;
        this.rate = 1;
      }
    };
    this.last = this.last.then(play, play);
    return this.last;
  }

  skip() {
    if (this.playing) this.rate = 14;
  }
}
