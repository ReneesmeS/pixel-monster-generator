# Roadmap

This file tracks the planned work and its progress. After each step, the app stays in a usable state. For the details of a review item (for example, G1 or U3), refer to the [project review](review/findings.md).

## Goals

1. **Variety.** With few or no settings, the generator makes a wide range of different monsters.
2. **Quality.** The app is fast, polished and light. It is easy to understand and use.
3. **Control.** Settings can limit the generator to a specific type of monster. Later, settings will also control features such as eyes and mouths.

## Design principles

- **Each setting is a range, not a fixed value.** If a setting is unlocked, each monster gets a random value from the full range. If you lock a setting, the generator uses only the value or the range that you set.
- **Each setting has its own random stream.** When you lock one setting, the results of the other settings do not change.
- **One schema defines all settings.** The controls, the validation, the random values and the share links all come from this schema.
- **The generator is a set of small, pure modules.** A new feature is a new module plus some new schema entries.
- **The app stays light.** It has no UI framework, no WebGL, no backend and no runtime dependencies.

## Decisions

| Topic                     | Decision                                                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sprite size               | 16 to 128 pixels for the frame. The body is smaller: the frame keeps room for the outline and the bob animation.                                                              |
| Body style                | Auto. The generator can make connected bodies and bodies with floating parts.                                                                                                 |
| Fixes to the current code | No separate fix pass. The fixes go into the new structure in step 3.                                                                                                          |
| Workflow                  | Local work on one branch for each step. When a step is ready, `main` is fast-forwarded and pushed. The push deploys the site.                                                 |
| Project name              | Open. The repository is `pixel-monster-generator`, and the app is "Pixel Monster Maker".                                                                                      |
| Gallery                   | A toggle next to the single-monster view. The single view stays the default.                                                                                                  |
| Locks                     | All settings are unlocked by default, except Symmetry (locked at 100) and Blink (locked on). A change of a value locks the setting. Lock all and Unlock all change all locks. |
| Project review            | `docs/review/` stays as a closed record. All its items are fixed. The changelog, this roadmap and the test names use its IDs.                                                 |

## Step 1: Maintenance

- [x] Add the license notice of SpriteGenerator and a credits section (S3)
- [x] Update Vite to remove the known vulnerabilities (S1)
- [x] CI: Node.js 24, current action versions, checks for pull requests (S2)
- [x] `package.json`: private, `engines` and `license` fields; add `.nvmrc` (S4)
- [x] README: link to the live demo (S6)
- [x] Add a favicon and remove the unused files (U11)
- [x] Add the changelog and this roadmap

## Step 2: Tests and tools

- [x] Unit tests with Vitest. `npm run check` runs the type check, the lint, the tests and the build. (S5)
- [x] A rasterizer that runs without a browser. It makes the same pixels as the app.
- [x] Tests for the open review items that are expected to fail until they are fixed
- [x] A contact-sheet tool (`npm run sheet`) that makes one image with 100 monsters and prints quality metrics
- [x] Pixel fingerprints of the current output, for comparison with later changes
- [x] Biome for formatting and linting

## Step 3: Correct behavior

Each fix has a test with the ID of the review item in its name.

- [x] Core data model: typed-array grids. Each cell has a palette index and a role (fill, outline, pupil). Holes link to their body layer. (G11, G12)
- [x] Palettes: dark-to-light order and an independent eye palette (G1–G4)
- [x] Renderer and export: margin, rest pose, pupils, eyes that move with their body, correct sheet order (G5–G8, E1–E3)
- [x] Upscaled PNG and sprite-sheet export (×2, ×4, ×8)
- [x] App state: one state object from the settings schema, share links, correct history and labels (U1–U11)
- [x] Size range from 16 to 128 pixels (G10, P1)
- [x] A credits link and the license texts in the app
- [x] Remove the temporary lint exceptions for `src/main.ts` and `src/style.css` in `biome.json`

## Step 4: Variety

- [x] Settings that change with each monster until you lock them: body shape, density, smoothing, limbs, symmetry, floating parts
- [x] Symmetry that keeps the structure of the body (G9)
- [x] Palettes v2: OKLCH ramps with hue shift, color harmonies, and separate ramps for the body, the accents and the eyes
- [x] Quality filter: reject bad results and generate again from a derived seed
- [x] Gallery view with "More like this"
- [x] A "Classic" preset with the current look
- [x] Faster generation: noise tables, a shape-only quality test, and a gallery that draws over many frames

## Step 5: Polish and GIF export

- [x] Check the new settings, the tips and the gallery in the light theme and on a small screen
- [x] Status messages that go away after a few seconds
- [x] A still preview when the system asks for less motion
- [x] Animated GIF export, with a built-in encoder
- [x] New README animations: monsters of the current generator

## Step 6: Features and control

- [x] Eyes: count, size, style, arrangement, blink animation (see the [design note](design/eyes.md))
- [ ] Eyes that look in a random direction (a separate setting)
- [x] Mouths: style and size (see the [design note](design/mouths.md))
- [ ] Mouths that open and close in the animation (chomp)
- [ ] Horns, tails, wings, markings
- [ ] Presets (for example: slime, bug, bat)
- [ ] Shapes that keep their proportions at large sizes. At 96 pixels and more, the bodies are thin and very detailed, and the quality filter needs more attempts.
- [ ] Generation in a Web Worker, if large sizes need it. At 128 pixels, a change with the gallery open can take about 0.3 s.
