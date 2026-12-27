# Shaders of the museum: what is allowed

A shader that compiles is not thereby correct. GLSL ES 3.00 leaves the result of many operations undefined for some inputs; every graphics driver then does something else, and what looks right on one device proves nothing about another. Numbers of paragraphs are those of *The OpenGL ES Shading Language 3.00*, unless another document is named.

## Rules

| Instead of | write | because |
| --- | --- | --- |
| `smoothstep(3.0, 0.0, x)` | `1.0 - smoothstep(0.0, 3.0, x)` | undefined if edge0 >= edge1 (8.3) |
| `smoothstep(-w, w, d)` with `w` from `fwidth` | the same with `max(w, 1e-6)` | on a level place `w` is 0 and the edges are equal (8.3) |
| `smoothstep(t - 0.6, t, x)` with a large `t` | `smoothstep(-0.6, 0.0, x - t)` | in 32 bits `t - 0.6` can be `t` (8.3, 4.5.1) |
| `pow(x, 2.0)` | `sq(x)` | `pow` is undefined for x < 0, and for x = 0 with y <= 0 (8.2) |
| `pow(x, 1.7)`, `pow(0.5 + 0.5 * cos(a), 5.0)` | `pow(max(x, 0.0), 1.7)`, `pow(sat(…), 5.0)` | rounding goes a little below nothing (8.2, 4.5.1) |
| `normalize(v)` | `unit(v)` | divides by the length (8.4) |
| `atan(y, x)` | `angle(y, x)` | undefined if both are 0 (8.1) |
| `sqrt(x)`, `log(x)`, `asin(x)`, `acos(x)` | with `max` or `clamp` round `x` | undefined outside of their domain (8.1, 8.2) |
| `a / b` | `a / max(b, 1e-4)`, if `b` is never negative; else turn both signs round first | the result of a division by 0 is not specified (4.5.1, 5.9) |
| `list[i]` | `list[clamp(i, 0, N - 1)]` | undefined outside of the list (4.1.9, 5.6) |
| `if (varying) x = texture(…)`, `if (varying) w = fwidth(…)` | reckon first, choose afterwards; or `textureLod` | differences between pixels are undefined where not all of them pass (8.8, 8.9) |
| `discard` or `return` before a derivative or a `texture` | at the end of `main` | the same |

Correct is not always enough. A long function that a shader calls from several places is kept once by the compiler and jumped to; on the A16 of an iPad pictures with such jumps in two surfaces were lost, and never without them. `core/apart.ts` therefore gives every place its own copy of the functions named in `LONG`, for every material, before it is compiled. Write them as usual.

`unit`, `sq` and `angle` are in `src/mimei/core/safe.ts`. They come with `GLSL`; a shader without it begins with `${SAFE}`.

- What arrives between corners is not bounded by the corners: with several samples to a pixel its middle can lie outside of the triangle. A varying is limited where it is used, even if every corner keeps to the limits. Only `flat` and `centroid` are safe from this.
- Prefer a guard in the shader to a promise. What the program does promise stands in `scripts/mimei/shaders/bounds.ts`, and the audit compares it with what really arrives.
- Every attribute begins on a multiple of four bytes and is as long as one. WebGL allows three shorts, graphics chips read words.
- A guard must not change the picture where the old way was defined. Compare both.

## Checks

- `npm test` looks through the source for the first rows of the table and tests the analysis itself (`tests/mimei-shaders.test.ts`).
- `npm run mimei:audit` starts the development server and goes through every scene in a real browser. It takes the shaders as three.js hands them over and
  - proves for every operation of every shader that its input lies in the domain (`shaders/domain.ts`: ranges, signs, lengths, what is the same for all pixels, what has been written);
  - draws every shader a second time as a twin that tests its own inputs and results (`shaders/checked.ts`), so that the proof is held against real numbers;
  - watches WebGL (`shaders/guard.ts`): buffers, indices, strides, numbers that are none, completeness of textures and targets, feedback loops, errors;
  - names every shader of the source that was never drawn with, even if it was compiled;
  - puts on, builds and leaves everything six times (`again`): not every round may leave something more on the graphics card.
- `npm run mimei:calls` compiles the shaders the audit has met for the chips of iPads with Apple's own compiler and fails if a function is still jumped to: enter it in `LONG`. It needs Xcode's Metal toolchain and says so if that is missing.
- `--ways light,safe` goes the remaining ways of `core/gpu.ts`, `--engine firefox` or `webkit` takes another browser, `--tours` only some scenes. A new scene or material has to come up in `shaders/tour.ts`.
- `npm run mimei:compare -- --before <old copy>` compares the same moments of all scenes pixel by pixel with an older copy of the repository.
- `npm run ci` runs the audit on your own computer whenever something changed that the museum draws with. GitHub Actions does not run it: without a graphics card it takes more than twenty minutes.

## To be asked in a review

The analysis knows ranges, not relations between two values, and nothing about the look.

1. Is there a new entry in `bounds.ts`? Does the program keep it at every moment, also before the first frame and after a lost context?
2. Is a guard large enough for the numbers that occur, and small enough not to be seen? Does `max` meet a number that is rightly negative?
3. Does a large number (time, place far out) lose the small one that is added to it?
4. Is something read from the target that is being drawn to, or from one that was never cleared?
5. Is everything given back that was borrowed (`dispose`), also when a scene is left early?
6. Does the picture look the same as before (`mimei:compare`), on every way of `core/gpu.ts`? Has nothing been simplified, scaled down or left out for one kind of device?
