# Algorithm

This document describes the sprite generation pipeline, its modules and the rules that the code depends on. The pipeline started as a TypeScript port of SpriteGenerator by Deep-Fold (see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)).

## Pipeline

`generateSprite(settings)` in `src/core/sprite.ts` does steps 1 to 4 and returns a `Sprite`.

The width and the height in the settings are the size of the frame (16 to 128 pixels). The body grid is smaller, so that every animation frame fits: it is `(width − 2) × (height − 2 − 2 × maxBob)`. The 2 is for the outline, and `maxBob` (about `height / 16`) is the room for the bob animation above and below the body.

1. **Shape** (`src/core/shape.ts`). A random fill of the left half is mirrored to the right half. In the two columns next to the center, cells near the vertical center are filled more often, so that the halves connect. Two mirrored random walks add cells. When Symmetry is below 100, cells of the right half are filled again at random. Four steps of cellular automata smooth the shape.
2. **Palettes** (`src/core/palette.ts`). The generator makes a body palette and an eye palette. A procedural palette comes from a cosine formula and a mode. A custom palette uses the given colors. All palettes are sorted from dark to light.
3. **Fill** (`src/core/fill.ts`). A flood fill splits the shape into body groups and the empty space into groups. Each cell gets a shade (a palette index) from fractal noise (`src/core/noise.ts`). A cell with open space above it gets a lighter shade. A cell with open space below it gets a darker shade. Outline cells are added next to the open edges.
4. **Layers** (`src/core/layers.ts`). Body groups that are smaller than 25 % of the largest group are dropped. An empty-space group that the body encloses becomes a hole layer. Its parent is the first body layer that it touches. Some holes become eyes.
5. **Rendering** (`src/render/rasterize.ts`). `rasterizeSprite` draws one frame into RGBA pixels. Without a phase, it draws the rest pose (no motion). In an animation frame, each body layer moves up or down by `round(motion × maxBob × sin(phase + startTime))` pixels. A hole moves with its parent body layer.

## Data model

| Type          | Contents                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Grid`        | `{ width, height, data }`. `data` is a `Uint8Array`, row by row. 1 is a filled cell.                                                                    |
| `SpriteCell`  | `{ x, y, role, shade }`. A `fill` cell uses `palette[shade]` in a body layer and `eyePalette[shade]` in a hole layer. An `outline` cell is black.       |
| `SpriteLayer` | `{ kind, isEye, parent, startTime, cells }`. `kind` is `body` or `hole`. `parent` is the index of the body layer around a hole, or -1 for a body layer. |
| `Sprite`      | `{ width, height, shape, layers, palette, eyePalette }`. The layers are in drawing order: body layers first, then holes.                                |

## Rules that the code depends on

- **Palette index 0 is the darkest color.** The shading gives a higher index to cells with open space above them, and a lower index to cells with open space below them. Thus every palette must go from dark to light. `generateColorScheme` sorts all palettes by perceptual lightness (OKLab L).
- **The eye palette has its own random stream** (`deriveSeed(seed, 1)` in `src/core/rng.ts`). A custom palette does not use the seed, so with a custom palette the eyes use the same colors as the body.
- **Each hole has a body layer as its parent.** The hole moves with its parent, so an eye stays in its socket.
- **Group sizes count only fill cells.** Thus the Outline setting changes only the outline, not the layers.
- **Every eye has a pupil.** The pupil is the fill cells within `sqrt(size) × 0.3` of the center of the eye, or the cell nearest to the center.
- **The highlight test of the fill step compares body palette colors.** Thus the shades can change when the body palette changes.

## Determinism

- The shape and the shades depend on the sprite seed. The palettes depend on the palette seed.
- The same settings always give the same sprite.
- `tests/fingerprints.test.ts` keeps pixel hashes for a fixed set of settings. An unintended change of the output makes this test fail.
