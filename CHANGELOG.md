# Changelog

This file records the notable changes to the project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Earlier changes are in the Git history.

## [Unreleased]

### Added

- Unit tests with Vitest (`npm test`). The tests check the generator, the rasterizer and the pixel output.
- Tests for the open problems of the project review. These tests are expected to fail until the problems are fixed. Run `KNOWN_ISSUES=1 npm test` to see the details.
- Pixel fingerprints (snapshots) of the output for a fixed set of settings. A change in the output makes these tests fail.
- A rasterizer that runs without a browser (`src/rasterize.ts`). It makes the same pixels as the canvas renderer of the app. A test compares it with 16 frames that the browser app exported.
- A contact-sheet tool (`npm run sheet`). It makes one image with 100 monsters and prints quality metrics.
- Biome for formatting and linting (`npm run lint`, `npm run format`).
- A second TypeScript configuration (`tsconfig.node.json`) for the tests, the tools and the Vite configuration.

- The `THIRD_PARTY_NOTICES.md` file. It contains the MIT license notice of SpriteGenerator by Deep-Fold. The generation core started as a TypeScript port of that project.
- A Credits section in the README. It names the original project and lists the features that this project adds.
- A link to the live demo in the README.
- A favicon. It shows a monster that the app generated.
- A CI workflow for pull requests. The workflow does a type check and a build.
- The `.nvmrc` file. It sets the Node.js version for CI (Node.js 24).
- The `engines` and `license` fields in `package.json`. The project needs Node.js 22.12 or later.
- This changelog and a roadmap (`docs/ROADMAP.md`).
- A project review (`docs/review/`). It records the known problems and possible solutions.

### Changed

- `npm run check` runs the type check, the lint, the tests and the build. CI and the deploy workflow run this command, so a failed check stops a deployment.
- `npm run build` does only the build. The type check is part of `npm run check`.
- The code has the Biome format. Relative imports have the `.ts` extension, so Node.js can run the tools directly.
- The preview canvas uses only `image-rendering: pixelated`. The duplicate `crisp-edges` declaration is removed.

- The deploy workflow uses Node.js 24 and the current major versions of the GitHub actions.
- The deploy workflow does not cancel a deployment that is in progress.
- Only the deploy job has write access to GitHub Pages.
- `package.json` is private, so npm cannot publish the package by accident.

### Removed

- The attribution text at the end of `LICENSE`. The file now contains only the MIT license text, so GitHub can identify the license. The credits are now in the README and in `THIRD_PARTY_NOTICES.md`.
- The `actions/configure-pages` step. The build does not use its output.
- The unused Vite logo (`public/vite.svg`) and `public/.nojekyll`. The Pages artifact does not include dotfiles, and an Actions deployment does not use Jekyll.

### Security

- Vite 7.3.8 (was 7.3.1) and updated Vite dependencies. This update removes 6 known vulnerabilities in the development tools. These vulnerabilities did not affect the deployed site.
