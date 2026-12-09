# Design note: mouths

Status: implemented in step 6. This note describes how the generator places and draws mouths. It uses the placement method of the eyes (see [the eyes note](eyes.md)): an area of the body, a summed-area table for the fit tests, scores, and fallbacks.

## Goals

1. Most monsters have a mouth below their eyes, with no settings.
2. Settings for the mouth: style and size, each with a Lock box.
3. The mouth moves with its body part. It does not change the body, the colors or the eyes.
4. The Classic preset does not change: it has no mouths, as the original algorithm.

## Room for a mouth

Measurements of 300 monsters with the Default preset, with their eyes. The mouth goes on the body part of the eyes, below the lowest eye and its outline. A w × h mouth in a 32-pixel frame (larger frames scale it as the eyes).

| Frame   | Centered, with a margin of 1 pixel | Centered, no margin          | Anywhere below the eyes, no margin |
| ------- | ---------------------------------- | ---------------------------- | ---------------------------------- |
| 32 × 32 | 4×1 61 %, 4×2 44 %, 6×2 37 %       | 4×1 88 %, 4×2 79 %, 6×2 71 % | 4×1 95 %, 4×2 90 %, 6×2 78 %       |
| 64 × 64 | 4×1 58 %, 4×2 37 %, 6×2 31 %       | 4×1 84 %, 4×2 65 %, 6×2 57 % | 4×1 97 %, 4×2 83 %, 6×2 73 %       |

Thus:

- A mouth fits less often than the eyes, because holes and markings are often on the center axis below the eyes.
- A mouth can touch the outline (no margin). Then a medium mouth fits centered on 4 monsters of 5.
- When the center has no room, a mouth near the center axis fits on 9 monsters of 10.
- Large mouths (8 × 3) fit on half of the monsters or fewer. The size fallback is important.

## Proposal

### Settings

Two new genes with their own random streams (17 and 18):

| Setting    | Values                                       | Auto (each monster)                                                           |
| ---------- | -------------------------------------------- | ----------------------------------------------------------------------------- |
| Mouth      | none, line, smile, frown, open, fangs, grin  | smile 25 %, line 15 %, open 15 %, fangs 15 %, grin 10 %, frown 5 %, none 15 % |
| Mouth size | 2 to 8 (width in pixels in a 32-pixel frame) | 4: 40 %, 6: 30 %, 2: 15 %, 8: 15 %                                            |

- The width in pixels scales as the eye size: `round(size × √(min(width, height) / 32))`. On the center axis, the width has the parity of the frame width, so that the mouth is centered.
- The Classic preset locks Mouth to none. The Default preset leaves the mouth settings unlocked.

### Placement

The mouth is placed after the eyes, with a new random stream (`STREAM.mouth`, from the sprite seed).

1. **Area.** The body part of the eyes. Without eyes, the largest body part. The holes, their outlines and the eyes (with their outlines) are not part of the area.
2. **Height.** Below the lowest eye on that part, with 1 pixel of body between them. The best height is a quarter of the way from the eyes to the bottom of the body. Without eyes, the best height is 55 % of the body height.
3. **Center.** The mouth is centered on the axis.
4. **Fallbacks,** in this order: no margin, then a smaller mouth (down to 2 pixels), then a position near the axis, then no mouth.

For the classic eye style, the eyes from holes are the eyes of the face: the mouth goes below them.

### Drawing

The mouth is a new layer kind, `mouth`, drawn after the eyes. Its parent is the body part of its area, so it moves with that part. It uses the accent palette (as the markings) and dark pixels:

| Style | Shape (w pixels wide)                                                                 | Height |
| ----- | ------------------------------------------------------------------------------------- | ------ |
| Line  | A dark line                                                                           | 1      |
| Smile | A dark curve: the ends one row higher than the middle                                 | 2      |
| Frown | The smile upside down                                                                 | 2      |
| Open  | A dark opening, with a tongue (accent color) on its lower row                         | 2 or 3 |
| Fangs | A dark opening, with two light teeth that hang from its top row                       | 2 or 3 |
| Grin  | Light teeth with a dark line between the upper and the lower teeth, in a dark outline | 2 or 3 |

- Dark pixels are a dark version of the accent color (as a pupil is a dark version of the eye color).
- Teeth use the lightest accent color. A tongue uses a middle accent color.
- At 2 pixels, every style is a short dark line, and a smile needs 3 pixels or more. A test makes sure that each style fits its box and keeps its look at 4 and 6 pixels.

### Data model

- `SpriteLayer.kind` gets `mouth`. A mouth layer has a parent (a body part), as an eye has.
- `SpriteSettings` gets `mouth?: { style, size }`. Without it, or with the style none, there is no mouth, so callers that do not set it get the same output as before.

### Compatibility

- The Classic preset (Mouth: none) stays pixel-identical.
- An old share link gives the same body, colors and eyes. Most monsters also get a mouth.

### Settings panel

The "Eyes" group becomes "Face": Eyes, Eye size, Eye style, Arrangement, Blink, Mouth and Mouth size, each with a Lock box. With the mouth none, Mouth size is disabled.

### Tests and measurements

- A mouth is inside its body part, below the eyes, and does not touch the eyes or the holes. A centered mouth is centered on the axis.
- The fallbacks give a smaller or an off-center mouth only when a centered mouth does not fit.
- The same settings give the same mouth. A locked mouth setting does not change the shape, the colors or the eyes.
- The Classic preset is pixel-identical (fingerprints).
- The contact sheet reports: monsters with a mouth, mouths that are smaller than requested, and mouths that are not centered.

## Steps

1. Placement and the line, smile and frown styles. Tests and contact-sheet metrics.
2. The open, fangs and grin styles.
3. The Face group in the panel, the presets, and the documents.

## Decisions

1. The styles are none, line, smile, frown, open, fangs and grin.
2. The "Eyes" group is now "Face".
3. When the center has no room, the mouth goes next to the axis.
4. Mouths that open and close in the animation are for later, as a separate setting.
5. Holes below the eyes stay markings; they do not become mouths.

## Results

The contact sheet with the Default preset (200 monsters, 32 × 32): 84 % of the monsters have a mouth style other than none, and 95.8 % of those get a mouth. 7.5 % of the mouths are next to the center axis. A monster gets no mouth only when its eyes are on the lowest rows of their body part. The Classic preset is pixel-identical to the output before the mouths.
