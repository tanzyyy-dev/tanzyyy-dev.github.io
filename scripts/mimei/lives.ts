/**
 * Follows the life of all WebGL objects through the finale and the laboratory,
 * in real time and picture by picture (`shaders/lives.ts`).
 *
 *   npx tsx scripts/mimei/lives.ts [--engine chromium|webkit] [--only seeds,finale,lab] [--from 26] [--skip seconds] [--slow 4] [--size 1180x820@2] [--out dir] [--root dir]
 *
 * Before it looks at the museum it has to find every mistake of `shaders/seeds.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { bundle, launch, serve, stop } from './shaders/browser';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const given = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const engine = given('engine', 'chromium');
const only = given('only', 'seeds,finale,lab').split(',');
const from = Number(given('from', '26'));
/** After so many seconds somebody taps, and the rest goes by fourteen times as fast. */
const skip = Number(given('skip', '-1'));
/** So many times slower than this computer (chromium only). */
const slow = Number(given('slow', '1'));
const [, width, height, ratio] = /(\d+)x(\d+)@?([\d.]*)/.exec(given('size', '1180x820@2'))!.map(Number);
const out = given('out', join(ROOT, 'node_modules/.cache/mimei-lives'));
/** Long enough for the way down, the face and what follows it. */
const LENGTH = 86;

interface Told { frame: number; draws: number; totals: Record<string, { made: number; gone: number }>; faults: [string, { n: number; first: number; at: string }][]; notes: Told['faults']; events: { frame: number; ms: number; what: string }[] }
const told = (p: Page) => p.evaluate(() => (window as unknown as { lives: { told(): unknown } }).lives.told()) as Promise<Told>;

async function main() {
  const wrong: string[] = [];
  const browser = await launch(engine, false);
  mkdirSync(out, { recursive: true });
  const open = async (at: string, page: string) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio || 1 });
    await context.addInitScript(page);
    const p = await context.newPage();
    p.on('pageerror', (e) => wrong.push(`error ${String(e).slice(0, 300)}`));
    if (at) await p.goto(at);
    return { p, context };
  };
  const report = (name: string, t: Told) => {
    writeFileSync(join(out, `${engine}-${name}.json`), JSON.stringify(t));
    console.log(`\n${engine} ${name}: ${t.frame} pictures, ${t.draws} draws, ${Object.entries(t.totals).map(([k, v]) => `${k} ${v.made}-${v.gone}`).join(', ')}`);
    for (const [s, e] of t.faults) console.log(`  FAULT ${s} (${e.n} times, first at ${e.first}, ${e.at})`);
    for (const [s, e] of t.notes) console.log(`  note  ${s} (${e.n} times, first at ${e.first}, ${e.at})`);
    if (!t.draws) wrong.push(`${name}: nothing was drawn`);
    for (const [s] of t.faults) wrong.push(`${name}: ${s}`);
  };

  if (only.includes('seeds')) {
    const script = bundle('./lives', './seeds');
    const { p, context } = await open('', script);
    const blank = async () => { await p.goto('about:blank'); await p.evaluate(script); };
    await blank();
    const names = await p.evaluate(() => (window as unknown as { seeds: string[] }).seeds);
    let found = 0;
    for (const n of names) {
      await blank();
      const r = await p.evaluate((x) => (window as unknown as { seed(n: string): { ok: boolean; found: string[] } }).seed(x), n);
      if (r.ok) found++;
      else wrong.push(`seed "${n}" was not judged rightly: ${r.found.join(' | ') || 'nothing found'}`);
    }
    console.log(`${engine} seeds: ${found} of ${names.length} judged rightly`);
    await context.close();
    if (wrong.length) return finish(wrong);
  }
  if (only.some((x) => x !== 'seeds')) {
    const base = given('url', '') || await serve(given('root', ROOT), 4378);
    const script = bundle('./lives');
    if (only.includes('finale')) {
      const { p, context } = await open(`${base}?debug&scene=finale&from=${from}`, script);
      await p.waitForSelector('body[data-ready]', { timeout: 60000 });
      await p.evaluate(() => {
        const w = window as unknown as { mimei: { stage: { step(n: string): void } }; lives: { at(s: string): void } };
        const { stage } = w.mimei, old = stage.step.bind(stage);
        stage.step = (n) => { w.lives.at(n); old(n); };
      });
      if (slow > 1) await (await context.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: slow });
      await p.locator('#start').click();
      if (skip >= 0) {
        await p.waitForFunction(() => (window as unknown as { mimei: { stage: { director: { playing: boolean } } } }).mimei.stage.director.playing, null, { timeout: 60000 });
        await p.waitForTimeout(skip * 1000);
        await p.mouse.click(width / 2, height / 2);
      }
      const end = Date.now() + (LENGTH - from + 40) * 1000;
      let over = false;
      while (!over && Date.now() < end) {
        await p.waitForTimeout(1000);
        over = await p.evaluate(() => {
          const s = (window as unknown as { mimei: { stage: { director: { playing: boolean }; save: { done: boolean } } } }).mimei.stage;
          return s.save.done && !s.director.playing;
        });
      }
      if (!over) wrong.push('finale: does not end');
      await p.waitForTimeout(3000);
      await p.screenshot({ path: join(out, `${engine}-finale.png`) });
      const t = await told(p);
      report(skip < 0 ? 'finale' : 'finale-skipped', t);
      // The laboratory's own record, to be laid beside one from a device.
      const kept = await p.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.includes('debug'))));
      writeFileSync(join(out, `${engine}-finale${skip < 0 ? '' : '-skipped'}-journal.json`), JSON.stringify(kept));
      for (const what of ['finale:face:first', 'finale:release', 'finale:back']) if (!t.events.some((e) => e.what === `== ${what}`)) wrong.push(`finale: never came to ${what}`);
      await context.close();
    }
    if (only.includes('lab')) {
      const { p, context } = await open(`${base}?debug&test=face&view=near&time=8`, script);
      await p.locator('button', { hasText: '開始' }).first().click();
      await p.waitForTimeout(16000);
      await p.screenshot({ path: join(out, `${engine}-lab.png`) });
      report('lab', await told(p));
      await context.close();
    }
  }
  await browser.close();
  finish(wrong);
}
function finish(wrong: string[]) {
  if (wrong.length) {
    console.error(`\n${wrong.length} to be put right:\n${wrong.map((s) => `- ${s}`).join('\n')}`);
    process.exitCode = 1;
  } else console.log('\nEvery object was alive while it was used.');
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  stop();
  process.exit();
});
