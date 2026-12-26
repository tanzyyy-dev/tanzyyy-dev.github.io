type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/**
 * done: came to its end; error, timeout, lost: it was seen how it failed; left:
 * somebody closed the page; cut: the page was gone without a word, which is
 * what a browser that has fallen leaves behind.
 */
export type Status = 'running' | 'done' | 'error' | 'timeout' | 'lost' | 'left' | 'cut';
export interface Head {
  id: string;
  test: string;
  query: string;
  build: string;
  started: number;
  /** When something was written last. */
  at: number;
  status: Status;
  why?: string;
  /** What was begun last, what came to its end last, and everything begun that has no end. */
  begun: string;
  ended: string;
  open: string[];
  facts: Record<string, unknown>;
  /** Numbers that are written over again and again. */
  count: Record<string, number | string>;
  entries: number;
  dropped: number;
}
export type Entry = [ms: number, kind: 'begin' | 'end' | 'note', what: string, more?: unknown];

const PREFIX = 'mimei-debug:';
/** Entries that are written together: only the last few are written again. */
const PAGE = 20;
const MOST = 1600;
const RUNS = 24;

/** The same once more, written through to the disk: what the shelf holds may still be on its way there when everything stops. */
class Vault {
  private db: Promise<IDBDatabase | null>;
  private last: Promise<void> = Promise.resolve();
  constructor() {
    this.db = new Promise((done) => {
      try {
        const r = indexedDB.open('mimei-debug', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('runs');
        r.onsuccess = () => done(r.result);
        r.onerror = r.onblocked = () => done(null);
      } catch {
        done(null);
      }
    });
  }
  private async with<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void) {
    const db = await this.db;
    if (!db) return undefined;
    return new Promise<T | undefined>((done) => {
      try {
        const t = db.transaction('runs', mode, { durability: 'strict' });
        const r = fn(t.objectStore('runs'));
        t.oncomplete = () => done(r ? r.result : undefined);
        t.onerror = t.onabort = () => done(undefined);
      } catch {
        done(undefined);
      }
    });
  }
  put(k: string, v: string | null) {
    this.last = this.with('readwrite', (s) => void (v === null ? s.delete(k) : s.put(v, k))).then(() => {});
  }
  settled() {
    return this.last;
  }
  async all() {
    const keys = ((await this.with('readonly', (s) => s.getAllKeys())) ?? []) as string[];
    const values = ((await this.with('readonly', (s) => s.getAll())) ?? []) as string[];
    return keys.map((k, i) => [k, values[i]] as const);
  }
}

/**
 * What a test was doing, written down before it is done. Every run has its own
 * places on the shelf, and only the run itself writes there: nothing that goes
 * on beside it, and no later run, can cover up what it came to.
 */
export class Journal {
  private head: Head;
  private page: Entry[] = [];
  private closed = false;

  constructor(private shelf: Shelf | null, test: string, query: string, build: string, private vault: Vault | null = null, private now = () => Date.now()) {
    const at = now();
    this.head = { id: `${at.toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`, test, query, build, started: at, at, status: 'running', begun: '', ended: '', open: [], facts: {}, count: {}, entries: 0, dropped: 0 };
    this.prune();
    this.save();
  }

  get id() {
    return this.head.id;
  }
  begin(what: string, more?: unknown) {
    if (this.closed) return;
    this.head.begun = what;
    this.head.open.push(what);
    this.add('begin', what, more);
  }
  end(what: string, more?: unknown) {
    if (this.closed) return;
    this.head.ended = what;
    const i = this.head.open.lastIndexOf(what);
    if (i >= 0) this.head.open.splice(i, 1);
    this.add('end', what, more);
  }
  note(what: string, more?: unknown) {
    if (!this.closed) this.add('note', what, more);
  }
  facts(more: Record<string, unknown>) {
    if (this.closed) return;
    Object.assign(this.head.facts, more);
    this.save();
  }
  /** Small and written over: how many pictures there were, and how large they are. */
  count(more: Record<string, number | string>) {
    if (this.closed) return;
    Object.assign(this.head.count, more);
    this.save();
  }
  close(status: Exclude<Status, 'running'>, why?: string) {
    if (this.closed) return;
    this.head.status = status;
    if (why) this.head.why = why;
    this.save();
    this.closed = true;
  }
  /** Everything so far is on the disk, or cannot be brought there. */
  async sure() {
    if (this.vault) await Promise.race([this.vault.settled(), new Promise((r) => setTimeout(r, 1500))]);
  }

  private add(kind: Entry[1], what: string, more?: unknown) {
    const { head } = this;
    if (head.entries >= MOST) {
      head.dropped++;
      this.save();
      return;
    }
    const entry: Entry = [this.now() - head.started, kind, what];
    if (more !== undefined) entry.push(more);
    this.page.push(entry);
    head.entries++;
    this.put(`${PREFIX}${head.id}:${Math.floor((head.entries - 1) / PAGE)}`, this.page);
    if (this.page.length >= PAGE) this.page = [];
    this.save();
  }
  private save() {
    this.head.at = this.now();
    this.put(`${PREFIX}${this.head.id}`, this.head);
  }
  private put(k: string, v: unknown) {
    const s = JSON.stringify(v);
    try {
      this.shelf?.setItem(k, s);
    } catch {
      // Full or refused: the vault may still take it.
    }
    this.vault?.put(k, s);
  }
  private prune() {
    if (this.shelf) for (const { id } of Journal.list(this.shelf).slice(RUNS - 1)) Journal.drop(this.shelf, id, this.vault);
  }

  /* -------------------------------------------------------- reading them */

  private static keys(shelf: Shelf) {
    return Array.from({ length: shelf.length }, (_, i) => shelf.key(i)!).filter((k) => k.startsWith(PREFIX));
  }
  /** The latest first. */
  static list(shelf: Shelf): Head[] {
    return Journal.keys(shelf).filter((k) => !k.slice(PREFIX.length).includes(':')).flatMap((k) => {
      try {
        const h = JSON.parse(shelf.getItem(k)!) as Head;
        return h.id && h.status ? [h] : [];
      } catch {
        return [];
      }
    }).sort((a, b) => b.started - a.started);
  }
  static entries(shelf: Shelf, id: string): Entry[] {
    const all: Entry[] = [];
    for (let n = 0; ; n++) {
      const s = shelf.getItem(`${PREFIX}${id}:${n}`);
      if (!s) return all;
      try {
        all.push(...(JSON.parse(s) as Entry[]));
      } catch {
        return all;
      }
    }
  }
  static drop(shelf: Shelf, id: string, vault: Vault | null = null) {
    for (const k of Journal.keys(shelf)) if (k === PREFIX + id || k.startsWith(`${PREFIX}${id}:`)) {
      shelf.removeItem(k);
      vault?.put(k, null);
    }
  }
  /** Runs that never came to an end were cut off; `ended` are those found now. */
  static recover(shelf: Shelf): Head[] {
    const cut = Journal.list(shelf).filter((h) => h.status === 'running');
    for (const h of cut) shelf.setItem(PREFIX + h.id, JSON.stringify(Object.assign(h, { status: 'cut' })));
    return cut;
  }
  /** What only the vault still has goes back to the shelf. */
  static async restore(shelf: Shelf, vault: Vault) {
    for (const [k, v] of await vault.all()) {
      const have = shelf.getItem(k);
      const longer = () => {
        try {
          const [a, b] = [JSON.parse(have!), JSON.parse(v)];
          return Array.isArray(b) ? b.length > a.length : b.at > a.at;
        } catch {
          return true;
        }
      };
      if (have === null || longer()) shelf.setItem(k, v);
    }
  }
  static text(h: Head, entries: Entry[]) {
    const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
    return [
      `[${h.test}] ${h.status.toUpperCase()}${h.why ? `: ${h.why}` : ''}`,
      `run ${h.id}  build ${h.build}  ${new Date(h.started).toLocaleString()}  +${((h.at - h.started) / 1000).toFixed(1)}s`,
      `query: ${h.query}`,
      `last begun: ${h.begun || '-'}`,
      `last ended: ${h.ended || '-'}`,
      `begun and not ended: ${h.open.join(' > ') || '-'}`,
      ...Object.entries(h.facts).map(([k, v]) => `${k}: ${show(v)}`),
      `count: ${Object.entries(h.count).map(([k, v]) => `${k} ${v}`).join(', ') || '-'}`,
      ...(h.dropped ? [`entries left out: ${h.dropped}`] : []),
      '',
      ...entries.map(([ms, kind, what, more]) => `${(ms / 1000).toFixed(2).padStart(8)}  ${kind.padEnd(5)}  ${what}${more === undefined ? '' : `  ${show(more)}`}`),
    ].join('\n');
  }
}
export const vault = () => (typeof indexedDB === 'undefined' ? null : new Vault());
export type { Vault };
