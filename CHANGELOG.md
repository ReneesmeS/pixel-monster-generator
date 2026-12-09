# Changelog

This file records the notable changes to the project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Earlier changes are in the Git history.

## [Unreleased]

### Added

- Eyes. The generator places eyes on the body. Settings: the number of eyes (0 to 8), the eye size, the style (round, dot, slit, glow, sleepy, angry, or classic: holes in the body as eyes), the arrangement (symmetric, row, scattered) and blinking. Each setting has a Lock box. When the eyes do not fit, the monster gets smaller or fewer eyes.
- Mouths. The generator places a mouth below the eyes. Settings: Mouth (none, line, smile, frown, open, fangs, grin) and Mouth size, each with a Lock box. When the mouth does not fit, it is smaller or next to the center axis.
- Blinking eyes. The eyes close for about 1/8 of the animation loop. The GIF and the sprite sheet show the blink; Export PNG shows open eyes.
- Settings that change with each monster. An unlocked body or color setting gets its own value for each monster, from the seed. A Lock box keeps the value for new monsters, and a change of a value locks the setting. Each setting has its own random stream, so a lock does not change the other settings. Lock all and Unlock all change all locks. By default, Symmetry (at 100) and Blink (on) are locked. Share links keep only the locks that are different from the default.
- Body settings: body shape (free, round, tall, wide, top-heavy, bottom-heavy, diamond), density, limbs, limb length, straight limbs, smoothing and floating parts.
- Presets: Default (Symmetry locked at 100 and Blink on, all other settings unlocked) and Classic (all settings locked to the values of the original algorithm).
- A gallery view next to the single-monster view. It shows 16 monsters for the current settings. Click a monster to open it. The G key changes the view. New gallery shows other monsters.
- More like this. It locks all settings at the values of the current monster and shows variations in the gallery.
- A quality filter. When a shape is too empty, too full or too small, the generator tries again with a shape seed from the same seed (up to 12 attempts). The colors do not change.
- Palette modes with OKLCH color ramps: Random, Warm, Cool, Pastel and Monochrome. Each ramp goes from dark to light, with a hue shift. The accents (holes that are not eyes) and the eyes get their own ramps, with hues from a color harmony, so that the eyes stand out.
- The Classic palette mode. It is the palette of the original algorithm (the Random mode before). The Classic preset uses it.
- Share links. The URL keeps all settings, so a reload or a shared link shows the same monster.
- A history of monsters. Previous and Next go back and forward, and Next makes a new monster at the end. The arrow keys do the same. The C key gives new colors.
- Export GIF. It saves the animation as a GIF that plays in a loop, with the export scale, the playback order and the playback speed. The app makes the GIF itself, without a library.
- An export scale (1×, 2×, 4×, 8×) for the PNG, the GIF and the sprite sheet.
- A preview of the palettes (swatches): body, accents and eyes. Palettes with the same colors share one row.
- Messages for invalid colors in a custom palette.
- A credits line and a Licenses dialog with the license texts.
- A checkerboard behind the sprite, so that transparent pixels are visible.

- Unit tests with Vitest (`npm test`). The tests check the generator, the rasterizer and the pixel output.
- Tests for the problems of the project review. The test names contain the review IDs (for example, G1 or U3).
- Pixel fingerprints (snapshots) of the output for a fixed set of settings. A change in the output makes these tests fail.
- A rasterizer that runs without a browser (`src/render/rasterize.ts`). The app, the tests and the tools draw with it, so they make the same pixels.
- A contact-sheet tool (`npm run sheet`). It makes one image with 100 monsters and prints quality metrics: the quality filter, the variety of the silhouettes, and the lightness and the chroma of the drawn pixels.
- Biome for formatting and linting (`npm run lint`, `npm run format`).
- A second TypeScript configuration (`tsconfig.node.json`) for the tests, the tools and the Vite configuration.

- The `THIRD_PARTY_NOTICES.md` file. It contains the MIT license notice of SpriteGenerator by Deep-Fold. The generation core started as a TypeScript port of that project.
- A Credits section in the README. It names the original project and lists the features that this project adds.
- A link to the live demo in the README.
- A favicon. It shows a monster that the app generated.
- A CI workflow for pull requests. It runs `npm run check`.
- The `.nvmrc` file. It sets the Node.js version for CI (Node.js 24).
- The `engines` and `license` fields in `package.json`. The project needs Node.js 22.12 or later.
- This changelog and a roadmap (`docs/ROADMAP.md`).
- A project review (`docs/review/`). It records the problems that the review found. All of them are fixed now.

### Changed

- The app code is in small modules in `src/app`: settings schema, state, URL, history, storage, palettes and controls. One schema defines each setting: its label, range and default value.
- The default palette is procedural. The palette menu lists Procedural, the built-in palettes, the saved palettes and Custom.
- New colors replaces Random Color. It sets a new palette seed. When the palette has fixed colors, the button is disabled and tells why.
- The palette seed comes from the monster seed until you set it. Thus the seed alone gives the same colors again.
- A change of a setting updates only what it must: a playback setting does not generate the monster again.
- The preview scales by whole device pixels and draws only when the frame changes.
- The theme follows the system setting until you select a theme. The page applies the saved theme before the first paint.
- Colors goes from 2 to 16. With a built-in or saved palette, an unlocked Colors is the number of palette colors.
- The tips of the settings show only when you point to a setting or select its control. A dotted line under a label shows that the setting has a tip.
- A status message goes away after 6 seconds.
- When the system asks for less motion, the preview starts still (Animate is off), and the tips do not fade in.
- The animations in the README show monsters of the current generator.
- With placed eyes, the holes in the body are markings in the accent colors. The Classic preset keeps the eyes from holes, and its output does not change.
- A monster from an older share link has the same body and colors, and new eyes and a mouth.
- The Eyes group is now the Face group. It has the eye settings and the mouth settings.

- The generator code is split into small modules: `grid`, `shape`, `palette`, `fill`, `layers` and `sprite` in `src/core`, and `rasterize`, `sheet` and `canvas` in `src/render`. The cells keep a palette index and a role, not a color.
- The app draws each frame with the rasterizer and `putImageData`.
- Custom palettes accept `#rgb` colors.
- `npm run check` runs the type check, the lint, the tests and the build. CI and the deploy workflow run this command, so a failed check stops a deployment.
- `npm run build` does only the build. The type check is part of `npm run check`.
- The code has the Biome format. Relative imports have the `.ts` extension, so Node.js can run the tools directly.
- The preview canvas uses only `image-rendering: pixelated`. The duplicate `crisp-edges` declaration is removed.
- The deploy workflow uses Node.js 24 and the current major versions of the GitHub actions.
- The deploy workflow does not cancel a deployment that is in progress.
- Only the deploy job has write access to GitHub Pages.
- `package.json` is private, so npm cannot publish the package by accident.

- Generation is about 2 times faster. The fill step reads the noise from tables, and the layers step finds the parent of a hole with fewer checks. The output does not change.
- The quality filter makes only the shape for each attempt. The other steps run once, for the result.
- The gallery draws its monsters over many frames, so the page stays responsive at large sizes.

### Fixed

- Palettes always go from dark to light, so the light comes from above. Before, the default palette made every monster lit from below. (G1, G2)
- A custom palette keeps its order when Colors is not the number of palette colors. Before, the palette was shuffled or repeated. (G4)
- Procedural palettes are brighter: the Classic mode has the ramp of the original algorithm again. (G2)
- The eyes have their own palette when the palette is procedural. (G3)
- Only the pupil of an eye is dark. Every eye has a pupil. (G5)
- The sprite has a margin for the outline and the bob animation. No part is cut at the edge of the frame. (G6)
- Eyes and holes move together with their body. The bob animation no longer pushes parts against the frame edge. (G7)
- Move Amount is a part of the free room above and below the body (0 to 1). (G8)
- Symmetry below 100 keeps the structure of the body. The right half takes parts of a second body with its own random walks, in areas from a noise mask. Before, the right half became random noise. (G9)
- Width and height go from 16 to 128 pixels, and the sprite has the size that you set. (G10)
- The Outline setting changes only the outline. Before, it could change which parts of the monster stayed. (G11)
- Small or similar seeds give different monsters. The random generator and the noise use exact 32-bit math. (G12)
- Large sprites do not block the page for a long time. (P1)
- Warm, Cool, Pastel and Monochrome palettes are not dull or dark. They use OKLCH ramps now.
- Colors has a maximum of 32 in the generator, so a large value does not stop the browser. (U3)
- Export PNG saves the rest pose. "Animate" off shows the rest pose. (E1)
- Sprite sheets go from left to right in playback order. A very wide sheet wraps to more rows. (E2, E3)
- Downloads use a blob instead of a data URL. (E3)
- Random Color, Mode, Jitter and Palette Seed have a visible effect, or they are disabled with a reason. (U1)
- Previous and Next do not lose monsters, and the history keeps the full settings. (U2)
- All number settings are clamped, also when you type a value. (U3)
- The Start Frame field does not change while you type. (U4)
- Each label belongs to its control, and the canvas has an accessible name. (U5)
- The colors come back with the seed and in a shared link. (U6)
- The app works when the browser blocks site data. (U7)
- The theme is not saved before you select one, and it does not flash on load. (U8)
- Saved palettes keep the order of the built-in palettes. (U9)
- The animation loop does not read or write the controls in each frame. (U10)
- The page height fits mobile browsers, and the title is at the top on small screens. (U11)

### Removed

- Random All. Next makes a new monster with new values for all unlocked settings.
- The Lock boxes of Palette Seed, Hue Shift, Saturation, Brightness and Contrast. These settings do not change with each monster, so they do not need a lock.
- Random Shape, because it did the same as Next. Apply Palette and Clear Palette Input, because the palette menu applies a palette directly.
- The attribution text at the end of `LICENSE`. The file now contains only the MIT license text, so GitHub can identify the license. The credits are now in the README and in `THIRD_PARTY_NOTICES.md`.
- The `actions/configure-pages` step. The build does not use its output.
- The unused Vite logo (`public/vite.svg`) and `public/.nojekyll`. The Pages artifact does not include dotfiles, and an Actions deployment does not use Jekyll.

### Security

- Vite 7.3.8 (was 7.3.1) and updated Vite dependencies. This update removes 6 known vulnerabilities in the development tools. These vulnerabilities did not affect the deployed site.
