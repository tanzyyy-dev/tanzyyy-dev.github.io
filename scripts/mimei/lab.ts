/**
 * Is the laboratory (`?debug`) to be believed? Takes whole pictures of its
 * tests and compares them: a condition has to change what it says, and nothing
 * else.
 *
 *   npx tsx scripts/mimei/lab.ts [--engine chromium|webkit] [--only name,…] [--url http://…/mimei/]
 */
import { fileURLToPath } from 'node:url';
import type { BrowserContext } from 'playwright-core';
import { bundle, launch, serve, stop } from './shaders/browser';
import { differ, judge, LAB, type Draw } from './shaders/compared';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const given = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const engine = given('engine', 'chromium');
const only = given('only', '').split(',').filter(Boolean);
/** The window of an iPad held sideways. */
const SIZE = { width: 1180, height: 682 };
const BASE = 'test=face&view=near&hold=1&time=60';

async function main() {
  const base = given('url', '') || await serve(ROOT, 4379);
  const browser = await launch(engine, false);
  const page = bundle('./picture');
  const wrong: string[] = [];
  interface Taken { pictures: Draw[][]; canvas: string; noted: string }
  const take = async (query: string, how: 'button' | 'by itself' = 'button', n = 2): Promise<Taken> => {
    const context: BrowserContext = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 2 });
    await context.addInitScript(page);
    // What the page before leaves for the one that is to begin without a button.
    if (how === 'by itself') await context.addInitScript(() => sessionStorage.setItem('mimei-debug-queue-next', 'hunt:1'));
    const p = await context.newPage();
    p.on('pageerror', (e) => wrong.push(`${query}: ${String(e).slice(0, 200)}`));
    await p.goto(`${base}?debug&${query}`);
    if (how === 'button') await p.locator('button', { hasText: '開始' }).first().click();
    await p.waitForFunction(() => /go on/.test(document.querySelector('#state')?.textContent ?? ''), null, { timeout: 60000 });
    await p.waitForTimeout(300);
    await p.evaluate((k) => (window as Any).picture.take(k), n);
    const pictures = await (await p.waitForFunction(() => (window as Any).picture.taken(), null, { timeout: 20000 })).jsonValue() as Draw[][];
    const canvas = await p.evaluate(() => { const c = document.querySelector('#bench') as HTMLCanvasElement; return `${c.width}x${c.height}`; });
    const noted = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('mimei-debug')).map(([, v]) => v).join('\n'));
    await context.close();
    return { pictures, canvas, noted };
  };
  const first = await take(BASE);
  const say = (name: string, faults: string[], more = '') => {
    console.log(`${faults.length ? 'WRONG' : 'right'}  ${name}${more ? `  ${more}` : ''}`);
    for (const f of faults) wrong.push(`${name}: ${f}`);
  };
  const same = (a: Draw[], b: Draw[]) => differ(a, b).lines;
  say('held still, every picture is the same', same(first.pictures[0], first.pictures[1]));
  say('the canvas fills the window', first.canvas === '2239x1294' ? [] : [first.canvas]);
  say('the record tells the canvas', first.noted.includes('2239x1294') ? [] : ['not noted']);
  say('another visit gives the same picture', same(first.pictures[0], (await take(BASE)).pictures[0]));
  const moving = await take(BASE.replace('&hold=1', ''));
  const moved = differ(moving.pictures[0], moving.pictures[1]);
  say('not held, only numbers change', moved.lines.length ? moved.lines.filter((l) => !/uniform /.test(l)) : ['nothing moves'], `${moved.lines.length} numbers`);
  const button = await take('test=face&view=near&hold=1&time=20&show=hood,mouth&plain=hood&hunt=1');
  const itself = await take('test=face&view=near&hold=1&time=20&show=hood,mouth&plain=hood&hunt=1', 'by itself');
  say('begun by itself or by the button', [...(button.canvas === itself.canvas ? [] : [`${button.canvas} and ${itself.canvas}`]), ...same(button.pictures[0], itself.pictures[0])], itself.canvas);
  for (const c of LAB) {
    if (only.length && !only.includes(c.name)) continue;
    const [a, b] = [c.beside ? (await take(`${BASE}&${c.beside}`)).pictures[0] : first.pictures[0], (await take(`${BASE}&${c.query}`)).pictures[0]];
    const { faults, told } = judge(c, a, b);
    say(c.name, faults, told);
  }
  await browser.close();
  if (wrong.length) {
    console.error(`\n${wrong.length} to be put right:\n${wrong.slice(0, 60).map((s) => `- ${s}`).join('\n')}`);
    process.exitCode = 1;
  } else console.log(`\n${engine}: every condition changes what it says, and nothing else.`);
}
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { stop(); process.exit(); });
