/** What a browser tells about the thing it runs on. */
export interface Device {
  /** The first way of pointing is a finger. */
  coarse: boolean;
  /** How many fingers it can tell apart. */
  fingers: number;
  agent: string;
}

/**
 * Phones and tablets of every size get the light picture: a tablet has a large
 * screen, but hardly more memory for a page than a phone. An iPad calls itself
 * a Mac, and with a trackpad it may not even name the finger first; no Mac has
 * a touch screen, which gives it away. A laptop that can also be touched has a
 * mouse first and stays a computer.
 */
export const handheld = ({ coarse, fingers, agent }: Device) => coarse || /iPhone|iPad|iPod|Android/.test(agent) || (/Macintosh/.test(agent) && fingers > 1);

/** Of those the ones that are no phones. They draw more, but close a page as early. */
export const tablet = (d: Device) => handheld(d) && !/iPhone|iPod|Android.*Mobile/.test(d.agent);

export const device = (): Device => ({ coarse: matchMedia('(pointer: coarse)').matches, fingers: navigator.maxTouchPoints || 0, agent: navigator.userAgent });

const DAY = 24 * 3600e3;
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * A page that asks too much of a device is closed by it without a word, and
 * opening it again would only repeat that. So a mark is left while the museum
 * is on the screen and taken away when it is left in an orderly manner. Whoever
 * finds the mark opens carefully, for a day or until the visitor chooses a
 * quality.
 */
export class Watch {
  private open = 'mimei-open';
  private fell = 'mimei-fell';
  private load = 'mimei-load';
  private heavy = 'mimei-heavy';
  readonly careful: boolean;
  private over = false;
  constructor(private shelf: Shelf | null, private now = () => Date.now()) {
    if (this.get(this.open)) this.note();
    this.put(this.open, null);
    this.put(this.load, null);
    const since = this.now() - Number(this.get(this.fell) ?? NaN);
    this.careful = since >= 0 && since < DAY;
    if (!this.careful) this.put(this.fell, null);
  }
  /** On the screen, or not. */
  seen(on: boolean) {
    this.put(this.open, on && !this.over ? '1' : null);
  }
  /** The picture has been taken away in plain sight. */
  fall() {
    this.over = true;
    this.put(this.open, null);
    this.note();
  }
  private note() {
    this.put(this.fell, String(this.now()));
    if (this.get(this.load)) this.put(this.heavy, '1');
  }
  chosen(high = false) {
    this.put(this.fell, null);
    if (high) this.put(this.heavy, null);
  }
  /** The heaviest thing of all, the fine portrait of the finale, is there or not. */
  bearing(on: boolean) {
    this.put(this.load, on ? '1' : null);
  }
  /** It was too much once, and that is not forgotten after a day: it would be again. */
  get tooHeavy() {
    return this.careful || !!this.get(this.heavy);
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
