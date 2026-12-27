import type { Object3D } from 'three';
import { qualityOf } from '../core/engine';
import { asked, gpu, settle } from '../core/gpu';
import { Bench, VIEWS, type Thing, type Which } from './bench';
import { about } from './follow';
import { alter, Hunt, HUNT, reform, simpler } from './hunt';
import { drawn, estimate, inspect, nameOf, type Drawn } from './inspect';
import { Journal, vault, type Head } from './journal';
import { PARTS, SETS, partsOf } from './parts';
import { Tail } from './tail';
import { Probe } from './probe';

/*
 * `?debug`: a workshop, not a part of the museum. Opening it asks nothing of the
 * graphics card, so it can be read after everything has fallen. Every test has a
 * page of its own, and none begins before somebody presses the button.
 */
const q = new URLSearchParams(location.search);
const test = q.get('test');
const shelf = (() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})();
const safe = vault();
const build = document.body.dataset.build ?? '';
const QUEUE = 'mimei-debug-queue';
const hunt = new Hunt(shelf, () => (shelf ? Journal.list(shelf) : []));
/** Which try of the hunt this page is. */
const turn = q.has('hunt') ? Number(q.get('hunt')) : null;

const CSS = `
  html, body { overflow: auto !important; height: auto; background: #101113; }
  #lab { font: 15px/1.7 system-ui, sans-serif; color: #e8e7e3; max-width: 880px; margin: 0 auto; padding: max(20px, env(safe-area-inset-top)) 18px 80px; }
  #lab h1 { font-size: 21px; margin: 0 0 4px; } #lab h2 { font-size: 16px; margin: 30px 0 8px; } #lab p { margin: 6px 0; color: #b9b8b3; }
  #lab a, #lab button { font: inherit; display: inline-flex; align-items: center; min-height: 44px; padding: 4px 14px; margin: 4px 6px 4px 0; color: #fff; background: #26282c; border: 1px solid #4a4d53; border-radius: 6px; text-decoration: none; cursor: pointer; }
  #lab .go { background: #a53b26; border-color: #c9553f; font-weight: 600; }
  #lab .warn { border-left: 4px solid #d8a13a; padding: 6px 12px; background: #1c1b17; color: #eee6d2; }
  #lab pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.55 ui-monospace, Menlo, monospace; background: #17181b; padding: 12px; border-radius: 6px; user-select: text; -webkit-user-select: text; }
  #lab summary { min-height: 40px; cursor: pointer; padding: 6px 0; } #lab .done { color: #8fc98f; } #lab .bad { color: #ef8d7a; } #lab .off { color: #b9b8b3; }
  #bench { position: fixed; inset: 0; width: 100vw; height: 100vh; height: 100dvh; display: block; touch-action: none; }
  #state { position: fixed; left: 12px; right: 12px; bottom: max(12px, env(safe-area-inset-bottom)); font: 13px/1.5 ui-monospace, Menlo, monospace; color: #fff; background: rgb(0 0 0 / .62); padding: 8px 12px; border-radius: 6px; white-space: pre-wrap; }`;
type Child = Node | string;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Child[]) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
/** Also needed by a page that begins to draw by itself: without it the canvas has no size. */
const dress = () => document.head.append(el('style', { textContent: CSS }));
const page = (...kids: Child[]) => {
  document.title = '未明 - debug';
  dress();
  document.body.replaceChildren(el('main', { id: 'lab' }, ...kids));
};
const href = (o: Record<string, string>) => `${location.pathname}?debug${Object.entries(o).map(([k, v]) => `&${k}=${v}`).join('')}`;
const link = (label: string, o: Record<string, string>) => el('a', { href: href(o), textContent: label });
const button = (label: string, fn: () => void, className = '') => {
  const b = el('button', { type: 'button', textContent: label, className });
  b.addEventListener('click', fn);
  return b;
};

/* -------------------------------------------------------------- records */

const WORDS: Record<Head['status'], [string, string]> = {
  running: ['実行中', 'off'], done: ['最後まで描画', 'done'], error: ['例外', 'bad'], timeout: ['時間切れ', 'bad'], lost: ['context lost', 'bad'], left: ['途中で閉じた', 'off'], cut: ['異常終了', 'bad'],
};
const whole = (h: Head) => ({ ...h, entries: shelf ? Journal.entries(shelf, h.id) : [] });
const text = (h: Head) => Journal.text(h, whole(h).entries);
async function copy(b: HTMLButtonElement, s: string, pre?: HTMLElement) {
  const was = b.textContent;
  try {
    await navigator.clipboard.writeText(s);
    b.textContent = 'コピーしました';
  } catch {
    // Refused: what is shown is marked, to be copied by hand.
    if (pre) getSelection()?.selectAllChildren(pre);
    b.textContent = '選択しました';
  }
  setTimeout(() => (b.textContent = was), 2000);
}
function save(list: Head[]) {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ made: new Date().toISOString(), device: about(), runs: list.map(whole) }, null, 1)], { type: 'application/json' }));
  el('a', { href: url, download: `mimei-debug-${build}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function record(h: Head, open = false) {
  const [word, tone] = WORDS[h.status];
  const pre = el('pre');
  const box = el('details', { open }, el('summary', {}, el('span', { className: tone, textContent: word }), ` ${h.test}　${new Date(h.started).toLocaleString()}`));
  const fill = () => {
    if (!pre.textContent) pre.textContent = text(h);
  };
  if (open) fill();
  box.addEventListener('toggle', fill);
  const b: HTMLButtonElement = button('この記録をコピー', () => {
    fill();
    void copy(b, text(h), pre);
  });
  box.append(b, pre);
  return box;
}

/* ---------------------------------------------------------------- queue */

/** Tests that follow each other, each on a page of its own. It is only gone on with after an orderly end. */
const queue = {
  get list(): string[] {
    try {
      return JSON.parse(sessionStorage.getItem(QUEUE) ?? '[]');
    } catch {
      return [];
    }
  },
  set list(v: string[]) {
    if (v.length) sessionStorage.setItem(QUEUE, JSON.stringify(v));
    else sessionStorage.removeItem(QUEUE);
  },
};
/** Good for one page only: a page that the browser opens again by itself has none and waits for somebody. */
const TICKET = `${QUEUE}-next`;
const onward = (names: string[]) => {
  queue.list = names.slice(1);
  sessionStorage.setItem(TICKET, names[0]);
  location.assign(href({ test: names[0] }));
};
const line = (names: string[]) => () => onward(names);
/** The next try of the hunt, on a page of its own. */
const chase = () => {
  if (hunt.next === null) return location.assign(href({}));
  queue.list = [];
  sessionStorage.setItem(TICKET, `hunt:${hunt.next}`);
  location.assign(href(hunt.query(hunt.next)));
};
/** Where the hunt has got to. */
function hunting(lost: boolean) {
  const { next } = hunt;
  const told = shelf ? hunt.text() : '';
  const pre = el('pre', { textContent: told });
  const b: HTMLButtonElement = button('調査の結果をコピー', () => void copy(b, told, pre), next === null ? 'go' : '');
  const some = hunt.begun;
  return el('div', {},
    el('h2', { textContent: `調査: ${HUNT.name}（${next ?? HUNT.tries.length} / ${HUNT.tries.length}）` }),
    el('p', { textContent: next === null ? '全部終わりました。結果をコピーしてください。' : `次は「${HUNT.tries[next].label}」。1つ約25秒で、描けたら自動で次へ進みます。落ちたら、ブラウザを完全に終了し、このページを開いて「続ける」を押してください。` }),
    ...(lost && next !== null ? [el('p', { className: 'warn', textContent: 'まだブラウザを完全に終了していなければ、先に終了してください。' })] : []),
    el('div', {}, ...(next === null ? [] : [button(some ? '続ける' : '調査を始める', chase, 'go')]), ...(some ? [b, button('最初からやり直す', () => {
      hunt.again();
      location.assign(href({}));
    })] : [])),
    ...(some ? [pre] : []));
}

/* ---------------------------------------------------------------- index */

const REPRO = '/mimei/repro/two-surfaces.html?scale=1.2&dx=0.6&dy=-0.3&check=0&time=60';
/** Is it the long function that two shaders call? Taken away here, put in there; the last tells the call from the longer sum. */
const ASKED: [label: string, href: string][] = [
  ['A. フードと口から、関数呼び出しだけを消す（1分）', href({ test: 'face', view: 'near', hold: '1', time: '60', show: 'hood,mouth', alter: 'hood:own,mouth:own' })],
  ['B. 最小の描画に、長い関数の呼び出しを加える（1分）', `${REPRO}&call=1`],
  ['C. Bが落ちたときだけ: 同じ計算で、呼び出しなし（1分）', `${REPRO}&call=2`],
];
/** What the page without the museum has left, the last run of each condition. */
const apart = () => {
  const kept = ['two-surface', 'two-surface-1', 'two-surface-2'].flatMap((k) => shelf?.getItem(k) ?? []);
  return kept.length ? `[two-surfaces]\n${kept.join('\n')}` : '';
};

function index(cut: Head[]) {
  const groups = new Map<string, [string, string][]>();
  for (const [k, { label, group }] of Object.entries(PARTS)) groups.set(group, [...(groups.get(group) ?? []), [k, label]]);
  const runs = shelf ? Journal.list(shelf) : [];
  // Without the single steps: those are many, and a long text is easily cut off on its way.
  const results: HTMLButtonElement = button('試験の結果をコピー', () => void copy(results, [apart(), ...runs.slice(0, 6).map((h) => Journal.text(h, shelf ? Journal.entries(shelf, h.id).filter(([, kind, what]) => kind === 'note' || /^(finale|go on|first)/.test(what)) : []))].filter(Boolean).join('\n\n----------\n\n')));
  const all = button('全部の記録をコピー', () => void copy(all, [apart(), ...runs.map(text)].filter(Boolean).join('\n\n----------\n\n')));
  page(
    el('h1', { textContent: '未明 デバッグ' }),
    el('p', { textContent: `build ${build}。この画面はWebGLを使いません。描画は、各試験のページで「開始」を押すまで始まりません。` }),
    el('p', { className: 'warn', textContent: '試験はPCと同じ画質で描きます。iPadではブラウザ全体の表示が乱れることがあります。始める前に、ほかのページで入力中のものを保存してください。' }),
    ...(cut.length ? [fallen(cut)] : runs[0]?.status === 'lost' ? [el('p', { className: 'warn', textContent: '前回の試験で描画が失われました。まだブラウザを完全に終了していなければ、次の試験の前に終了して開き直してください。' })] : []),
    el('h2', { textContent: 'お願いする試験' }),
    el('p', { textContent: 'Aから順に、1つずつ行ってください。落ちたら、ブラウザを完全に終了してからこのページを開き直し、次へ進みます。CはBが落ちたときだけ行います。終わったら「試験の結果をコピー」を押してください。' }),
    el('div', {}, ...ASKED.map(([label, to]) => el('a', { href: to, textContent: label, className: 'go' }))),
    el('div', {}, results),
    el('h2', { textContent: '1. 単独の試験' }),
    el('div', {}, link('A. 軽い顔を1つずつ、次に1つずつ増やす（約3分）', { test: 'face', view: 'near', step: 'long' }), link('B. 軽い顔を、動きを止めて描く（1分）', { test: 'face', view: 'near', hold: '1', time: '60' }), link('C. 顔のない主人公だけを長く描く（1分）', { test: 'figure', view: 'near', time: '60' })),
    ...[...groups].flatMap(([group, list]) => [el('p', { textContent: group }), el('div', {}, ...list.map(([k, label]) => link(label, { test: k })))]),
    el('p', { textContent: 'シェーダー' }), el('div', {}, link('すべてコンパイルだけする', { test: 'shader' })),
    el('p', { textContent: '続けて行う（1つずつ別のページで描き、異常があれば止まります）' }),
    el('div', {},
      ...[...groups].map(([group, list]) => button(`${group} ${list.length}件`, line(list.map(([k]) => k)))),
      button('組み合わせ', line(Object.keys(SETS)))),
    el('h2', { textContent: '2. 組み合わせの試験' }),
    el('div', {}, ...Object.entries(SETS).map(([k, label]) => link(label, { test: k }))),
    el('h2', { textContent: '3. 未明そのもの' }),
    el('div', {}, link('終幕', { scene: 'finale' }), link('終幕の後半（顔の前から）', { scene: 'finale', from: '50' }), link('朝', { scene: 'morning' }), link('館内', { scene: 'museum' })),
    el('p', { textContent: '保存された鑑賞の記録は読むだけで、変えません。' }),
    hunting(runs[0]?.status === 'lost' || cut.length > 0),
    el('h2', { textContent: `記録（${runs.length}件）` }),
    ...(runs.length ? [el('div', {}, all, button('JSONで保存', () => save(runs)), button('記録を消す', () => {
      if (!confirm('試験の記録をすべて消します。鑑賞の記録は消えません。')) return;
      for (const h of runs) Journal.drop(shelf!, h.id, safe);
      location.assign(href({}));
    })), ...runs.map((h) => record(h))] : [el('p', { textContent: 'まだありません。' })]),
  );
}
const fallen = (cut: Head[]) => el('div', {},
  el('p', { className: 'warn', textContent: '終わらずに途切れた試験があります。表示が乱れているときは、ブラウザを完全に終了してから開き直してください。記録は残っています。' }),
  ...cut.map((h) => record(h, true)));

/* ----------------------------------------------------------------- test */

class Late extends Error {}
const within = <T>(ms: number, p: Promise<T>, what: string) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Late(`${what}: ${ms / 1000} s`)), ms))]);

/** How long each view is drawn, in seconds. */
const TIMES: Record<string, number> = { short: 5, long: 100 };
const seconds = () => TIMES[q.get('time') ?? 'short'] ?? Math.min(1800, Math.max(1, Number(q.get('time')) || 5));
const views = (): Which[] => {
  const v = VIEWS.filter((k) => k === q.get('view'));
  return v.length ? v : [...VIEWS];
};

function ask(name: string, parts: NonNullable<ReturnType<typeof partsOf>>, cut: Head[]) {
  const last = shelf ? Journal.list(shelf).find((h) => h.test === name) : undefined;
  const now = Object.fromEntries([...q].filter(([k]) => !['debug', 'test'].includes(k)));
  const go = (o: Record<string, string>) => href({ test: name, ...now, ...o });
  page(
    el('h1', { textContent: name === 'shader' ? 'シェーダーのコンパイル' : parts.map(([, p]) => p.label).join(' + ') }),
    el('p', { textContent: `test=${name}` }),
    ...(cut.length ? [fallen(cut)] : []),
    el('p', { textContent: `描き方: ${q.get('pipe') === 'direct' ? '画面へ直接（中間の画像と後処理なし）' : '共通品質（HDR、MSAA、反射、ブルーム、光芒）'}${q.get('off') ? `、外したもの: ${q.get('off')}` : ''}` }),
    el('p', { textContent: `見方: ${views().map((v) => ({ far: '通常距離', near: '近距離', finale: '終幕のカメラ' })[v]).join('、')}、それぞれ${seconds()}秒${q.has('step') ? '。先に、描くものを1つずつにして、GPUが描き終えたのを確かめながら進む' : ''}` }),
    el('div', {}, button('開始', () => void run(name, parts), 'go'), link('一覧へ', {})),
    el('h2', { textContent: '条件を変える' }),
    el('div', {}, el('a', { href: go({ step: '1' }), textContent: '1つずつ確かめながら描く' }), el('a', { href: go({ step: 'long' }), textContent: '1つずつ、次に1つずつ増やす（各12秒）' }), el('a', { href: go({ hold: '1' }), textContent: '動きを止めて描く' }), el('a', { href: go({ time: 'long' }), textContent: '長時間（各100秒）' }), el('a', { href: go({ pipe: 'direct' }), textContent: '画面へ直接描く' }),
      ...['samples', 'half', 'mirror', 'bloom', 'rays'].map((k) => el('a', { href: go({ off: k }), textContent: `${k} を外す` })), el('a', { href: go({ fence: '0' }), textContent: 'GPUの完了確認なし' })),
    ...(last && !cut.length ? [el('h2', { textContent: '前回の記録' }), record(last)] : []),
  );
}

/** `step=long`: long enough for what comes by chance, and then one more at a time until all are there. */
const LONG = q.get('step') === 'long';
const HOLD = q.has('hold');
/** Second of each view at which it is held. */
const STILL: Record<Which, number> = { far: 0, near: 0, finale: 5 };
const steps = (list: Drawn[]): Drawn[][] => (!q.has('step') ? [] : [[], ...list.map((o) => [o]), ...(LONG ? list.slice(1).map((_, i) => list.slice(0, i + 2)) : [])]);

async function run(name: string, parts: NonNullable<ReturnType<typeof partsOf>>) {
  const wish = asked(location.search);
  settle('full', wish);
  const quality = qualityOf('full');
  const direct = q.get('pipe') === 'direct';
  const book = new Journal(shelf, name, location.search, build, safe);
  dress();
  const canvas = el('canvas', { id: 'bench' });
  const state = el('div', { id: 'state' });
  document.body.replaceChildren(canvas, state);
  if (turn !== null) hunt.begin(turn, book.id);
  const say = (s: string) => (state.textContent = `${turn === null ? name : `${turn + 1} / ${HUNT.tries.length}　${HUNT.tries[turn]?.label}`}\n${s}`);
  book.facts({ device: about(), picture: { ...quality, pipe: direct ? 'direct' : 'common' }, features: { ...gpu }, leftOut: [...wish.off] });

  let bench: Bench | null = null;
  let probe: Probe | null = null;
  let stop: (e: Error) => void = () => {};
  const broken = new Promise<never>((_, no) => (stop = no));
  broken.catch(() => {});
  const tail = new Tail();
  const began = performance.now();
  let lost = false;
  let left = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    // Nothing is asked back, and nothing more is drawn.
    e.stopImmediatePropagation();
    lost = true;
    const why = (e as WebGLContextEvent).statusMessage || 'no reason given';
    book.note('context lost', why);
    if (probe) book.note('pictures', probe.last());
    book.note('last pictures', tail.tell());
    book.facts({ pace: tail.pace() });
    if (bench) {
      const faults = drawn(bench.engine.scene).flatMap((o) => inspect(o).faults.map((f) => `${nameOf(o)}: ${f}`));
      book.note('data at the loss', faults.length ? faults : 'nothing wrong found');
    }
    book.close('lost', why);
    bench?.engine.gl.setAnimationLoop(null);
    stop(new Error('context lost'));
  });
  canvas.addEventListener('webglcontextcreationerror', (e) => book.note('no context', (e as WebGLContextEvent).statusMessage));
  const hidden = () => book.note(document.hidden ? 'hidden' : 'visible');
  document.addEventListener('visibilitychange', hidden);
  addEventListener('pagehide', () => {
    left = true;
    book.close('left');
  });

  /** One piece of work: written down, brought to the disk, done, and its end written down. */
  const phase = async <T>(what: string, ms: number, fn: () => Promise<T> | T): Promise<T> => {
    say(what);
    book.begin(what);
    await book.sure();
    const r = await within(ms, Promise.race([Promise.resolve().then(fn), broken]), what);
    book.end(what);
    return r;
  };

  try {
    const b = (bench = await phase('renderer', 20e3, () => new Bench(canvas, quality, direct)));
    const { engine } = b;
    const { gl } = engine;
    probe = b.probe = new Probe(gl, book, q.get('fence') !== '0');
    Object.assign(window, { probe });
    book.facts(Probe.facts(gl.getContext() as WebGL2RenderingContext));
    const size = () => engine.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
    size();
    addEventListener('resize', size);
    const made: Thing[] = [];
    for (const [k, part] of parts) {
      made.push(await phase(`make ${k}`, 90e3, async () => {
        let step = '';
        const mark = (s: string) => {
          if (step) book.end(step);
          if (s) book.begin((step = `make ${k}: ${s}`));
        };
        const t = await part.make(b, mark);
        mark('');
        return t;
      }));
    }
    for (const t of made) b.add(t);
    const all: Object3D[] = [engine.scene];
    engine.scene.updateMatrixWorld(true);
    const list = all.flatMap(drawn);
    const named = (k: string) => {
      const names = (q.get(k) ?? '').split(',').filter(Boolean);
      return list.filter((o) => names.some((n) => nameOf(o).endsWith(`-${n}`)));
    };
    for (const how of ['dull', 'plain'] as const) for (const o of named(how)) simpler(o, how);
    for (const [key, change] of [['alter', alter], ['form', reform]] as const) for (const [piece, way] of (q.get(key) ?? '').split(',').filter(Boolean).map((k) => k.split(':'))) {
      const some = list.filter((o) => nameOf(o).endsWith(`-${piece}`));
      if (!some.length) throw new Error(`${key}: no ${piece}`);
      for (const o of some) change(o, way);
    }
    for (const o of named('last')) o.renderOrder = 9;
    /** Only these are drawn at all. */
    const shown = q.has('show') ? { of: new Set<Object3D>(list), now: new Set<Object3D>(named('show')) } : null;
    probe.alone = shown;
    const check = (when: string) => {
      const now = all.flatMap(drawn);
      const faults = now.flatMap((o) => inspect(o).faults.map((f) => `${nameOf(o)}: ${f}`));
      book.note(`data ${when}`, faults.length ? faults : `nothing wrong found in ${now.length} objects`);
    };
    check('before');
    const targets = [...(direct ? [] : [engine.main, engine.mirror, ...engine.levels.flatMap((l) => [l.a, l.b]), engine.raysTarget]), ...made.flatMap((t) => t.targets ?? [])];
    book.facts({ targets: direct ? 'screen only' : engine.facts(), estimateNotMeasured: estimate(all, targets) });
    await phase('compile', 120e3, async () => {
      for (const o of list) {
        const what = `compile ${nameOf(o)}`;
        say(what);
        probe!.about(what);
        book.begin(what);
        await Promise.race([gl.compileAsync(o, engine.camera, engine.scene), broken]);
        book.end(what);
      }
      probe!.about('');
    });
    probe.errors('compile');
    tail.watch(all);

    if (name !== 'shader') {
      let [which, since, frames, last]: [Which, number, number, number] = ['far', 0, 0, performance.now()];
      /** Pictures count: behind another window nothing is drawn, and that proves nothing. */
      const until = (n: number, s: number) => new Promise<void>((done, no) => {
        let [from, seen, idle] = [frames, frames, 0];
        const t0 = since;
        const timer = setInterval(() => {
          if (lost || left) return clearInterval(timer);
          idle = document.hidden || frames !== seen ? 0 : idle + 100;
          seen = frames;
          if (idle > 20e3) {
            clearInterval(timer);
            no(new Late('no picture for 20 s'));
          } else if (frames - from >= n && since - t0 >= s) {
            clearInterval(timer);
            done();
          }
        }, 100);
      });
      const draw = (now: number) => {
        const took = now - last;
        const dt = Math.min(0.05, Math.max(0.001, took / 1000));
        last = now;
        since += dt;
        if (gl.getContext().isContextLost()) return;
        try {
          // Held still, the eyes stay where they are as well: every picture is the same.
          b.frame(HOLD ? 0 : dt, which, HOLD ? STILL[which] : since);
          tail.add(now - began, took);
        } catch (e) {
          gl.setAnimationLoop(null);
          stop(e as Error);
          return;
        }
        frames++;
      };
      for (const v of views()) {
        [which, since] = [v, 0];
        // Whatever is under way when the picture is lost is what lost it. A loss is told late, so there is a rest after each.
        for (const some of steps(list)) {
          probe.alone = { of: new Set(list), now: new Set(some) };
          const what = `only ${some.length ? some.map(nameOf).join(' + ') : 'the passes'} ${v}`;
          await phase(what, 90e3, async () => {
            since = 0;
            tail.begin();
            last = performance.now();
            gl.setAnimationLoop(draw);
            await (LONG ? until(120, 12) : until(90, 0));
            gl.setAnimationLoop(null);
            const well = await probe!.finished();
            // The page is about to be told.
            if (gl.getContext().isContextLost()) await new Promise(() => {});
            if (!well) throw new Late('the card did not finish');
            await new Promise((go) => setTimeout(go, 500));
          });
          book.note(`pace ${what}`, tail.pace());
          probe.alone = shown;
        }
        tail.begin();
        since = 0;
        await phase(`first picture ${v}`, 30e3, async () => {
          last = performance.now();
          if (frames && !q.has('step')) return until(1, 0);
          draw(last + 16);
          await new Promise((r) => requestAnimationFrame(r));
          gl.setAnimationLoop(draw);
          return until(1, 0);
        });
        book.note(`conditions ${v}`, b.conditions());
        await phase(`go on ${v}`, Math.max(60e3, seconds() * 4e3), () => until(Math.min(120, seconds() * 24), seconds()));
        book.facts({ pace: tail.pace() });
        book.note(`eyes at the end of ${v}`, b.conditions());
        probe.errors(v);
      }
      gl.setAnimationLoop(null);
      // Some come onto the bench only while it is drawn, and some have been changed since.
      check('after');
      book.facts({ targets: direct ? 'screen only' : engine.facts(), estimateNotMeasured: estimate(all, targets) });
      book.count({ frames });
    }
    book.close('done');
  } catch (e) {
    const err = e as Error;
    bench?.engine.gl.setAnimationLoop(null);
    book.note('exception', `${err.message}\n${err.stack ?? ''}`.slice(0, 1500));
    // Asking the same canvas again makes no new context. One that is gone before anything was drawn says nothing about this test.
    const dead = !bench && !lost && ((canvas.getContext('webgl2') as WebGL2RenderingContext | null)?.isContextLost() ?? true);
    if (dead) {
      lost = true;
      book.note('no working WebGL', 'gone before anything was drawn: left over from an earlier fall');
      book.close('lost', 'WebGL did not work before the test began');
      if (turn !== null) hunt.undo(turn);
    }
    book.close(err instanceof Late ? 'timeout' : 'error', err.message);
  }
  await book.sure();
  if (left) return;
  const h = shelf && Journal.list(shelf).find((r) => r.id === book.id);
  const well = h?.status === 'done';
  const next = queue.list;
  // Given back before the next page asks for its own.
  if (!lost) bench?.engine.gl.dispose();
  if (well && turn !== null) {
    chase();
    return;
  }
  if (well && next.length) {
    onward(next);
    return;
  }
  queue.list = [];
  page(
    el('h1', { textContent: well ? '最後まで描画できました' : '試験が止まりました' }),
    ...(lost ? [el('p', { className: 'warn', textContent: '描画が失われました。ブラウザを完全に終了してから、このページを開き直してください。終了しないまま行った試験は、描く前に止まります。記録は残っています。' })] : []),
    ...(turn === null ? [] : [hunting(lost)]),
    ...(h ? [record(h, turn === null)] : [el('p', { textContent: '記録を保存できませんでした。' })]),
    el('div', {}, link('一覧へ', {}), link('同じ試験', Object.fromEntries([...q].filter(([k]) => k !== 'debug')))),
  );
}

async function open() {
  const ticket = sessionStorage.getItem(TICKET);
  sessionStorage.removeItem(TICKET);
  if (shelf && safe) await Promise.race([Journal.restore(shelf, safe), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
  const cut = shelf ? Journal.recover(shelf) : [];
  if (cut.length) queue.list = [];
  const parts = test === null ? null : partsOf(test);
  if (!parts) {
    index(cut);
    return;
  }
  const row = !cut.length && ticket === (turn === null ? test : `hunt:${turn}`);
  if (row) void run(test!, parts);
  else {
    queue.list = [];
    ask(test!, parts, cut);
  }
}
void open();
