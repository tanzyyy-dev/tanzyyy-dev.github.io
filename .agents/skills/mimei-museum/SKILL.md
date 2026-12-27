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

- `src/mimei/stage.ts` runs the world; `core/` engine, camera, player, sound, score; `world/` architecture and landscape; `works/` one file per work, all extending `works/work.ts`; `beast/` the encounter hidden in the morning and the small dog it leaves behind; `face/` the face that returns in the finale and its light twin for walking about; `deep/` the world under the pool; `race/` the dog's race round the sea; `song/` the ring of stones in which the music lies; `parade/` the procession of paper lanterns; `words/` the scattered writing, a fight against swarms of spilled letters; `climb/` the tree that grows while it is climbed; `dress/` the room in which looks are changed; `romp/` the meadow on which the dog runs loose; `body/` the visitor's bones, hands and falling cloth for kneeling; `wear/` what the visitor can wear instead of the hooded cloak; `ui/` texts and overlay.
- `src/mimei/world/plan.ts` is the only description of the architecture. The browser and the light baker both read it.
- `public/mimei/`: `light/` baked light, `audio/`, `face/` shape, skin and hair of the face, `body/` her hand (cut by `scripts/mimei/hand.py`), `type/` subset typeface, `entrance/` pictures of the door, `still/` pictures of the finale, `og*.jpg` for shared links, `CREDITS.txt`.

## Rules that are easy to break

- **Light is baked.** After changing geometry, materials' reflectance or lamps in `plan.ts`, `kit.ts` or `light.ts`, run `npm run mimei:bake` and commit the images. `npm run mimei:bake -- draft` is for trials only.
- Geometry uses one seeded random sequence. An extra call to `k.random` / `k.between` moves every stone after it. Walk boxes and colliders are not part of the bake.
- Floors must overlap. `tests/mimei.test.ts` walks and jumps through the whole museum and fails when a work cannot be reached, when a place cannot be left, or when something narrow stops whoever walks straight on.
- Endless sounds need their exact length in `LOOPS` (`core/sound.ts`) and must contain 0.25 s of their other end on both sides, because browsers pad AAC differently.
- Keep every sound file referenced and every reference present. New sounds: AAC `.m4a`, no clicks at the edges, notes from D E F A B♭.
- The only spoken words are the poem lines. Replace them only after the user has agreed on the texts and their readings, on the reference voice, and has listened to every take. The greeting and the names of the tricks are written, not spoken: the greeting has birds, and every trick its own opening sound (`ART` in `beast/hunt.ts`), which must tell it apart from the others.
- Balance as recorded from the running page: steps about −33 LUFS, works −19 to −25, an awakening no louder than −13.
- Texts live in `ui/text.ts` in both languages with equal meaning. After changing them, rebuild the typeface from Zen Old Mincho Regular with `pyftsubset --flavor=woff2 --no-hinting --layout-features=vert,vrt2,kern,palt,ccmp` for all characters used there, in `Page.astro` and in `ui/seal.ts`. The poems are read aloud in Japanese in both languages; a changed line needs a new recording.
- Every work must be playable to its awakening with a mouse, with touch alone in portrait and landscape, and with the keyboard alone (walking, with E or Enter as the hand). A work made of things one aims at sets `firm`, or a finger on them starts the walking stick.
- Space and the round button jump, Shift or a pull beyond the ring runs, Escape opens the plan. The key that skips a scene must not also touch the work behind it.
- Nobody may have to search for the way out. `world/wayout.ts` lights it for whoever turns to go or has woken the work; a work that holds the camera says in `outward()` which way is away. Look at it from inside after changing a hall or a composed view.
- A work that waits for a particular result shows that result in the room, not only in words.
- Respect reduced motion through `settings.calm`; long camera flights need a still version, as the finale has.
- Write Japanese lines through `clauses()` so that they only turn after commas and stops.
- Starting over reloads the page. Do not try to reset the running world.
- `entrance/`, `still/` and `og*.jpg` are photographs of the running museum. Take new ones when its look changes. The visitor's way is drawn over picture 2 of `still/`: it is taken without the way, and its camera goes into `SEEN` in `ui/still.ts`.
- Colour is absent until work 2 has woken. New shaders must end in `develop()` so that they follow this; only the fire of the beast is added after it.
- Light along the edge of something folded follows the shape underneath, as `vBody` does for the cloak in `world/figure.ts`, never the folds: the side of a fold is thinner than a pixel, breaks into dots when it is lit and looks like holes. Judge the visitor from behind while walking, in an enlarged picture at a pixel ratio of 1.

## The encounter

- It is a secret for those who have brought the morning. Outside of it nothing explains it: open eyes, a growl and two dots on the plan have to do.
- What can hurt has the colour of fire, what is white belongs to the visitor. Every trick is announced by a word, a sound and a mark on the water before it can hurt, and losing only makes the beast milder.
- The encounter has two sets of `Rules` in `beast/fight.ts`: `WAKING`, and `DREAM`, the harder one for visitors with the dog (`beast/dream.ts` holds its sky, its opening and its end). A change meant for one must leave the other as it is. In the dream a paw print may rise again only while the beast is out of breath, because between two tricks nobody could jump all the waves.
- `beast/fight.ts` holds the rules and draws nothing. `tests/beast.test.ts` lets small machines play it, so change timings together with that test.
- `follow()` in `beast/acts.ts` turns the rules into a pose, and does so already before an act has taken its first step: whatever it reads has to be set in `begin()`. A number that is not finite stays in the body for good and takes its stones out of the picture.
- `beast/` is loaded only when it is needed. `Sound.play()` stays silent for a file that has not arrived: preload what has to be on time in `start()` or `welcome()`, or use `cue()`, which waits.
- The coat of the small dog draws its skin many times over, from two degrees of fineness. Measure triangles and frame time after changing it.

## The face

- The visitor has no face until the morning. In the finale, from second 60 on, `face/portrait.ts` takes the place of the figure's hood and shoulders for 14.4 seconds; `moment()` is its whole score. Afterwards, and for whoever comes back in the morning, `face/small.ts` is worn under the walking hood.
- Both are loaded only when they are needed, and the museum has to work without them: if the portrait has not arrived in time the flight goes on without it, if the light face does not arrive the hood stays dark.
- Everything the portrait borrows from the graphics card is registered in `lent` and given back in `leave()`. New passes and targets in `face/` belong there as well.
- There are three hoods: the dark one of the night (`world/figure.ts`), the one of the portrait (`face/hood.ts`), and its light twin that is walked about in (`face/cowl.ts`, rests on the cloak and turns with the head). When a colour or the sun on the cloth changes, look at all three.
- The face that walks about is judged at the distance of play, in the whole picture, with the sun in front, beside and behind, not in a close-up. It is to be friendly and quiet rather than more real: skin no more photographic or orange than the cloth around it, soft shade inside the hood, a dull red lining.
- The camera stands higher than her eyes. The head takes most of the way up to it and the lids go with the eyes; eyes rolled up under still lids show white below and look uncanny. She looks at the visitor for a while, never all the time.
- Below the hem of the portrait's hood the figure is cut open. Any change of its camera has to be looked at on an upright phone, at its start and its end.
- The files in `public/mimei/face/` are finished data. The two faces share one head: never replace the files of only one of them.
- She is an invented person. Keep her expression quiet: small smiles, slow turns, eyes that rest on the viewer.

## What opens after the morning

- More to look at and to play opens only for visitors with the small dog (`save.done` and `save.pup`). Before that nothing of it is loaded, and nothing changes for them. All of it keeps the quiet mood of the museum.
- A place that needs a world of its own is a `Realm` (`stage.ts`): `Stage.cross()` takes the visitor, the lamp and the dog there and `stage.arena` remembers the way home. `left()` has to put back everything `enter()` changed: light, exposure, music, mirror, player. After moving the visitor to or from a realm call `companion.come()`, or the dog stays behind.
- Its entrance lies in `world/` (as `depths.ts`), is small, and imports the realm when the visitor comes near. A realm's floors, walls and paths are kept in a file without pictures (as `deep/place.ts`) and walked through in the tests.
- The lanterns on the plaza are the entrances to the further modes: add an entry to `ways` in `world/lanterns.ts` (gate number, text, lazy load). They burn only for a visitor who has the dog; nobody else may load any of it. The plan reaches lantern `k` with travel code `10 + k`. `place` and `kind` of its text are written on the sign above it (`world/signs.ts`): the name of the place, and in plain words what one does there. A sign appears only to whoever comes close; from afar only the light shows that there is something.
- A realm under the open sky sets `outside`, and keeps sky, sea and spray. A realm in which something other than the visitor is led sets `chase` (view, ear, lamp, leap); the dog is moved through `companion.driven`, which has to be null again afterwards.
- `song/songs.ts` lists the music of the museum. A new piece that belongs to it gets an entry there, with a gain that brings it to the loudness of the others, and a name in both languages. The visitor may take a piece along as the music of the morning (`Score.choose`).
- Music is forgotten when it is not needed any more, because decoded pieces are large: load a piece before playing it (`sound.load(...).then`), and never rely on an earlier preload.
- Stone that is not baked, under the open sky, comes from `world/masonry.ts`.
- A mode may also take place in the museum itself: its `scene` is then the museum's own, with floors and walls of its own choice, so that the works sleep meanwhile (`parade/parade.ts`). `stage.festive` and the stone's `uShow` light the architecture and have to be put back in `left()`.
- A scene set to music takes its moments from the music (`HOURS` in `parade/line.ts`): whoever changes the recording measures them again.
- Colours that are interpolated between vertices can fall a little below zero: clamp them before `pow`, or bloom spreads the broken pixels as white patches.
- `words/swarm.ts` holds the rules of the scattered writing. Only a letter that has glowed may hurt, only a few may leap at once, and every defeat makes it milder; `tests/words.test.ts` lets players of different skill play it, so tune numbers together with that test.
- `words/letters.ts` draws every letter from one sheet with two distance fields, the sign and what it means. The swarm uses only the letters of the poem that is being undone, so a new line in `tanka` needs nothing else, but has to fit its stone (tested).
- A realm that wants a camera of its own while the visitor walks sets `eyes`; `chase` is for realms in which somebody else is led.
- `climb/course.ts` lays the way up the tree by gaps, not by angles: after changing a gap, a size or the visitor's jump, `tests/climb.test.ts` lets hands of different skill climb it and reaches for every drop of dew. Whoever stands never walks off an edge, so only a jump can fail.
- `Player.reins`, `bounce()` and `drop()` belong to realms with floors that move: the realm carries the visitor along itself and puts `reins` back in `left()`. The floors of a realm may be changed in place, because the ground holds on to the array.
- Rules of a game run in fixed steps in a file without pictures (`race/course.ts`), with a `pilot` that plays them in the tests. The game waits while the plan is open.
- `beast/looks.ts` lists what the small dog can look like and draws nothing. Ears and cuts are parts of the skin in `beast/young.ts` (`EAR`, `trims`), clothes are cut around the natural dog in `beast/clothes.ts`, colours are uniforms. A new look needs an entry there and a name in both languages; `BORN` has to stay the dog that comes out of the beast. Look at a new one standing, sitting, running and asleep, in front of the water and on the plaza.
- `Body.dress()` changes the looks of a running dog. Every scene shows the companion, so nothing else has to know what it wears. The dog is still being made when the morning opens, and may be ready only after the visitor has gone through a lantern: `join()` puts it into the scene that is shown at that moment.
- `wear/me.ts` lists what the visitor can wear and draws nothing; `FIRST` has to stay the cloak of the night. Clothes are cut in `wear/cut.ts` (metres above the ground, arms as pieces of their own that `outfit.ts` swings), hair grows in `wear/tresses.ts` from the roots of her own hair and is draped over `SOLID`, the closed shape of a garment. Every garment covers the feet, because there are no legs. A new one needs an entry in `PATTERNS`, `SOLID` and `KIND`, its print in the fragment shader and names in both languages. Look at it from all sides with long hair and with the braid, walking, running, rising and falling.
- Whatever is worn instead of the hood is fetched only by whoever has changed something or stands on the stone. The finale always shows cloak and bare face: looks are put on in `settle()` only, never in `unveil()`.
- Make-up is drawn by `wear/paint.ts` on the skin picture while it is shown, in 1024ths of that picture, and under the hood as well. The place in the lists of `me.ts` is the number in the shader, 0 is bare: add new kinds at the end. Look at it with open and closed eyes (`Figure.rest`) and smiling; the edge of the upper lid lies elsewhere in the picture than its drawn line (`lashes`).
- The foundation is not in the list of the shader's numbers: `BASES` in `me.ts` gives its tone, how much it covers and how dewy it is, and `powder()` lays it under all other make-up. The tone also reaches the neck and the hands. A new one has to hide the moles and still look like skin at play distance.
- Every row of colours ends with `MIXED`, a colour the visitor makes (`mix` in the save, #rrggbb); for the dog only its clothes, never its coat. Read colours through `clothOf`, `tintOf`, `baseOf` and `mixed` in `me.ts` (for the dog `clothOf` in `beast/looks.ts`), never from the lists alone; ready colours are added before `MIXED`, and then the number of `MIXED` in `wear/paint.ts` moves with it. Try white, black and pure hues on a new use of a colour, and compare with the swatch: the light of the morning is warm, but the side of the dog that is seen lies in the blue light of the sky.
- Brows are part of the skin picture: `brows()` in `wear/paint.ts` finds her own by their darkness, takes them away and draws another shape from `BROWS`, or only gives them the colour of the hair (`browOf`, which keeps them visible on every skin). With black hair and her own brows nothing is touched. The forehead falls away to the side, so judge a shape in the room and not in the picture, and the inner end decides whether she looks sad.
- Lashes are ribbons: an entry in `LASHES` makes the knots longer, curls, gathers or colours them (`Glance.fringe`). Look at them open, half shut and shut, because the same numbers shape both ends of the movement.
- The shape of her face is `form` in the save: a number from -100 to 100 for every entry of `MEASURES` in `me.ts`. `face/mould.ts` turns them into one push through which everything on the head goes (skin, closing lids, looks, lashes, eyeballs, the dark behind the lips; hair and the back of the head feel the outline only), so nothing drawn or moved needs to know of it. Anything new on the head has to go through it as well. Pushes are applied one after another, never added up, or two of them fold the skin; the eye is moved, turned and scaled as one piece, or the ball comes out through the lids. The finale shows the first face.
- What belongs together across and upwards is one square in `PADS` (place, size), everything else a slider; `turned` keeps right and up meaning wider and higher. A tap on her face opens the part under it, and the part buttons have to look like buttons: a panel that shows one part only is otherwise taken for all there is. Placement (`late` in `mould.ts`) comes after shape, because the shapes are looked for where the first face has them. Keep the panel of one height for all parts where there is room, or her face jumps under the finger.
- A look on her face is an entry in `MIENS`, mixed from few movements (`face/moods.bin` for the head under the hood, `face/moodswhole.bin` for the whole one; both are made from the same head, so replace them together, and whenever the head changes). They are fetched only for a look other than the calm one. Before the mirror a look is held (`Figure.pose(true)`), elsewhere it greets whoever comes near and fades to a trace: a face that keeps a strong look while walking is uncanny.
- Hair is ribbons of five strands each (`tresses.ts`, `shine()` in `face/small.ts`). What makes it look like a lump are straight cuts, equal lengths and equal light: neighbours are gathered to points of uneven length (`HOLD`), depths are darkened by how much hair lies above them (`deepen`), and every strand has its own root and end. Look at temples, nape and the outline from the front, where locks point at the viewer, with black and with light hair, and behind the ears with the hair up.
- Contact lenses are an entry in `LENSES` in `me.ts` (colour at the pupil and at the rim, cover, size), drawn in `face/glance.ts` and worn under the hood as well.
- Glasses, earrings and what is worn in the hair are made as triangles in `wear/adorn.ts`, which draws nothing, and drawn by `face/trinket.ts` with two materials: one solid, one for glass. They are stiff: never bend them through the push of the face, but move the places they rest on (`PLACES`) and make them anew. What hangs gets the metres below its hook in `info` and swings. What is pinned into the hair asks `reach()` how far that style stands off. Only glasses are worn under the hood; choosing anything else takes it down (`changed`, `shown`). Look at a new one on the widest and the narrowest face, from the side and with the head turned.
- Long hair with a fringe is an entry in `LONG`: her own hair stays behind it, only brow and temples are combed anew. Look at it from behind over the lowered hood as well, and with the coarse mesh of phones.
- Hanging hair stays off the clothes through one smooth surface all locks share (`mantle` in `wear/tresses.ts`), never through a push per knot against the garment, which tears neighbours apart. The surface also allows for the head turning; its range has to match the `smoothstep` in the hair shader of `face/small.ts`. Look at a new garment or style with the head turned both ways.
- Eyes and lashes of the light heads are in `face/glance.ts`. Both eyes share one shader and get the same number of points round their lids; the skin around her left eye in `small.webp` is the mirrored right one. `small.bin`, `whole.bin` and both files of movements carry the lashes, so they are made and replaced together. Her left eye is the exact mirror of the right one in shape too, not only in number of points. Judge the eyes by laying one beside the mirrored other: open, half shut and closed. A look with heavy lids needs eyes cast down (`cast` in `MIENS`): white showing below the iris frightens.
- `public/mimei/face/whole.bin` is the head of `small.bin` without the hood, in the same format and with the same picture. It has no back of the head and no nape; `skull()` closes both.
- `romp/play.ts` is the free play of the dog: every act is a small story (a generator) that moves it and names its posture; `romp/romp.ts` turns postures into poses through `Driven.pose`. `tests/romp.test.ts` lets it play for ten minutes, calls it and throws the light everywhere, so run it after moving a stone or adding an act. While `Pup.loose` is set, calling the dog is answered by the realm.
- The ring of stones grows with the list of songs: the test wants 4 m between two stones, so a new piece may need a wider `RING`, with `GATE`, `start` and the paving of `song/hall.ts`.
- Three buttons side by side have to fit a screen 360 px wide in both languages.
- `ui.wardrobe()` is the panel for choosing. It covers the lower part of the picture: whoever shows something above it asks `ui.covered`.
- `shared.uDeep` turns `atmosphere()`, fog and sky into water for every shader. Whatever is shown in both worlds must take its surroundings from these functions.

## Kneeling with the dog

- `body/` gives the visitor bones (`limbs.ts`), hands (`hands.ts`, from GNM Body; the right one is the left in a mirror) and skirts that fall (`drape.ts`). With `uKneel` at 0 every garment has to look exactly as it was cut: the bones start in the shape of `ARM`, and the tests hold them to it. It is made only for whoever is on the meadow with the dog.
- A skirt or cloak is one `Sheet` that is reckoned on the processor; the garment keeps its distance to it. A new garment needs its rings in `SKIRTS` and an entry in `TOP` and `GATHER` of `body/whole.ts`. Look at it kneeling, leaning, going down and getting up.
- The inner loops of `drape.ts` make no arrays and no objects: small arrays there cost hundreds of megabytes and most of the frame in WebKit. Measure both after changing them.
- `romp/touch.ts` holds what is asked of the dog and what her hands do meanwhile. The dog's paw goes to where her palm really is, never to where it was asked to be. A new wish needs an entry in `WISHES` and `LONG`, a gesture, a pose and its word in both languages.
- Her body is always clothed; nothing is modelled under the clothes.

## Shaders

- Compiling is not being correct. Before writing or changing GLSL read `manual/mimei-shaders.md`: what GLSL ES 3.00 leaves undefined, how it is written here (`unit`, `sq`, `angle` from `core/safe.ts`, edges in order, derivatives before `discard`), and what to ask in a review.
- After such a change run `npm run mimei:audit`. Every new material or scene has to come up in `scripts/mimei/shaders/tour.ts`, and what the audit cannot prove is guarded in the shader rather than promised in `bounds.ts`.
- No function in a finished shader may be left as a jump on Apple's chips: `core/apart.ts` writes the long ones out at every place, `npm run mimei:calls` (after the audit) finds new ones.
- Objects that are made, handed over or given back while the museum runs are followed by `npm run mimei:lives` (finale at its own pace, with `--skip` also as when a visitor taps through it). A condition of `?debug` counts only if `npm run mimei:lab` shows that it changes what it says and nothing else; a new one is entered in `scripts/mimei/shaders/compared.ts`. The minimal reproduction has `scripts/mimei/repro/check.ts`.
- No device of a visitor is a test bench: ask for a trial on a real one only when the audit, the tests and the comparison of pictures are done and the question cannot be answered here, and then once for everything.

## Sparing the graphics card

Every device is to get the same picture, the one made for computers. A crash is a fault to be found, not a reason to lower the quality, leave a part out or show pictures in its place. Say that memory or power was short only when it was measured. A part that proves to be the cause is written anew so that it looks the same.

- `everywhere` in `core/gpu.ts` gives visitors the common picture. The older ways by device below are only the way back if it has to be switched off, and are not to be extended. `?debug` always draws the common picture; `?current` on the development server shows the older ways.
- `/mimei/?debug` (`debug/`, `manual/mimei-debug.md`) runs one part at a time and keeps a record that outlives the browser. Anything new that is drawn gets an entry in `debug/parts.ts`, loads only what that entry needs, and is looked at alone, near, far and in combination.
- The lab opens no WebGL context by itself, never starts again by itself after a cut run, sends nothing, and leaves the remembered visit alone. Its records have their own keys. Watching must not change what is watched: errors of the card are asked for only between phases, and the fence can be switched off.
- Keep what is known apart from what is supposed. A reckoned size is called an estimate, and the end of a draw call is not the end of the drawing.

- `core/gpu.ts` decides what the card is asked to do: `levelOf` (full, light, compat, safe) and the single traits in `gpu`. Read `gpu.half`, `gpu.mips` and the others instead of asking for the device, and give everything new that needs one of them a way without it. With `everywhere` off, a visitor's device of Apple never gets `full`, `light` or the portrait, whatever is chosen or written in the address.
- `gpu` is settled before the world is built, but after the modules are read: a shader text that depends on it is made in a function, never in a constant.
- Without half floats light is stored bent in eight bits. `coat()` does so for every `ShaderMaterial` through its `out vec4`; the passes read and write with `LOAD` and `STORE`; a material that draws data and no light is wrapped in `plain()`.
- Do not add `flat` to a shader while it is under suspicion on iPads. Only the portrait's own files and the test for it may have it (tested).
- `core/watch.ts` writes every step down before it is taken (`stage.step`), and the mark goes only when the museum is left in an orderly manner. Put a step before anything heavy that is new. After a fall or a lost context nothing is drawn, however often the page is opened, before the visitor asks for it (`watch.agree()`), and no other WebGL context is made to find out what is wrong.
- What has been learnt of a fault stands in the plan and on the title page under the technical record. `?gpu=compat|safe`, `?finale=gentle|still`, `?off=` and `?on=` with the names of traits and of `SCENES` leave out one part at a time; `?diag` opens the record.
- With `everywhere` off: on a tablet of Apple the face, the birds, other clothes and the hands are not drawn, and the finale is told in pictures, before that device has passed `trial.ts` (`?trial`, offered in the technical record). Whatever is new and belongs to one of them asks `stage.trusts()`; a new kind of risk becomes an entry in `TRIALS`. Nothing the visitor chooses or types may go round it.
- Vertex data comes in multiples of four bytes, every attribute a shader names is given (`still()` for looks that were not fetched), and `alphaToCoverage` only together with several samples: drivers of tablets treat these otherwise than those of computers.
- Playing well in Playwright's WebKit does not prove that an iPad bears it. Say which of the two was checked.

## Verification

- `/mimei/#morning` opens the museum in the morning with the small dog; like `#dawn` it changes nothing in a remembered visit, so nothing met there is kept.
- `/mimei/#dress` does the same and leads from the start button straight into the dressing room (`Lanterns.straight`). Only the looks chosen there are kept, and only for whoever has really brought the morning.
- `/mimei/#dawn` opens the museum on the last minutes of the night, with the finale waiting at the table. A remembered visit is neither changed nor forgotten by it.

- Run `npm test`, `npx tsc --noEmit` and `npm run build`; compare the built portfolio pages with the previous build to show they are unchanged.
- Changes to pictures, movement or sound need a real browser with a GPU: play the changed work to its awakening at desktop size and as a phone in portrait. Report sound as measured, not as heard, when nobody listened.
- The title of a work, a spoken line, a hint or a button, a called word and the jump button can all be on the screen at once. After changing one of them, or the start screen, see that they stay apart in both languages at desktop widths, on tablets (641 to 1240 px) and on phones. A phone shows less than its screen: test what the bars of the browser leave, from 360 x 560 to 430 x 740 upright and from 640 x 310 to 950 x 390 sideways, there also with the `safe-area-inset` of a camera notch.
- With `everywhere` off, `core/device.ts` decides who gets the light picture: every phone and every tablet, whatever the size of its screen. Look at changes to shaders, light and glow with `?current&gpu=compat` as well. An iPad reports itself as a Mac; never tell devices apart by screen size alone.
- The finale has two faces that play the same `moment` (`face/scene.ts`): the fine `Portrait`, which every visitor gets, and `Gentle`, the walking face, for the older ways by device. A third way, `ui/still.ts`, tells it in pictures without the graphics card; it has to end with the same save, seal and words. Change the scene for both and look at both. Nothing heavy may be fetched or built before the visitor has pressed start: whatever closes the page there closes it at every opening.
- Playwright's WebKit is the nearest thing to an iPad: measure its page with `footprint -p <pid>` over a whole run, not only the arrays that are kept. Small arrays made per cell or per point in `carve` and its fields add up to hundreds of megabytes there.
- Heights in the overlay are written with `--vh`. Plain `vh` counts the bars of a phone's browser as free space, and no desktop emulation shows the difference.
- After changes to starting, saving or the overlay, also check a first visit from the shore without reloading, leaving and coming back inside a work, coming back in the morning (the seal is offered at the table and the finale does not play again), the plan on its first opening, a connection that drops, and a lost WebGL context.
- The birds of the morning (`world/birds.ts`) are loaded for the finale and for whoever has seen it. Pigeons stay on floors the ground knows, and fly up from the visitor and the dog.
- After changes to `beast/`, the player or the camera, play the encounter to its end with a mouse and with touch, lose at a later knot and go on from there, seal the beast again, and come back later with the small dog.
