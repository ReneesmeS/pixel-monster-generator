# Findings

> **Status: closed.** All these findings are fixed. The [changelog](../../CHANGELOG.md) lists the fixes with their IDs.

Every issue found in the review, grouped by area. Each entry lists where it is, what happens, the evidence, and a suggested fix.

**Severity:** **High** means a core feature is visibly wrong for most users in the default state. **Medium** means it's wrong in a common flow, or it hangs or crashes on plausible input. **Low** covers edge cases and polish. **Nit** is code hygiene with no user-visible effect.

Line numbers refer to commit `aea624b`, and the source links open the code at that commit. "Upstream" means Deep-Fold's [SpriteGenerator](https://github.com/Deep-Fold/SpriteGenerator) (Godot), which the generator is ported from. Comparing against it separates deliberate changes from porting slips.

| Area                                                      | IDs    |
| --------------------------------------------------------- | ------ |
| [Generation & rendering](#generation--rendering)          | G1–G12 |
| [Export](#export)                                         | E1–E3  |
| [UI & state](#ui--state)                                  | U1–U11 |
| [Performance](#performance)                               | P1     |
| [Setup, tooling & repository](#setup-tooling--repository) | S1–S6  |

---

## Generation & rendering

### G1 · High · The default palette is ordered light→dark, so every default monster is lit from below

- **Where:** Berry Nebula is defined at [src/main.ts:49-52](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L49-L52) and is the default palette ([src/main.ts:278](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L278)). The shading is in [src/core/colorFiller.ts:59-93](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/colorFiller.ts#L59-L93).
- **What happens:** The shading assumes palette index 0 is the darkest color. Cells with open space above get a higher index (`n += 0.45` when `!up`), and cells with open space below get a lower one (`n -= 0.45` when `!down`). Berry Nebula is listed lightest-first (luminance by index: 0.82 → 0.02), so highlights land on the undersides and the tops go dark. The built-in "Clouds" isn't ordered by brightness at all (it's a hue gradient, V-shaped in luminance).
- **Evidence:** In 400 default sprites, the top edges were lighter than the bottom edges in **0%** of them (mean luminance difference −0.58). With the palette order reversed, it's 100%.

  ![Default palette (top) vs the same palette reversed (bottom), same seeds](media/lighting-default-vs-reversed.png)

  _Top: today's default. Bottom: the same seeds with Berry Nebula reversed (dark→light)._
- **Fix:** Don't depend on the order the palette is written in. Sort custom palettes by luminance before use, so hand-made palettes work however they're entered. Document the "index 0 = darkest" invariant in `docs/ALGORITHM.md`.

### G2 · High · Procedural palettes lost the luminance ramp, so most modes shade wrong and look muddy

- **Where:** [src/core/colorSchemeGenerator.ts:153-167](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/colorSchemeGenerator.ts#L153-L167). Mode presets are at [43-93](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/colorSchemeGenerator.ts#L43-L93).
- **What happens:** Upstream builds each entry as `a + b·cos(2π(c·t + d)) + 0.8·t`. The `+ 0.8·t` term forces the palette to run dark→light, which the shading depends on (G1). The port drops that term and uses hand-tuned per-mode presets instead, and several of those run the cosine downhill. For example, "Warm" goes from phase 0.1 to 0.4, where cos falls from +0.81 to −0.81. "Contrast" adds a similar ramp (`v += contrast·t`), but its neutral UI value is 0, so by default no ramp is applied.
- **Evidence:** 300–400 seeds per row, custom palette cleared:

  | Mode               | Rank corr. index ↔ brightness | Sprites lit from above | Mean luminance | Near-black entries |
  | ------------------ | ----------------------------- | ---------------------- | -------------- | ------------------ |
  | Random             | +0.88                         | 97.7%                  | 0.22           | 21%                |
  | Warm               | −0.86                         | 1.3%                   | 0.12           | 29%                |
  | Cool               | 0.00                          | 46%                    | 0.09           | 26%                |
  | Pastel             | −0.13                         | 39%                    | 0.50           | 0%                 |
  | Monochrome         | −0.87                         | 5%                     | 0.54           | 0%                 |
  | _Upstream formula_ | _+0.88_                       | _97%_                  | _0.60_         | _1.5%_             |

  Random, Warm and Cool palettes are also very dark. About a quarter of their entries are near-black, so they blend into the black outline.

  ![Current Random-mode palettes (left) vs the upstream formula (right)](media/palettes-current-vs-upstream.png)

  _Left: current Random mode. Right: the upstream formula, re-implemented with the same seeds. Bottom row: Berry Nebula as the app uses it._
- **Fix:** Restore the ramp (`+ k·t`, k ≈ 0.8) in the base formula, and express modes as adjustments on top of it (hue target, saturation scale). Alternatively, sort the final palette by luminance. Add a test that asserts non-decreasing luminance for every mode.

### G3 · High · The eye palette is always identical to the body palette

- **Where:** [src/core/spriteGenerator.ts:88-92](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/spriteGenerator.ts#L88-L92)
- **What happens:** `eyePalette` is generated with the same settings and the same seed as `palette`, so the two are byte-identical. The `mode ?? 'monochrome'` fallback never runs because the UI always passes a mode. Upstream draws two schemes from one RNG stream, which gives eyes, mouths and spots their own contrasting colors.
- **Evidence:** The palettes were identical in 400/400 sprites, with both custom and procedural palettes.
- **Fix:** Derive a separate eye seed (e.g. `hash(seed, 'eyes')`). Also decide how eyes should be colored when a custom palette is in use, for example a hue-shifted copy of that palette or a small dedicated eye palette.

### G4 · Medium · Custom palettes are shuffled or wrapped when Colors ≠ palette length

- **Where:** [src/core/colorSchemeGenerator.ts:135-150](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/colorSchemeGenerator.ts#L135-L150)
- **What happens:**
  - **More colors than Colors:** A random subset is taken, in random order. For example, Berry Nebula at Colors = 6 gives luminances `0.51 0.36 0.08 0.67 0.14 0.20`.
  - **Fewer colors than Colors:** The list repeats cyclically. For example, Apollo blue (6 colors) at Colors = 8 gives `0.12 … 0.82, 0.12, 0.22`, so the highlight indices wrap to the darkest colors. Correct top lighting drops from 100% to 73%.
  - Applying a saved palette doesn't update Colors. Most built-ins have 6 colors and the default is 8, so picking almost any built-in triggers this.
- **Fix:** Sort by luminance, then resample evenly to N. When reducing, pick evenly spaced entries. When expanding, interpolate or repeat the nearest entries. The simplest UX fix is to set Colors to the palette's length when it's applied.

### G5 · Medium · Eyes are drawn as solid dark blobs instead of having a pupil

- **Where:** [src/render.ts:133-137](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/render.ts#L133-L137), plus the same code in the unused `drawSprite` at [65-69](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/render.ts#L65-L69).
- **What happens:** Upstream darkens only the cells within `sqrt(size)·0.3` of the eye's centroid, which gives a pupil inside a colored eye. The port darkens every cell of the eye layer, including its outline cells, to 15%. It also paints each eye cell twice, and the first fill is immediately overdrawn.
- **Evidence:**

  ![Whole-eye darkening (top) vs pupil only (bottom)](media/eyes-whole-vs-pupil.png)

  _Top: current. Bottom: pupil only (the upstream behavior). Same sprites, with the palette order fixed so the eyes are easier to see._
- **Fix:** Apply the centroid cutoff.

### G6 · Medium · Sprites have no margin, so outlines and motion are clipped at the canvas edges

- **Where:** The map is generated at the canvas size ([src/main.ts:574-595](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L574-L595)), and frames are drawn at exactly W×H ([src/render.ts:86-94](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/render.ts#L86-L94)).
- **What happens:** Outline cells sit one cell outside the body, so any body cell on the border loses its outline. Parts that bob near an edge get cut off. Upstream exports at (W+2)×(H+2) with a 1-px offset. The port's earlier `drawSprite` had padding too, but the change that separated sprite resolution from display size dropped it.
- **Evidence:** 92% of default sprites touch the border, and 82% have outline cells outside the canvas. See also the image under E1.
- **Fix:** Keep a margin. Rasterize into (W + 2 + 2·maxBob) × (H + 2 + 2·maxBob). If W×H must be the final file size, generate the body at (W − 2)×(H − 2) instead. Make the choice explicit in the UI ("canvas size" vs "body size").

### G7 · Medium · Clamping each layer separately at the edges breaks the animation

- **Where:** [src/render.ts:108-123](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/render.ts#L108-L123)
- **What happens:** Each layer's vertical offset is clamped on its own to keep that layer inside the canvas. This causes three problems:
  1. A body layer pinned at an edge stops moving while the eye inside it keeps moving, so the eye slides out of its socket.
  2. Motion flattens against the edges, which looks jerky.
  3. Layers whose outline extends past the edge are shifted even when Move Amount is 0. A layer touching both edges is forced to ±1.
- **Evidence:** In 172 of the 194 sprites that have rendered eyes or holes (89%), an eye drifts away from its parent layer in at least one frame. With movement set to 0, 59% of sprites still have a shifted layer.
- **Fix:** Remove the per-layer clamp. Give the canvas a margin instead (G6), and link each eye or hole to its parent layer so the two share one offset.

### G8 · Low · Motion amplitude is in absolute pixels and too large for small sprites

- **Where:** [src/render.ts:105-106](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/render.ts#L105-L106)
- **What happens:** The amplitude is `(startTime % 5 + 2) · 5 · moveAmount`. At the default Move Amount of 0.2, that's 2–6 px on a 32-px sprite, or 6–19% of its height. The formula comes from the old renderer, which drew 14-px cells, so the values meant fractions of a cell. Since the switch to 1 px per cell they mean whole cells. The amplitude also doesn't scale with sprite size: it's violent at 16 px and barely visible at 256 px. Upstream computes the same value but never uses it; it actually applies a fixed ±20 screen px, which is about ±2 cells on its 45-cell default.
- **Fix:** Define the amplitude in sprite pixels (e.g. 1–2 px × Move Amount), optionally scaled by sprite height. Keep the per-layer phase variety.

### G9 · Low · The asymmetry pass has a dead branch and erases the structural passes

- **Where:** [src/core/mapGenerator.ts:59-73](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/mapGenerator.ts#L59-L73). The symmetry slider is an addition in this port.
- **What happens:** The loop covers `x ∈ [ceil(w/2), w)`, but the "reinforce the center columns" check looks for `floor(w/2) − 1` and `floor(w/2) − 2`. Both are in the left half, so the check never passes. At low symmetry, the right half is replaced with uniform noise, which also overwrites the random walks and the central spine. The result looks like a lopsided blob rather than an asymmetric creature.
- **Fix:** Mirror the condition so it tests whether `w − 1 − x` is a center column. Better still, generate the right half with the same structure as the left (its own walks and spine) and blend the two.

### G10 · Low · The allowed sizes don't match what the algorithm can do

- **Where:** The UI clamps width and height to 1–1024 ([src/main.ts:498-499](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L498-L499)). The generator forces a minimum of 8 ([src/core/spriteGenerator.ts:77-80](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/spriteGenerator.ts#L77-L80)).
- **What happens:**
  - **Sizes 1–7:** The generator silently uses 8×8, and the frame crops the result. At 4×4, 64 of 82 drawn cells fall outside the frame, so the preview shows four giant blocks.
  - **Sizes above about 64–128:** The fixed constants (two 100-step walks, noise period 30, the "keep groups ≥ 25% of the largest" filter) are tuned for small sprites. Larger sizes give a field of fragments instead of a monster.
  - Large sizes are also slow (see P1).

  ![The same seed at 16, 32, 64, 128 and 512 px](media/sizes.png)

  _The same seed at 16, 32, 64, 128 and 512 px. Upstream limits sizes to 10–128._
- **Fix:** Limit the UI to the generator's real range, or scale the walk length and noise period with size.

### G11 · Low · Outline cells inflate group sizes

- **Where:** Outline cells are pushed into `group.arr` ([src/core/colorFiller.ts:63-92](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/colorFiller.ts#L63-L92)), and group size is read from `arr.length` ([src/core/spriteGenerator.ts:36-37](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/spriteGenerator.ts#L36-L37)).
- **What happens:** The largest-group size, the 25% keep threshold, and `start_time` (which sets each layer's animation phase and amplitude) all count outline cells, including duplicates. As a result, toggling Outline can change which parts survive and how they move. Upstream has the same behavior.
- **Fix:** Keep outline cells in a separate list per group, and size groups by their body cells only.

### G12 · Nit · RNG, noise and core hygiene

- `SeededRng.nextFloat()` divides by `0xffffffff`, so it can return exactly 1.0 (a 1 in 2³² chance). The Fisher–Yates shuffle in `buildCustomPalette` would then index past the end of the array. Divide by `2 ** 32` instead.
- xorshift32 is seeded directly, so small or adjacent seeds produce correlated first outputs. Scramble the seed first (e.g. splitmix32), or use mulberry32 or sfc32.
- `randBool(chance)` returns true with probability `1 − chance`. The name is inverted (inherited from upstream).
- `hash2D` multiplies with floating-point `*` instead of `Math.imul`. For 99.7% of lattice points the product exceeds 2⁵³, so low bits are lost. Measured: the output is still statistically uniform, so this is about intent and clarity, not visible quality.
- `generateColorScheme` falls back to `Math.random()` when no seed is given, so the core isn't strictly pure. `main.ts` also runs one throw-away generation at startup ([src/main.ts:249-256](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L249-L256)).
- Smaller items:
  - `TWO_PI = 6.28318` should be `Math.PI * 2`.
  - `floorDivIndexWrap` is a modulo, not a floor-division.
  - snake_case (`start_time`, `hue_shift`) and camelCase are mixed.
  - `MODES` is defined in two files.
  - A local `const applyModeAdjustments` shadows the function of the same name.
  - `drawSprite` in `render.ts` is unused.

---

## Export

### E1 · High · "Export PNG" saves a displaced animation frame at W×H

- **Where:** [src/main.ts:892-913](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L892-L913) and [src/main.ts:580-591](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L580-L591)
- **What happens:** Export uses `cachedAnimationFrames[0]`. Every frame is rendered with `animate: true`, and frame 0 is at phase 0, where each layer is still offset by its own `startTime`. It is not the rest pose. The saved PNG therefore has parts shifted by up to 6 px, eyes out of their sockets, and clipped outlines (G6). Unticking "Animate" shows this same frame rather than a still sprite. Upstream turns movement off for export and uses a (W+2)×(H+2) canvas.
- **Evidence:** The PNG the app actually downloaded matched frame 0 from the verification harness pixel-for-pixel, and did _not_ match the rest pose. 94.5% of default sprites have at least one displaced layer in frame 0.

  ![Export today (red, 32×32) vs rest pose with a 1-px margin (green, 34×34)](media/export-vs-rest-pose.png)

  _Top, red box: what Export PNG saves today (32×32). Bottom, green box: the same sprite at rest with a 1-px margin. In the top row, look for clipped outlines at the edges and parts shifted up or down (4th, 8th)._
- **Fix:** Render a dedicated rest pose (all offsets 0) with a margin. Use it for the PNG export and for "Animate off". Offer integer upscaling on export (×1, ×4, ×8).

### E2 · Medium · Sprite sheets are laid out right-to-left

- **Where:** [src/main.ts:935](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L935): `targetX = (frameCount - 1 - frame) * frameWidth`
- **What happens:** The start frame ends up in the rightmost cell. Engines and tools read sheets left-to-right, so "Forward" sheets play backwards and "Reverse" sheets play forwards. A sine bob still loops cleanly, but the wave across the parts travels the opposite way from the preview.
- **Evidence:** In a downloaded sheet, all 16 tiles matched the reversed order and did not match the forward order.
- **Fix:** Use `targetX = frame * frameWidth`. Consider also exporting a small JSON file alongside the sheet (frame size, count, fps, direction), and an animated GIF/APNG/WebP option.

### E3 · Low · Large exports can fail silently

- Sheet width is W × frames, which can reach 1024 × 64 = 65,536 px. That exceeds the per-side canvas limit in Chromium and Firefox (32,767 px) and iOS Safari's total-area limit, so the export can come out blank. (This follows from those limits; it wasn't reproduced.)
- Downloads are built from base64 data URLs (`toDataURL`). `canvas.toBlob()` with `URL.createObjectURL()` is lighter.
- **Fix:** Use `toBlob`, and wrap wide sheets onto multiple rows.

---

## UI & state

### U1 · High · Random Color, Mode, Jitter and Palette Seed do nothing in the default state

- **Where:**
  - The custom-palette textarea starts filled with Berry Nebula ([src/main.ts:278](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L278)).
  - Every Lock box starts checked ([src/main.ts:120-137](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L120-L137)).
  - The generator only uses Mode and Jitter when no custom palette is set: `applyMode = customPalette.length === 0` ([src/core/colorSchemeGenerator.ts:251](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/colorSchemeGenerator.ts#L251)).
- **What happens:** Because the textarea is pre-filled, the generator starts in custom-palette mode:
  - Mode and Jitter only affect procedural palettes, so they do nothing.
  - Palette Seed only matters when a custom palette has to be subsampled (G4), so it does nothing at the default Colors = 8.
  - With every Lock checked, the only thing Random Color can change is the hidden auto palette seed, which also has no effect here. The button visibly does nothing.

  Separately, **Next** and **Random Shape** run identical code ([src/main.ts:750-766](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L750-L766)).
- **Evidence:** Reproduced in the production build. Random Color, Mode = Warm, Jitter = 0.8 and Palette Seed = 12345 each produced no pixel change. After Unlock All, Random Color does change the output.
- **Fix:**
  - Make the palette source explicit ("Procedural" vs "Custom: \<name\>"), and disable or hide the controls that don't apply to the current source.
  - Default to procedural, or start with the locks off.
  - Make sure Random Color always changes something visible. In custom mode it could apply a hue shift or switch to a different built-in palette.
  - Merge Next and Random Shape, or rename one of them.

### U2 · Medium · Seed history loses monsters

- **Where:** [src/main.ts:538-545](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L538-L545), [701](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L701), [721-724](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L721-L724), [750-761](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L750-L761)
- **What happens:**
  1. **Next always generates a new monster.** After you go back with Previous, there's no way forward again, and the newer entries are discarded.
  2. **The symmetry slider writes to history.** `regenerate()` defaults to `pushHistory: true`, and `pushSeed` compares against the _last_ entry instead of the current one. Going back and then touching the slider duplicates the current seed and drops the newer entries.
  3. **Only the shape seed is stored.** Going back after Random All restores the shape but keeps the _current_ colors.
  4. **Typed seeds are never recorded.**
- **Evidence:** In the production build, the sequence Next, Next, Previous, nudge slider, Previous showed the same monster again. The third monster could not be recovered.
- **Fix:**
  - Store full state snapshots (or URL hashes) in the history.
  - Make Next step forward when forward history exists, and only generate a new monster at the end. Upstream's arrow keys work this way.
  - Compare against `history[index]` instead of the last entry.
  - Add ←/→ keyboard shortcuts.

### U3 · Medium · The Colors field isn't clamped, so large values freeze or crash the tab

- **Where:** `colors: Number(colorsInput.value)` at [src/main.ts:518](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L518). `generateSprite` only enforces a minimum ([src/core/spriteGenerator.ts:81](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/core/spriteGenerator.ts#L81)).
- **What happens:** `max="12"` only limits the spinner arrows, not what you can type:
  - 1,000,000 takes about 2 s per change.
  - `100000000` or `1e999` (Infinity) builds palettes until memory runs out. In Node with a 512 MB heap this ended in a fatal out-of-memory error. In a browser, the tab hangs and then crashes.

  Other fields have the same problem. Seed, symmetry and the palette adjusters accept any value, and `1e999` in Hue Shift produces NaN colors that the canvas silently ignores.
- **Fix:** Clamp in `readState` (2–12 or 2–32), and again in `generateSprite` as a backstop. Validate every numeric field from a single schema (see [architecture.md](architecture.md#proposed-structure)).

### U4 · Medium · The Start Frame field is rewritten 60 times a second

- **Where:** `readAnimationRuntimeSettings()` writes `startFrameInput.value` and `.max` on every `tick` ([src/main.ts:661-674](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L661-L674), [958-959](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L958-L959)).
- **What happens:** You can't clear the field; it snaps back to `0` within a frame. An out-of-range value is replaced while you're still typing (at 16 frames, typing 40 immediately becomes 15).
- **Fix:** Have the render loop read the value without writing it. Normalize only on `change` or blur, and show invalid input instead of overwriting it.

### U5 · Medium · Field labels are attached to the wrong controls

- **Where:** [src/main.ts:114](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L114), [120](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L120), [129-137](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L129-L137)
- **What happens:** A `<label>` without a `for` attribute labels its _first_ labelable descendant. For Mode, Palette Seed, Jitter, Hue Shift, Saturation, Brightness and Contrast, that's the Lock checkbox. For Symmetry, it's the `<output>`. As a result:
  - Clicking the words "Hue Shift" toggles its Lock checkbox.
  - The checkbox's accessible name is "Hue Shift Lock".
  - The 8 actual inputs have no label at all (`input.labels.length === 0`).
- **Fix:** Use `for`/`id` pairs, and make each lock its own control with an `aria-label` such as "Lock hue shift". Also give the canvas `role="img"` and an `aria-label` (e.g. "Monster sprite, seed 123").

### U6 · Low · Colors can't be reproduced from the seed

- **Where:** `autoPaletteSeed` ([src/main.ts:244](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L244), [548](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L548))
- **What happens:** When Palette Seed is "auto", the app uses a random hidden seed that is never shown. Entering the same seed later, or reading it from the `monster-<seed>.png` filename, gives the same shape but different procedural colors. Settings aren't saved across reloads, and there's no share link.
- **Fix:** Derive the palette seed from the main seed by default, show it in the UI, and keep the full state in the URL hash. A link or exported filename would then reproduce the monster exactly.

### U7 · Low · With site storage blocked, the app renders once and then stops responding

- **Where:** `getInitialTheme` and `applyTheme` access `localStorage` without a guard ([src/main.ts:314-326](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L314-L326)). They run at the top level of the module, before any event listener is attached.
- **What happens:** When storage access throws (site data disabled, some privacy modes), the result is an uncaught `SecurityError`. The first monster is drawn, but no button works and the animation never starts. This was reproduced in headless Chrome. `loadSavedPalettes` is guarded, but `persistSavedPalettes` isn't.
- **Fix:** Add a small safe-storage wrapper (try/catch with an in-memory fallback), and attach event listeners before setting up optional features.

### U8 · Low · Theme handling

- The detected OS theme is saved to `localStorage` on first load ([src/main.ts:317](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L317), [714](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L714)). From then on the app no longer follows OS theme changes, even if the user never pressed the toggle.
- The theme is applied only after the JS bundle runs, so dark-mode users can see a light flash on load.
- There's no `color-scheme` property, so native controls and scrollbars stay light in dark mode.
- **Fix:**
  - Save the theme only when the toggle is pressed.
  - Set the theme from a small inline `<head>` script, or default it with `prefers-color-scheme` in CSS.
  - Add `color-scheme: light dark`.

### U9 · Low · Rough edges in saved palettes

- Colors aren't validated on save:
  - Invalid entries are silently dropped at generation time.
  - `#rgb` shorthand is rejected.
  - If every entry is invalid, the app silently falls back to a procedural palette.
- Saving a palette sorts the whole list, built-ins included ([src/main.ts:820](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L820)). The order of the Default group changes after the first save.
- Choosing from the dropdown already applies the palette, so the separate "Apply Palette" button is redundant.
- Applying a palette doesn't update Colors (G4).
- There's no swatch preview, and no way to import or export palettes (e.g. Lospec hex lists).

### U10 · Low · The UI does more work than it needs to

- The requestAnimationFrame loop runs all the time, even when playback is paused ([src/main.ts:623-647](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L623-L647), [950-974](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/main.ts#L950-L974)). Every frame it:
  - re-reads and clamps the inputs,
  - resets `canvas.width` and `canvas.height`, which reallocates and clears the canvas,
  - calls `getBoundingClientRect()`, which forces a layout,
  - and redraws.
- Settings that only affect playback (FPS, Direction, Start Frame, Animate) trigger a full regeneration: map, automata, palette, flood fill and every frame. Every `input` event while dragging the symmetry slider does the same.
- **Fix:** Redraw only when the frame index or canvas size changes, use a `ResizeObserver` for scaling, and memoize each pipeline stage on the inputs it actually depends on (see [architecture.md](architecture.md#data-flow)).

### U11 · Nit · HTML and CSS details

- `.panel p` has specificity 0,1,1, which beats `.hint` and `.status` (0,1,0). Their intended font size and margins never apply ([src/style.css:122-126](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/style.css#L122-L126) vs [185-189](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/style.css#L185-L189) and [247-252](https://github.com/ReneesmeS/pixel-monster-generator/blob/aea624b/src/style.css#L247-L252)).
- `.inline-field` is never used.
- `image-rendering: crisp-edges` comes after `pixelated`, so it wins in browsers that support both. Put `pixelated` last.
- `100vh` on the fixed stage can hide content under the toolbars of iPadOS and mobile browsers. Use `100dvh`.
- On narrow screens, the app title appears below the canvas and all the buttons.
- There's no favicon, so every load logs a 404 for `/favicon.ico`. `public/vite.svg` is an unused leftover from the Vite template.
- The preview scale is a whole number of CSS pixels. On screens with a fractional device-pixel ratio (1.25, 1.5), sprite pixels render at uneven sizes. Compute the scale in device pixels instead.

---

## Performance

### P1 · Low · Large sizes block the main thread

- `generateSprite` alone takes about 0.3 s at 256², about 1 s at 384–512², and about 3.8 s at 768–1024² (measured in Node 22). After that, the frame cache draws each of 16 frames with one `fillRect` call and one CSS color string per cell. All of this runs on the main thread on every change, including every `input` event while dragging the symmetry slider.
- `groupIsTouchingGroup` costs O(|A|·|B|) for each pair of groups.
- **Fix:**
  - Limit sizes (G10).
  - Rasterize with `ImageData` and a `Uint32Array`: one pass per frame, with no string allocation.
  - Test adjacency with a cell → group label grid, which is O(cells).
  - If large sizes stay, move generation into a Web Worker.

---

## Setup, tooling & repository

### S1 · Medium · Dev dependencies have known security advisories

`npm audit` reports 6 advisories (5 high, 1 low) in `vite@7.3.1` and its transitive dependencies: esbuild, postcss, picomatch, nanoid and source-map-js. Most are dev-server file-read and path-traversal issues. The deployed static site isn't affected, but anyone who runs `npm run dev` is. `npm audit fix` resolves all of them within the current version range (vite 7.3.8). Vite 8 and TypeScript 7 are available, but those are bigger upgrades to do separately.

### S2 · Medium · CI runs on an end-of-life Node version with old action versions

- `node-version: 20`: Node 20 reached end of life in April 2026. Current LTS lines are 22, 24 and 26. Vite 7 needs Node ≥ 20.19 or ≥ 22.12.
- Action versions, in use → latest:
  - `checkout` v4 → v7
  - `setup-node` v4 → v7
  - `configure-pages` v5 → v6
  - `upload-pages-artifact` v3 → v5
  - `deploy-pages` v4 → v5
- `cancel-in-progress: true` can cancel a Pages deployment partway through. GitHub's Pages starter workflows use `false`.
- The `pages: write` and `id-token: write` permissions are granted to every job. Scope them to the deploy job.
- Nothing runs on pull requests, and the only check is the build. Add a check workflow (typecheck, lint, test) for pull requests and pushes, and make deployment depend on it.

### S3 · Medium · Include the upstream MIT notice

The generator (`src/core/*` plus the layer and animation logic in `render.ts`) closely follows Deep-Fold's [SpriteGenerator](https://github.com/Deep-Fold/SpriteGenerator) (Godot, MIT, © 2021 Deep-Fold). It uses the same module split, the same function structure and the same tuning constants. `LICENSE` currently credits that project as inspiration and states that no source code was copied. MIT's only condition is that its copyright and permission notice is included with "substantial portions" of the software, and a close port is safest treated as one. The steps below are cheap and remove any ambiguity:

- Add Deep-Fold's notice verbatim, either as a second section in `LICENSE` or in a `THIRD_PARTY_NOTICES.md`.
- Describe the core as "a TypeScript port of Deep-Fold's SpriteGenerator".
- Link the upstream repository from the README.

### S4 · Low · `package.json` hygiene

- `"private": false` means an accidental `npm publish` would publish the app. Apps should set `"private": true`.
- There's no `engines` field or `.nvmrc`, so the local Node version isn't pinned to match CI.
- `check` runs `tsc` twice: once in `typecheck`, and again in `build`.
- There's no `license` field.

### S5 · Low · No tests, linting or formatting

The core is pure and deterministic, which makes it ideal for unit tests, but there are none. Most findings in G and E above could each be caught by a one-line regression test. Suggested setup:

- **Tests:** Vitest, which reuses Vite's config.
- **Linting:** ESLint with typescript-eslint, or Biome.
- **Formatting:** Prettier with `semi: false, singleQuote: true`, which matches the current style.

Details are in [architecture.md](architecture.md#testing).

### S6 · Low · Documentation and naming

- The README doesn't link to the live GitHub Pages demo, which is the first thing most visitors look for. It also has no feature list or guide to the controls.
- The GitHub repository is named `pixel-monster-generator`, but `package.json`, the README and the page title all say "Pixel Monster Maker". Pick one name; the repository name is also part of the Pages URL.
- `docs/ALGORITHM.md` should document the assumptions the code relies on:
  - palette index 0 is the darkest color,
  - the eye palette is independent of the body palette,
  - how the seeds are derived,
  - and that layers are drawn in order, with eyes on top.

  It currently says the palette is deterministic "only when a palette seed is provided". In practice, the UI always passes a hidden one (U6).
