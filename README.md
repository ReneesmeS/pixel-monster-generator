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

## Local testing (recommended workflow)

1) Fast feedback

```bash
npm run dev
```

2) Strict checks before push

```bash
npm run check
```

3) Production smoke test

```bash
npm run build
npm run preview
```

Manual smoke checklist:
- Generate with multiple seeds and confirm output changes.
- Verify `Previous`/`Next` navigation.
- Validate custom palette save/apply/delete.
- Validate PNG export and sprite-sheet export naming.
- Validate dark/light mode persistence.

## Build

```bash
npm run build
npm run preview
```

## GitHub Pages

- Workflow: [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)
- On push to `main`, the app builds and deploys to Pages.
- `VITE_BASE_PATH` is set automatically to `/<repo-name>/` in CI.

## Project structure

- [src/core](src/core): core generation algorithm modules
- [src/render.ts](src/render.ts): canvas renderer and export helpers
- [src/main.ts](src/main.ts): UI wiring and app state
- [docs/ALGORITHM.md](docs/ALGORITHM.md): algorithm and determinism notes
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

