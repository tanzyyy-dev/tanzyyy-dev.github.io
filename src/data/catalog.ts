/// <reference types="vite/client" />
import { games } from './projects/games';
import { tools } from './projects/tools';
import { contents } from './projects/contents';
import type { Project } from './types';

interface Snapshot {
  projects: Project[];
  articles: { title: string; date: string; url: string }[];
}
const files = import.meta.glob<Snapshot>('./generated*.json', {
  eager: true,
  import: 'default',
});
const snapshot = files['./generated.json'];
export const catalog = snapshot?.projects ?? [...games, ...tools, ...contents];
export const articles = snapshot?.articles ?? [];
