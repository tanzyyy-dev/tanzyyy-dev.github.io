type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const [MINUTE, DAY] = [60e3, 24 * 3600e3];

/** A visit that did not end by itself. */
export interface Fall { at: number; step: string; lost: boolean; build: string }
interface Kept {
  /** The step a visit on the screen has come to; null once it was left in an orderly manner. */
  open: string | null;
  /** The finale has begun and has not been played to its end. */
  risk: boolean;
  falls: Fall[];
  /** Carefully until somebody chooses otherwise. */
  forgiven: number;
  finale: 'gentle' | 'still' | null;
}
/** What was seen of one visit. */
export interface Log { build: string; from: number; steps: [step: string, ms: number][]; facts: Record<string, string>; lost: boolean }

/**
 * A page that asks too much of a device is closed by it without a word, and
 * opening it again would only repeat that. So every step is written down
 * before it is taken, and the mark goes only when the museum is left in an
 * orderly manner. Whoever finds a mark did not get beyond that step.
 */
export class Watch {
  private kept: Kept = { open: null, risk: false, falls: [], forgiven: 0, finale: null };
  readonly log: Log;
  /** What the visit before this one saw, if it was cut off. */
  readonly before: Log | null;
  /** The last visit was cut off. */
  readonly fallen: boolean;
  /** Opened carefully: something was cut off within a day. */
  readonly careful: boolean;
  private step_ = 'start';
  private seen_ = false;
  private over = false;

  /** `strict`: on this device only the end of the finale counts as its end, not that the page was put aside. */
  constructor(private shelf: Shelf | null, private build = '', private strict = false, private now = () => Date.now()) {
    const kept = this.read<Partial<Kept>>('mimei-watch');
    if (kept) {
      Object.assign(this.kept, kept);
      if (!Array.isArray(this.kept.falls)) this.kept.falls = [];
    }
    const last = this.read<Log>('mimei-log');
    // Marks of earlier builds: where they fell they did not say, but it was in the finale if the portrait was there.
    const old = ['mimei-open', 'mimei-fell', 'mimei-heavy', 'mimei-load'].filter((k) => this.get(k));
    for (const k of old) this.put(k, null);
    const cut = this.kept.open ?? (this.kept.risk && strict ? 'finale' : null);
    this.fallen = !!cut || old.includes('mimei-open');
    if (cut) this.note(cut, false);
    else if (old.length) this.note(old.some((k) => k === 'mimei-heavy' || k === 'mimei-load') || strict ? 'finale' : 'before', false);
    this.kept.open = null;
    this.kept.risk = false;
    this.careful = this.kept.falls.some((f) => f.at > this.kept.forgiven && this.now() - f.at < DAY && this.now() >= f.at);
    if (last && Array.isArray(last.steps) && (this.fallen || last.lost)) this.write('mimei-log-before', last);
    this.before = this.read<Log>('mimei-log-before');
    this.log = { build, from: this.now(), steps: [], facts: {}, lost: false };
    this.save();
  }

  /** What comes next. Written down before it is done. */
  step(name: string) {
    if (this.over) return;
    this.step_ = name;
    if (this.seen_ || this.kept.risk) this.kept.open = name;
    this.log.steps.push([name, Math.round(this.now() - this.log.from)]);
    if (this.log.steps.length > 60) this.log.steps.splice(1, 1);
    this.save();
    this.write('mimei-log', this.log);
  }
  facts(more: Record<string, string>) {
    Object.assign(this.log.facts, more);
    this.write('mimei-log', this.log);
  }
  /** On the screen, or not. */
  seen(on: boolean) {
    this.seen_ = on && !this.over;
    this.kept.open = this.seen_ || (this.kept.risk && this.strict) ? this.step_ : null;
    this.save();
  }
  /** The finale begins, or has been played to its end. */
  risk(on: boolean) {
    this.kept.risk = on;
    this.save();
  }
  /** Left through a door of the museum itself. */
  left() {
    this.kept.risk = this.seen_ = false;
    this.kept.open = null;
    this.save();
  }
  /** The picture has been taken away in plain sight. */
  fall() {
    if (this.over) return;
    this.log.lost = true;
    this.note(this.step_, true);
    this.over = true;
    this.left();
    this.write('mimei-log', this.log);
  }
  private note(step: string, lost: boolean) {
    this.kept.falls = [...this.kept.falls, { at: this.now(), step, lost, build: this.build }].slice(-12);
  }

  /** How often it was cut off in the last minutes. */
  get often() {
    return this.kept.falls.filter((f) => this.now() - f.at < 10 * MINUTE).length;
  }
  get falls(): readonly Fall[] {
    return this.kept.falls;
  }
  /** The finale was cut off here once. That is not forgotten after a day: it would be again. */
  get finaleFell() {
    return this.kept.falls.some((f) => f.step.startsWith('finale'));
  }
  /** Something about the face was too much, also outside the finale. */
  get faceFell() {
    return this.kept.falls.some((f) => f.step.includes('face'));
  }
  /** The visitor has chosen a quality and knows better. */
  chosen() {
    this.kept.forgiven = this.now();
    this.save();
  }
  get wish() {
    return this.kept.finale;
  }
  /** How the finale is to be shown from now on. To try the moving one again is to forget how it ended. */
  set wish(w: Kept['finale']) {
    this.kept.finale = w;
    if (w === 'gentle') this.kept.falls = this.kept.falls.filter((f) => !f.step.includes('face') && !f.step.startsWith('finale'));
    this.save();
  }

  private save() {
    this.write('mimei-watch', this.kept);
  }
  private read<T>(k: string): T | null {
    try {
      const v = JSON.parse(this.get(k) ?? 'null');
      return v && typeof v === 'object' ? (v as T) : null;
    } catch {
      return null;
    }
  }
  private write(k: string, v: unknown) {
    this.put(k, JSON.stringify(v));
  }
  private get(k: string) {
    try {
      return this.shelf?.getItem(k) ?? null;
    } catch {
      return null;
    }
  }
  private put(k: string, v: string | null) {
    try {
      if (v === null) this.shelf?.removeItem(k);
      else this.shelf?.setItem(k, v);
    } catch {
      // Without a memory every visit begins as the first one.
    }
  }
}
