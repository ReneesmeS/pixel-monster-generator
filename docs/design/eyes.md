# Design note: eyes

Status: implemented in step 6. This note describes how the generator places, draws and animates eyes. The same placement method is for mouths, horns and other features later.

## Goals

1. Most monsters have eyes that are easy to see, with no settings.
2. Settings for the eyes: count, size, style, arrangement and blink. Each setting has a Lock box, as the body and color settings do.
3. The eyes move with their body, and they can blink. The GIF and the sprite sheet show the blink.
4. The Classic preset does not change: its output stays pixel-identical.
5. The placement method works for other features (a mouth below the eyes, horns on top).

## The eyes today

Eyes come from holes. An empty area that the body encloses is a hole, and some holes become eyes: `isEye = (fillCount + holeCount) % 5 >= 3` in `src/core/layers.ts`. The center of an eye is its pupil.

Measurements of 300 monsters with the Default preset:

| Frame   | Monsters with eyes | Eyes per monster | Mirrored pair of eyes | Eye size (median / 90th percentile) |
| ------- | ------------------ | ---------------- | --------------------- | ----------------------------------- |
| 32 × 32 | 33 %               | 0.65             | 20 %                  | 6 px / 20 px                        |
| 64 × 64 | 74 %               | 2.85             | 59 %                  | 8 px / 35 px                        |

Thus:

- At 32 pixels, two monsters of three have no eyes.
- At 64 pixels and more, many monsters have a random number of eyes.
- A large hole becomes an "eye" of 20 pixels or more, which looks like a gap in the body.
- No setting controls the eyes.

## Room for eyes

The same 300 monsters, with eyes of d × d pixels in the largest body part. "Margin" means a border of 1 body pixel around each eye.

| Frame   | Mirrored pair, with margin             | Same, in the upper 60 % of the body    | Mirrored pair, no margin               |
| ------- | -------------------------------------- | -------------------------------------- | -------------------------------------- |
| 32 × 32 | d=2 96 %, d=3 86 %, d=4 68 %, d=5 48 % | d=2 93 %, d=3 77 %, d=4 58 %, d=5 38 % | d=2 98 %, d=3 98 %, d=4 95 %, d=5 82 % |
| 64 × 64 | d=3 97 %, d=4 91 %, d=5 75 %, d=6 53 % | d=3 93 %, d=4 85 %, d=5 64 %, d=6 44 % | d=3 99 %, d=4 99 %, d=5 96 %, d=6 89 % |

Thus a pair of normal eyes fits on almost every body when an eye can touch the outline. The placement tries the best positions first, then uses fallbacks (see below). The quality filter does not change for the eyes.

## Proposal

### Settings

All eye settings are new genes with their own random streams (streams 12 to 16), so they do not change the shape or the colors.

| Setting     | Values                                                      | Auto (each monster)                                                               |
| ----------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Eyes        | 0 to 8                                                      | 2: 50 %, 1: 15 %, 3: 10 %, 4: 10 %, 5 to 8: 10 %, 0: 5 %                          |
| Eye size    | 1 to 6 (pixels in a 32-pixel frame; larger frames scale it) | 2: 25 %, 3: 40 %, 4: 25 %, 5: 10 %                                                |
| Eye style   | round, dot, slit, glow, sleepy, angry, classic (from holes) | round 35 %, dot 15 %, slit 10 %, glow 10 %, sleepy 10 %, angry 10 %, classic 10 % |
| Arrangement | symmetric, row, scattered                                   | symmetric 70 %, row 15 %, scattered 15 %                                          |
| Blink       | off, on                                                     | on 60 %                                                                           |

- The eye diameter in pixels is `max(1, round(size × √(min(width, height) / 32)))`. It grows with the square root of the frame size, because larger bodies are more detailed, not only larger. With linear growth, 39 % of the eyes of size 4 at 64 pixels did not fit; with the square root, 7 %.
- The classic style uses the holes, as today. The other eye settings do not apply to it, and the panel disables them.
- With the other styles, no hole becomes an eye. All holes are markings in the accent palette.

### Placement

Placement runs after the layers step, on the final shape. It uses a new random stream (`STREAM.eyes`, from the sprite seed).

1. **Area.** The eyes go on the largest body part. When it has no room, the area is all body parts: for example, two halves that are not connected. Holes and their outlines are never part of the area. Each eye moves with the body part under it.
2. **Test.** A summed-area table of the area tells, for each position, if an eye of d × d pixels (with or without a margin) fits. Each test takes constant time.
3. **Score.** A position gets a better score in the upper part of the body, with a margin, and near the center for an eye on the axis. The random stream selects one of the best positions, so similar bodies get different faces.
4. **Fallbacks,** in this order: the next area, then no margin, then a smaller eye, then fewer eyes, and at last eyes that are not mirrored. A monster gets no eyes only when not even 1 pixel fits.

The arrangements:

- **Symmetric.** Eyes in mirrored pairs. With an odd count, one eye is on the center axis. A second pair goes below the first. The body axis is between two pixels when the body width is even, so an eye on the axis has an even width there.
- **Row.** All eyes on one row, centered, with a gap of 1 pixel or more.
- **Scattered.** Each eye at a random position that fits, with a gap of 1 pixel or more. The upper part of the body has a better score. This arrangement is not mirrored.

The eyes move with the largest body part: that part is their parent layer, as for holes.

### Drawing

Eyes are a new layer kind, `eye`, drawn after the holes. Each eye is a d × d template: a circle when d is 4 or more, a square below. When the Outline setting is on, each eye has a dark outline, as the body and the classic eyes have. The parts of an eye:

| Part      | Color                                       | Size limit           |
| --------- | ------------------------------------------- | -------------------- |
| Sclera    | Light colors of the eye palette             | all sizes            |
| Iris      | Middle colors of the eye palette            | d of 4 or more       |
| Pupil     | Dark (as today: the eye color × 0.15)       | all sizes            |
| Highlight | The lightest color of the eye palette, 1 px | d of 4 or more       |
| Lid       | The body color under the eye                | sleepy, angry, blink |

The styles:

- **Round:** sclera, iris and a round pupil.
- **Dot:** a dark pupil with a highlight, no sclera and no outline (a bead eye).
- **Slit:** sclera and a vertical pupil of 1 pixel (d of 3 or more).
- **Glow:** iris colors and a light center, no pupil.
- **Sleepy:** round, with a lid on the upper third.
- **Angry:** round, with a slanted lid. The right eye has the mirrored lid.

At 1 pixel, every style is one pixel: a pupil, or a light pixel for the glow style. At 2 and 3 pixels, the styles have fewer parts. A test makes sure that each style keeps its look at 4 pixels, and that every style fits its box at every size.

### Blink

- The eyes close once in each animation loop, for about 1/8 of the loop (2 of 16 frames, and at least 1 frame). All eyes blink together.
- The blink starts at a random phase from the eye stream.
- A closed eye is the lid color, with a dark line on its middle row.
- The rest pose (Export PNG) shows open eyes. The GIF and the sprite sheet show the blink.

### Data model

- `SpriteLayer.kind` gets a third value, `eye`. An eye layer has `cells` (open), `closedCells` (blink) and `blink: { start, length }` (a phase range in radians).
- `CellRole` gets `lid`: the cell uses the body palette.
- `SpriteSettings` gets `eyes?: EyeSettings`. Without it, the generator uses the classic eyes, so callers that do not set it get the same output as before.
- `rasterizeSprite` draws `closedCells` when the phase is in the blink range. With the number of frames of the loop (`frames`), the blink takes whole frames, so a short loop also shows it. `frameOffsets` moves an eye with its parent, as it does for a hole.

### Compatibility

- The Classic preset sets the classic style: the output stays pixel-identical, and the fingerprints do not change.
- An old share link gives the same body and the same colors. Only the eyes change: placed eyes replace the eyes from holes, and those holes become markings.

### Settings panel

A new group "Eyes" after "Body": Eyes, Eye size, Eye style, Arrangement and Blink, each with a Lock box. The Default preset locks Blink on and leaves the other eye settings unlocked. The Classic preset locks the classic style. Later presets (for example: slime, bug, bat) lock sets of eye settings.

### Tests and measurements

- Each eye is inside the largest body part. A pair is mirrored. The generator gives fewer or smaller eyes only when the requested eyes do not fit.
- The same settings give the same eyes. A locked eye setting does not change the shape or the colors.
- The blink frames show closed eyes, and the rest pose shows open eyes.
- The Classic preset is pixel-identical (fingerprints).
- The contact sheet reports: monsters with eyes, eyes per monster (requested and placed), smaller eyes than requested, and eyes that touch the outline.

## Steps

1. Placement, round eyes, the symmetric arrangement, the `eye` layer, and holes as markings. Tests and contact-sheet metrics.
2. The other styles, and the row and scattered arrangements.
3. Blink.
4. The Eyes group in the panel, the presets, and the documents.

## Decisions

1. The eyes from holes stay as the "classic" style.
2. On Auto, 5 % of the monsters have no eyes.
3. An eye can touch the outline when it does not fit with a margin.
4. The maximum is 8 eyes.
5. On Auto, 60 % of the monsters blink.
6. Pupils that look in a random direction are for later, as a separate setting.

## Results

The contact sheet with the Default preset (200 monsters, 32 × 32): 90 % of the monsters have eyes (33 % before), with 2.27 eyes for each monster. No monster with placed eyes got fewer eyes than requested. The Classic preset is pixel-identical to the output before the eyes.
