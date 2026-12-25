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

/** Phones and tablets of Apple, whichever browser they say they run: there the graphics card is shared by all pages, and all of them can lose it. */
export const apple = ({ fingers, agent }: Device) => /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && fingers > 1);

/** Of those the ones that are no phones. They draw more, but close a page as early. */
export const tablet = (d: Device) => handheld(d) && !/iPhone|iPod|Android.*Mobile/.test(d.agent);

export const device = (): Device => ({ coarse: matchMedia('(pointer: coarse)').matches, fingers: navigator.maxTouchPoints || 0, agent: navigator.userAgent });
