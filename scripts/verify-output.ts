import fs from 'node:fs';
import assert from 'node:assert/strict';
import { games } from '../src/data/projects/games';
import { contents } from '../src/data/projects/contents';
import { tools } from '../src/data/projects/tools';
import type { Project } from '../src/data/types';

const baseline = [...games, ...contents, ...tools];
const file = 'src/data/generated.json';
const projects: Project[] = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, 'utf8')).projects
  : baseline;
const slugs = projects.map((p) => p.slug).sort();
for (const dir of ['dist/projects', 'dist/en/projects']) {
  const actual = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert.deepEqual(actual, slugs);
  for (const slug of slugs)
    assert.ok(fs.existsSync(dir + '/' + slug + '/index.html'));
}
// Astro copies public/ wholesale. Exclude retired baseline artwork from Pages too.
const used = new Set(projects.flatMap((p) => p.media.map((m) => m.src)));
for (const { src } of baseline.flatMap((p) => p.media)) {
  if (src.startsWith('/images/') && !src.includes('..') && !used.has(src)) {
    fs.rmSync('dist' + src, { force: true });
  }
}
console.log('Verified bilingual routes for', slugs.length, 'works');
