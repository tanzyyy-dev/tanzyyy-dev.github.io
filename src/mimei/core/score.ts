import { LOOPS, type Playing, type Sound } from './sound';

/** Second of the last piece at which it falls almost silent, and at which it lets the morning in. */
const HUSH = 76;
const CODA = 106;
const PARTS = [1, 2, 3, 4, 5, 6].map((k) => `part${k}`);

interface Loop {
  playing: Playing | null;
  gain: number;
  asked: boolean;
}

/**
 * Music and air. Six parts of six different lengths run on one clock, so they
 * never meet in the same way twice. Each belongs to a work and joins when that
 * work has woken: every order of waking is a piece of its own.
 */
export class Score {
  private loops = new Map<string, Loop>();
  private from = 0;
  private mode: 'night' | 'finale' | 'day' = 'night';
  private last: Playing | null = null;
  private lastFrom = 0;
  private wait = 0;

  constructor(private sound: Sound) {}

  /** Bring a loop to this loudness, starting it in step with all others. */
  private keep(name: string, gain: number, seconds: number, bus: 'music' | 'sfx' = 'music') {
    const l = this.loops.get(name) ?? { playing: null, gain: 0, asked: false };
    this.loops.set(name, l);
    if (!l.playing && gain > 0 && !l.asked) {
      l.asked = true;
      void this.sound.load(name).then((b) => {
        l.asked = !!b;
        if (!b) return;
        l.playing = this.sound.play(name, { loop: true, gain: 0, bus, echo: 0, offset: Math.max(0, this.sound.now - this.from) % LOOPS[name] });
        l.gain = -1;
      });
    }
    if (l.playing && Math.abs(l.gain - gain) > 0.003) {
      l.gain = gain;
      l.playing.level(gain, seconds);
    }
  }

  update(dt: number, given: number[]) {
    this.wait -= dt;
    if (this.wait > 0 || !this.sound.live) return;
    this.wait = 0.25;
    if (!this.from) this.from = this.sound.now;
    const night = this.mode === 'night';
    const many = given.reduce((a, b) => a + b, 0);
    PARTS.forEach((name, i) => this.keep(name, night ? given[i + 1] * (0.86 - 0.05 * many) : 0, night ? 6 : 3));
    if (night && many > 5.5) this.sound.preload('finale', 'morning');
    this.keep('air', this.mode === 'finale' ? 0.04 : 0.1 + 0.08 * given[4], 4, 'sfx');
    this.keep('sea', given[4] * (this.mode === 'finale' ? 0.06 : 0.17), 5, 'sfx');
    const day = this.mode === 'day';
    this.keep('dawn', day && (!this.last || this.sound.now - this.lastFrom > CODA) ? 0.8 : 0, 9);
    this.keep('birds', day ? 0.2 : 0, 12, 'sfx');
  }

  /** Begin the last piece. */
  finale() {
    this.mode = 'finale';
    this.wait = 0;
    const asked = this.sound.now;
    void this.sound.load('finale').then((b) => {
      if (!b || this.mode === 'day') return;
      this.lastFrom = asked;
      this.last = this.sound.play('finale', { gain: 0.95, bus: 'music', echo: 0, offset: this.sound.now - asked });
    });
    // The night's parts have faded long before this; their memory is needed elsewhere.
    setTimeout(() => {
      for (const name of PARTS) {
        this.loops.get(name)?.playing?.stop(0.5);
        this.loops.delete(name);
      }
      this.sound.forget(...PARTS);
    }, 12000);
  }
  /** Morning: let the piece end by itself, unless it was skipped. */
  day() {
    this.mode = 'day';
    this.wait = 0;
    if (this.last && this.sound.now - this.lastFrom < HUSH - 4) {
      this.last.stop(3);
      this.last = null;
    }
  }
}
