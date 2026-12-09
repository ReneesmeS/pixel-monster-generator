# Pixel Monster Maker

Standalone browser-native monster sprite generator for static hosting.

**Live demo:** <https://reneesmes.github.io/pixel-monster-generator/>

## Preview

<p align="center">
	<img src="docs/media/preview.png" alt="App UI" width="100%" />
</p>

<p align="center">
	<img src="docs/media/monster-2004272550.gif" alt="Animated monster, seed 2004272550" width="32%" />
	<img src="docs/media/monster-4032081002.gif" alt="Animated monster, seed 4032081002" width="32%" />
	<img src="docs/media/monster-1525571766.gif" alt="Animated monster, seed 1525571766" width="32%" />
</p>

## Stack

- TypeScript
- Vite
- HTML/CSS
- Canvas 2D

## Development

Use Node.js 22.12 or later. CI uses the version in [`.nvmrc`](.nvmrc).

```bash
npm install
npm run dev
```

Open the local URL shown by Vite (default `http://localhost:5173`).

### Commands

| Command           | What it does                                                                           |
| ----------------- | -------------------------------------------------------------------------------------- |
| `npm run dev`     | Start the development server.                                                          |
| `npm run check`   | Run all checks: type check, lint, tests and build. CI and the deploy run this command. |
| `npm test`        | Run the unit tests.                                                                    |
| `npm run lint`    | Check the formatting and the lint rules with Biome.                                    |
| `npm run format`  | Format the code and apply the safe lint fixes.                                         |
| `npm run sheet`   | Make a contact sheet with 100 monsters in `out/sheet.png`, and print quality metrics.  |
| `npm run build`   | Build the static site into `dist/`.                                                    |
| `npm run preview` | Serve the build from `dist/`.                                                          |

Use `npm run sheet` before and after a change to compare the output. The sheet shows each monster in its rest pose, as Export PNG saves it. The options are `--count`, `--size`, `--first`, `--preset` (`auto`, `default` or `classic`), `--palette` (`auto`, `berry` or a mode), `--scale` and `--out`. For example: `npm run sheet -- --palette warm`. The metrics include the quality filter, the variety of the silhouettes, and the lightness and the chroma of the drawn pixels.

### Tests

- The tests guard the fixes for the problems in the [project review](docs/review/findings.md). The test names refer to the review items (for example, G1).
- `tests/fingerprints.test.ts` keeps pixel hashes of the output. After an intended visual change, update them with `npm test -- -u` and examine the snapshot diff.

### Manual smoke checklist

- Next makes a new monster. Previous and Next (also the arrow keys) go back and forward without a loss.
- Unlocked body and color settings change with each monster. By default, Symmetry (at 100) and Blink (on) are locked. A change of a setting locks it, and Next keeps the value. Lock all keeps all values, and Unlock all lets all settings change. The Classic preset gives the look of the original algorithm.
- The tip of a setting (a label with a dotted line) shows when you point to the setting or select its control.
- Most monsters have eyes and a mouth. The Face settings change the number, size, style, arrangement and blinking of the eyes, and the style and size of the mouth. The Classic eye style disables the settings that do not apply to it.
- Gallery (also the G key) shows 16 monsters for the current settings. A click opens a monster. More like this locks the settings of the current monster and shows variations.
- New colors (also the C key) changes the colors of a procedural palette. With a fixed palette, it is disabled.
- A reload of the page, or the URL in a new tab, shows the same monster.
- A custom palette shows the invalid colors. Save and delete work.
- Export PNG saves the rest pose at the export scale. Export GIF saves the animation, and it plays in a loop. Export sprite sheet saves the frames from left to right.
- The theme follows the system until you select a theme.

## GitHub Pages

- Workflow: [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)
- On push to `main`, the app builds and deploys to Pages.
- `VITE_BASE_PATH` is set automatically to `/<repo-name>/` in CI.

## Project structure

- [src/core](src/core): sprite generation (settings, shape, palettes, fill, layers, quality filter)
- [src/render](src/render): rasterizer, sprite sheets and file download
- [src/app](src/app): settings schema, app state, share links, history, palettes and controls
- [src/main.ts](src/main.ts): UI wiring
- [tests](tests): unit tests and pixel fingerprints
- [tools](tools): contact sheet, metrics and shared presets for the tests
- [docs/ALGORITHM.md](docs/ALGORITHM.md): pipeline, data model and rules that the code depends on
- [docs/ROADMAP.md](docs/ROADMAP.md): planned work and progress
- [docs/design](docs/design): design notes for new features
- [docs/review](docs/review/README.md): project review (closed: all its items are fixed)
- [docs/media](docs/media): README media assets
- [CHANGELOG.md](CHANGELOG.md): notable changes

## Credits

The generation core started as a TypeScript port of [SpriteGenerator](https://github.com/Deep-Fold/SpriteGenerator) by Deep-Fold (MIT). Its license notice is reproduced in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This project builds on it with:

- a browser-native implementation (TypeScript + Canvas 2D) that runs as a static site
- settings that change with each monster: each monster gets its own body and color settings from its seed, until you lock a setting
- body settings: body shape, symmetry, density, limbs, limb length, straight limbs, smoothing and floating parts
- placed eyes (styles, arrangements, blinking) and mouths
- presets (Default and Classic), a quality filter, and a gallery with "More like this"
- OKLCH palette modes (random, warm, cool, pastel, monochrome) with separate color ramps for the body, the accents and the eyes, and hue, saturation, brightness, contrast and jitter adjustments
- custom, built-in and saved palettes, and recoloring through a separate palette seed
- animation settings (frames, movement, FPS, direction, start frame), GIF and sprite-sheet export, and export scale
- share links: the URL keeps all settings, so a link shows the same monster
- a history of monsters, keyboard shortcuts and a light/dark theme

## License

MIT. See [LICENSE](LICENSE).
