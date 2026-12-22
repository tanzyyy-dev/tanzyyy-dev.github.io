---
name: mimei-museum
description: Maintain 未明 / Mimei, the walkable WebGL museum at /mimei/ and /en/mimei/, and its entrance on the home pages. Use before changing its works, architecture, light, sound, texts, or performance.
---

# Mimei museum

## Boundaries

- The museum is a separate world. Its pages do not use `Base.astro`, `global.css`, analytics or advertisements, and make no requests outside this site.
- Exhibits are made for this place only. Never show, link or preview portfolio works inside it, and never use material from existing games.
- The portfolio must not depend on it: three.js and all museum code stay in the bundle of the museum pages. The home pages only carry `src/components/MuseumEntrance.astro` and one small picture.
- The way back to the portfolio stays visible and works even when WebGL fails.
- A visit is remembered in `localStorage` (`mimei`, `mimei-settings`) and nowhere else. Keep old saves loadable or raise their version.

## Map

- `src/mimei/stage.ts` runs the world; `core/` engine, camera, player, sound, score; `world/` architecture and landscape; `works/` one file per work, all extending `works/work.ts`; `ui/` texts and overlay.
- `src/mimei/world/plan.ts` is the only description of the architecture. The browser and the light baker both read it.
- `public/mimei/`: `light/` baked light, `audio/`, `type/` subset typeface, `entrance/` pictures of the door, `og*.jpg` for shared links, `CREDITS.txt`.

## Rules that are easy to break

- **Light is baked.** After changing geometry, materials' reflectance or lamps in `plan.ts`, `kit.ts` or `light.ts`, run `npm run mimei:bake` and commit the images. `npm run mimei:bake -- draft` is for trials only.
- Geometry uses one seeded random sequence. An extra call to `k.random` / `k.between` moves every stone after it. Walk boxes and colliders are not part of the bake.
- Floors must overlap. `tests/mimei.test.ts` walks the whole museum and fails when a work cannot be reached or left.
- Endless sounds need their exact length in `LOOPS` (`core/sound.ts`) and must contain 0.25 s of their other end on both sides, because browsers pad AAC differently.
- Keep every sound file referenced and every reference present. New sounds: AAC `.m4a`, no clicks at the edges, notes from D E F A B♭.
- Balance as recorded from the running page: steps about −33 LUFS, works −19 to −25, an awakening no louder than −13.
- Texts live in `ui/text.ts` in both languages with equal meaning. After changing them, rebuild the typeface from Zen Old Mincho Regular with `pyftsubset --flavor=woff2 --no-hinting --layout-features=vert,vrt2,kern,palt,ccmp` for all characters used there, in `Page.astro` and in `ui/seal.ts`. The poems are read aloud in Japanese in both languages; a changed line needs a new recording.
- Every work must be playable to its awakening with a mouse, with touch alone in portrait and landscape, and with the keyboard alone (walking and the space bar). A work made of things one aims at sets `firm`, or a finger on them starts the walking stick.
- Respect reduced motion through `settings.calm`; long camera flights need a still version, as the finale has.
- Write Japanese lines through `clauses()` so that they only turn after commas and stops.
- Starting over reloads the page. Do not try to reset the running world.
- `entrance/` and `og*.jpg` are photographs of the running museum. Take new ones when its look changes.
- Colour is absent until work 2 has woken. New shaders must end in `develop()` so that they follow this.

## Verification

- Run `npm test`, `npx tsc --noEmit` and `npm run build`; compare the built portfolio pages with the previous build to show they are unchanged.
- Changes to pictures, movement or sound need a real browser with a GPU: play the changed work to its awakening at desktop size and as a phone in portrait. Report sound as measured, not as heard, when nobody listened.
- After changes to starting, saving or the overlay, also check a first visit from the shore without reloading, leaving and coming back inside a work, the plan on its first opening, a connection that drops, and a lost WebGL context.
