# Algorithm

This document describes the sprite generation pipeline, its modules and the rules that the code depends on. The pipeline started as a TypeScript port of SpriteGenerator by Deep-Fold (see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)).

## Pipeline

`generateMonster(settings)` in `src/core/quality.ts` runs the pipeline with the quality filter, as the app does. `generateSprite(settings)` in `src/core/sprite.ts` runs it without the filter. Both return a `Sprite`.

The width and the height in the settings are the size of the frame (16 to 128 pixels). The body grid is smaller, so that every animation frame fits: it is `(width − 2) × (height − 2 − 2 × maxBob)`. The 2 is for the outline, and `maxBob` (about `height / 16`) is the room for the bob animation above and below the body.

1. **Settings** (`src/core/genome.ts`). The unlocked settings get their values from the monster seed: `resolveGenes(seed, locked)`. Each setting has its own random stream, so a locked setting does not change the others. `genesToSettings` makes the generator settings. The Classic values (`CLASSIC_GENES`) give the original algorithm.
2. **Shape** (`src/core/shape.ts`, called by `generateFrameShape`). A random fill of the left half is mirrored to the right half. The density sets the fill chance, and the body shape (envelope) makes the chance smaller near its edge. In the two columns next to the center, cells near the vertical center are filled more often, so that the halves connect. Mirrored random walks (the limbs) add cells. Straight limbs make a walk keep its direction longer. When Symmetry is below 100, a second body comes from a separate random stream, and the right half takes its cells in areas from a noise mask. Steps of cellular automata smooth the shape (4 steps in the original algorithm).
3. **Quality filter** (`src/core/quality.ts`). `measureQuality` measures the shape: the filled part of the body grid, the largest body part, and the width and the height of the body. When a value is outside the limits, the filter makes a new shape from `deriveSeed(seed, STREAM.retry + attempt)`, up to 12 attempts, and keeps the best one. Only the shape is made for each attempt. Steps 4 to 8 run once (`spriteFromShape`).
4. **Palettes** (`src/core/palette.ts`, `src/core/oklch.ts`). `generatePalettes` makes three palettes with the same number of colors: the body, the accents (holes that are not eyes) and the eyes.
   - The Classic mode uses the cosine palettes of the original algorithm. The eye palette comes from a separate random stream, and the accents use it too.
   - The other modes make OKLCH color ramps. The lightness goes from dark to light, and the hue shifts (shadows toward blue, highlights toward yellow). The hues of the accents and of the eyes come from a color harmony, so that the eyes stand out.
   - A custom palette is used for all three palettes.
5. **Fill** (`src/core/fill.ts`). A flood fill splits the shape into body groups and the empty space into groups. Each cell gets a shade (a palette index) from fractal noise (`src/core/noise.ts`). A cell with open space above it gets a lighter shade. A cell with open space below it gets a darker shade. Outline cells are added next to the open edges.
6. **Layers** (`src/core/layers.ts`). Body groups that are smaller than a part of the largest group are dropped (25 % in the original algorithm; the Floating parts setting changes it). An empty-space group that the body encloses becomes a hole layer. Its parent is the first body layer that it touches. With the classic eye style, some holes become eyes. With placed eyes, all holes are markings (accent palette).
7. **Eyes** (`src/core/eyes.ts`, `src/core/placement.ts`). With an eye style other than classic, the generator places the eyes on the largest body part, or on all body parts when the largest part has no room. A summed-area table of the part tests each eye position in constant time. Positions near the eye line (35 % of the body height from its top) with 1 pixel of body around the eye are best; the random stream `STREAM.eyes` selects one of the best positions. When the eyes do not fit, the fallbacks are: no margin, smaller eyes, fewer eyes, and eyes one by one. Each eye is a layer with its style (round, dot, slit, glow, sleepy, angry), a dark outline (with the Outline setting), and the body part under it as its parent. A blinking eye also has closed cells and a blink range. Design: [docs/design/eyes.md](design/eyes.md).
8. **Mouth** (`src/core/mouths.ts`). With a mouth style other than none, the generator places one mouth on the body part of the eyes (or on the largest body part without eyes), below the lowest eye and 1 pixel of body, centered on the axis. The best row is a quarter of the way from the eyes to the bottom of the body. When the mouth does not fit, the fallbacks are: no margin, a smaller mouth, and a position next to the axis. The mouth comes from the random stream `STREAM.mouth`. Design: [docs/design/mouths.md](design/mouths.md).
9. **Rendering** (`src/render/rasterize.ts`). `rasterizeSprite` draws one frame into RGBA pixels. Without a phase, it draws the rest pose (no motion). In an animation frame, each body layer moves up or down by `round(motion × maxBob × sin(phase + startTime))` pixels. A hole and an eye move with their parent body layer. A blinking eye shows its closed cells in the frames of its blink range: about 1/8 of the loop, and at least one frame when the frame count is known.
10. **GIF export** (`src/render/gif.ts`). `encodeGif` writes the frames as a GIF89a that plays in a loop. All frames share one color table. Index 0 is for the transparent pixels (alpha below 128), because a GIF has no partial transparency. Each frame clears before the next one (disposal 2), so transparent pixels stay transparent. `gifDelays` gives the frame delays in hundredths of a second, without a rounding drift.

## Data model

| Type          | Contents                                                                                                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Grid`        | `{ width, height, data }`. `data` is a `Uint8Array`, row by row. 1 is a filled cell.                                                                                                                                                                                                       |
| `SpriteCell`  | `{ x, y, role, shade }`. A `fill` cell uses `palette[shade]` in a body layer, `eyePalette[shade]` in an eye and `accentPalette[shade]` in another hole. A `pupil` cell is a dark version of the eye color. A `lid` cell has the body color (`palette[shade]`). An `outline` cell is black. |
| `SpriteLayer` | `{ kind, isEye, parent, startTime, cells, closedCells?, blink? }`. `kind` is `body`, `hole`, `eye` or `mouth`. `parent` is the index of the body layer that a hole or an eye moves with, or -1 for a body layer. A blinking eye has `closedCells` and `blink` (a part of the loop).        |
| `Sprite`      | `{ width, height, maxBob, shape, layers, palette, accentPalette, eyePalette }`. The layers are in drawing order: body layers first, then holes, then eyes, then the mouth.                                                                                                                 |

## Rules that the code depends on

- **Palette index 0 is the darkest color.** The shading gives a higher index to cells with open space above them, and a lower index to cells with open space below them. Thus every palette must go from dark to light. `generatePalettes` sorts every palette by perceptual lightness (OKLab L).
- **In the Classic mode, the eye palette has its own random stream** (`deriveSeed(seed, STREAM.eyePalette)`). In the other modes, one stream makes all three ramps. A custom palette does not use the seed, so with a custom palette the accents and the eyes use the same colors as the body.
- **All random stream IDs are in `src/core/streams.ts`.** A new random value needs a new stream ID, so that the existing values do not change.
- **The quality filter changes only the shape seed.** The palettes and the settings stay the same, so a new attempt does not change the colors.
- **The quality filter and the layers step use the same rule for body parts:** groups of filled cells with 4 neighbors, without the parts that the layers step drops. A test checks that `measureQuality` agrees with the layers.
- **Each hole and each eye has a body layer as its parent.** It moves with its parent, so an eye stays in its socket.
- **The eyes and the mouth come after the body, the palettes and the holes, each from its own random stream.** Thus the eye settings do not change the shape or the colors, and blinking (one value from the stream after the placement) does not move the eyes.
- **Group sizes count only fill cells.** Thus the Outline setting changes only the outline, not the layers.
- **Every eye from a hole has a pupil.** The pupil is the fill cells within `sqrt(size) × 0.3` of the center of the eye, or the cell nearest to the center.
- **The highlight test of the fill step compares body palette colors.** Thus the shades can change when the body palette changes.

## Determinism

- The unlocked settings depend on the monster seed. The shape and the shades depend on the sprite seed, or on the retry seed that the quality filter selects. The palettes depend on the palette seed.
- The same settings always give the same sprite.
- `tests/fingerprints.test.ts` keeps pixel hashes for a fixed set of settings. An unintended change of the output makes this test fail.
