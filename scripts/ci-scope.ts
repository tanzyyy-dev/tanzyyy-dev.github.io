/** What the museum draws with. The laboratory and its reproduction page are no part of any scene. */
const DRAWS = /^(src\/mimei\/|public\/mimei\/|scripts\/mimei\/(audit\.ts|calls\.ts|shaders\/)|package-lock\.json$)/;
const APART = /^(src\/mimei\/debug\/|public\/mimei\/repro\/|scripts\/mimei\/shaders\/(compared|picture|lives|seeds)\.ts$)/;
export const needsAudit = (changed: string[]) => changed.some((f) => DRAWS.test(f) && !APART.test(f));
