import { SONGS, song } from '../song/songs';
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
  private mode: 'night' | 'finale' | 'day' | 'hunt' | 'deep' | 'race' | 'song' = 'night';
  /** The fight: 0 is silence, 1 the drums, 2 the dance they turn into, 3 what is heard in a dream. */
  private heat = 0;
  private dance: Playing | null = null;
  private small: Playing | null = null;
  private chase: Playing | null = null;
  /** The birds stay. */
  private singing = false;
  /** The music of the day keeps quiet until then. */
  private hold = 0;
  private last: Playing | null = null;
  private lastFrom = 0;
  private wait = 0;

  /** The piece of the morning; whoever has been in the ring of stones may have wished for another. */
  private tune = song();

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
        l.playing = this.sound.play(name, { loop: true, gain: 0, bus, echo: 0, offset: Math.max(0, this.sound.now - this.from) % (LOOPS[name] ?? b.duration) });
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
    const day = this.mode === 'day';
    const hunt = this.mode === 'hunt';
    const deep = this.mode === 'deep';
    const away = deep || this.mode === 'race' || this.mode === 'song';
    const open = day && this.sound.now >= this.hold && (!this.last || this.sound.now - this.lastFrom > CODA);
    const tuned = (name: string) => (open && this.tune.files.includes(name) ? this.tune.gain * 0.95 : 0);
    const many = given.reduce((a, b) => a + b, 0);
    PARTS.forEach((name, i) => this.keep(name, night ? given[i + 1] * (0.86 - 0.05 * many) : tuned(name), night ? 6 : away ? 1.2 : 3));
    if (night && many > 5.5) this.sound.preload('finale', 'sparrows');
    this.keep('air', deep ? 0 : this.mode === 'finale' || hunt ? 0.04 : 0.1 + 0.08 * given[4], 4, 'sfx');
    this.keep('sea', deep ? 0 : given[4] * (this.mode === 'finale' ? 0.06 : 0.17), 5, 'sfx');
    for (const { files } of SONGS) if (files.length === 1 && files[0] !== 'deep') this.keep(files[0], tuned(files[0]), hunt ? 0.6 : away ? 1.2 : 9);
    this.keep('deep', deep ? 0.6 : tuned('deep'), deep || day ? 8 : 1.5);
    this.keep('under', deep ? 0.5 : 0, deep ? 1.5 : 0.8, 'sfx');
    this.keep('birds', day || (this.singing && this.mode === 'race') ? 0.2 : 0, hunt ? 0.4 : away ? 0.6 : 12, 'sfx');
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
  /** The morning has been eaten: silence first, then drums, and in the second half a dance. */
  hunt(heat: number) {
    this.mode = 'hunt';
    this.wait = 0;
    this.last?.stop(0.5);
    this.small?.stop(0.5);
    this.last = this.small = null;
    this.hold = 0;
    this.strike(heat);
  }
  /** Under water nothing of the day can be heard. */
  dive() {
    this.mode = 'deep';
    this.wait = 0;
    this.small?.stop(1);
    this.last?.stop(1);
    this.small = this.last = null;
    this.hold = 0;
  }
  /** Night again, and quiet, until somebody runs. */
  race(running: boolean, piece: 'race' | 'words' | 'climb' | 'romp' = 'race') {
    this.mode = 'race';
    this.singing = running && piece === 'romp';
    this.wait = 0;
    this.small?.stop(1);
    this.last?.stop(1);
    this.small = this.last = null;
    this.hold = 0;
    this.chase?.stop(0.8);
    this.chase = null;
    if (!running) return;
    void this.sound.load(piece).then((b) => {
      if (b && this.mode === 'race' && !this.chase) this.chase = this.sound.play(piece, { loop: true, gain: 0.62, bus: 'music', echo: 0, attack: 0.02 });
    });
  }
  /** Only the sea: whoever is here chooses what else there is to hear. */
  songs() {
    this.race(false);
    this.mode = 'song';
  }
  /** What the morning shall sound like from now on. */
  choose(id?: string) {
    const next = song(id);
    if (next === this.tune) return;
    this.release(this.tune.files);
    this.tune = next;
    this.wait = 0;
  }
  /** Whether the morning needs these recordings again. */
  needs(name: string) {
    return this.tune.files.includes(name);
  }
  private release(files: string[]) {
    for (const f of files) {
      this.loops.get(f)?.playing?.stop(1.2);
      this.loops.delete(f);
    }
    this.sound.forget(...files);
  }
  private strike(heat: number) {
    if (heat === this.heat) return;
    this.heat = heat;
    this.dance?.stop(heat ? 0.4 : 1.2);
    this.dance = null;
    if (!heat) return;
    // Always from its first beat, which falls together with whatever happens on the water.
    const piece = heat > 2 ? 'dream' : `battle${heat}`;
    void this.sound.load(piece).then((b) => {
      if (b && this.heat === heat && !this.dance) this.dance = this.sound.play(piece, { gain: 0.5, bus: 'music', echo: 0, loop: true, attack: 0.01 });
    });
  }
  /** The little piece of the small dog, once. The day waits for its end. */
  little() {
    this.small = this.sound.play('small', { gain: 0.58, bus: 'music', echo: 0.15 });
    this.hold = this.sound.now + 34;
  }
  /** Morning: let the piece end by itself, unless it was skipped. Its music may follow later than its birds. */
  day(after?: number) {
    this.mode = 'day';
    this.wait = 0;
    this.chase?.stop(2.5);
    this.chase = null;
    this.strike(0);
    if (after !== undefined) this.hold = this.sound.now + after;
    if (this.last && this.sound.now - this.lastFrom < HUSH - 4) {
      this.last.stop(3);
      this.last = null;
    }
  }
}
