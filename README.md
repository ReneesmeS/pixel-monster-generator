# Pixel Monster Maker

Standalone browser-native monster sprite generator for static hosting.

**Live demo:** <https://reneesmes.github.io/pixel-monster-generator/>

## Preview

<p align="center">
	<img src="docs/media/preview.png" alt="App UI" width="100%" />
</p>

<p align="center">
	<img src="docs/media/coreg-16f-sheet.gif" alt="Coreg animation" width="32%" />
	<img src="docs/media/dolp-16f-sheet.gif" alt="Dolp animation" width="32%" />
	<img src="docs/media/kittep-16f-sheet.gif" alt="Kittep animation" width="32%" />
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

Use `npm run sheet` before and after a change to compare the output. The options are `--count`, `--size`, `--first`, `--palette` (`default`, `procedural` or a mode), `--pose` (`export` or `rest`), `--scale` and `--out`. For example: `npm run sheet -- --palette warm --pose rest`.

### Tests

- `tests/known-issues.test.ts` describes the open problems from the [project review](docs/review/findings.md). These tests are expected to fail. When a fix makes one of them pass, Vitest reports it, and the test must become a normal test. To see why they fail, run `KNOWN_ISSUES=1 npm test`.
- `tests/fingerprints.test.ts` keeps pixel hashes of the output. After an intended visual change, update them with `npm test -- -u` and examine the snapshot diff.

### Manual smoke checklist

- Generate with multiple seeds and confirm that the output changes.
- Verify `Previous`/`Next` navigation.
- Validate custom palette save/apply/delete.
- Validate PNG export and sprite-sheet export naming.
- Validate dark/light mode persistence.

## GitHub Pages

- Workflow: [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)
- On push to `main`, the app builds and deploys to Pages.
- `VITE_BASE_PATH` is set automatically to `/<repo-name>/` in CI.

## Project structure

- [src/core](src/core): sprite generation (shape, palettes, fill, layers)
- [src/render](src/render): rasterizer and file download
- [src/main.ts](src/main.ts): UI wiring and app state
- [tests](tests): unit tests and pixel fingerprints
- [tools](tools): contact sheet, metrics and shared presets for the tests
- [docs/ALGORITHM.md](docs/ALGORITHM.md): pipeline, data model and rules that the code depends on
- [docs/ROADMAP.md](docs/ROADMAP.md): planned work and progress
- [docs/review](docs/review/README.md): project review with known problems and possible solutions
- [docs/media](docs/media): README media assets
- [CHANGELOG.md](CHANGELOG.md): notable changes

## Credits

The generation core started as a TypeScript port of [SpriteGenerator](https://github.com/Deep-Fold/SpriteGenerator) by Deep-Fold (MIT). Its license notice is reproduced in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This project builds on it with:

- a browser-native implementation (TypeScript + Canvas 2D) that runs as a static site
- a symmetry control
- palette modes (warm, cool, pastel, monochrome), plus hue, saturation, brightness, contrast and jitter adjustments, each with its own lock
- custom, built-in and saved palettes, and recoloring through a separate palette seed
- animation settings (frames, movement, FPS, direction, start frame) and sprite-sheet export
- a light/dark theme

## License

MIT. See [LICENSE](LICENSE).
