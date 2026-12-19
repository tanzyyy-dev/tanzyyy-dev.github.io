import fs from 'node:fs';
import { games } from '../src/data/projects/games';
import { contents } from '../src/data/projects/contents';
import { tools } from '../src/data/projects/tools';
import { initial, sync } from './catalog.mjs';
import type { Project } from '../src/data/types';

const root = '.portfolio';
const file = root + '/state.json';
const fresh = !fs.existsSync(file);
if (fresh && !process.argv.includes('--init'))
  throw Error('Missing snapshot. Restore portfolio-data first.');
const previous = fresh
  ? initial([...games, ...tools, ...contents])
  : JSON.parse(fs.readFileSync(file, 'utf8'));
const media = root + '/media/';
fs.mkdirSync(media, { recursive: true });
const state = await sync(
  previous,
  undefined,
  (name: string, data: Buffer) => fs.writeFileSync(media + name, data),
  (warning: string) => console.warn('::warning::' + warning),
  fresh,
  [...games, ...tools, ...contents],
);
const projects: Project[] = state.entries.map(
  (e: { project: Project }) => e.project,
);
if (new Set(projects.map((p) => p.slug)).size !== projects.length)
  throw Error('Duplicate slug');
const used = new Set<string>();
fs.rmSync('public/synced', { recursive: true, force: true });
fs.mkdirSync('public/synced', { recursive: true });
for (const p of projects) {
  for (const { src } of p.media) {
    if (/^\/synced\/[a-f0-9]{64}\.(gif|webp|jpe?g|png)$/.test(src)) {
      const name = src.slice(8);
      used.add(name);
      fs.copyFileSync(media + name, 'public' + src);
    } else if (
      !src.startsWith('/images/') ||
      src.includes('..') ||
      !fs.existsSync('public' + src)
    )
      throw Error('Missing image');
  }
}
for (const name of fs.readdirSync(media))
  if (!used.has(name)) fs.unlinkSync(media + name);
const write = (path: string, value: unknown) =>
  fs.writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
write('src/data/generated.json', { projects, articles: state.articles });
write(file, state);
console.log(projects.length, 'projects,', state.articles.length, 'articles');
