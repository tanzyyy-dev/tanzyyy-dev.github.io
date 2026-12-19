import { catalog } from "../catalog";
import type { Lang } from '../content';
import type { Project, ProjectCategory } from '../types';

/** Single source for all portfolio project views. Slugs are unique across categories. */
export const projects: Project[] = catalog;
export const getProject = (slug: string): Project | undefined => projects.find(project => project.slug === slug);
export const projectUrl = (project: Project, lang: Lang): string => `${lang === 'ja' ? '' : '/en'}/projects/${project.slug}/`;
export const projectCounts: Record<ProjectCategory, number> = {
  games: projects.filter(p => p.category === "games").length,
  tools: projects.filter(p => p.category === "tools").length,
  contents: projects.filter(p => p.category === "contents").length
};
