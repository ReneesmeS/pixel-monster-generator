# Architecture & setup

This page assesses how the project is structured today and proposes a target structure. The goal isn't a rewrite. It's a shape that makes the fixes in [findings.md](findings.md) stick, and keeps them from regressing.

## Current shape

```
index.html             empty #app shell
src/main.ts      976   markup via innerHTML, 47 DOM lookups, app state, seed history, saved palettes
                       + localStorage, theme, preview loop, PNG/sheet export (all at module top level)
src/render.ts    147   two canvas renderers (one unused) + download helper
src/core/      ~1030   generation: rng, noise, map, cellular automata, palettes, flood fill, layers
```

### What's good

- **The split between `core/` and the UI is right.** Generation is plain functions over plain data, seeded and DOM-free (apart from one `Math.random` fallback). Most of the codebase can be unit-tested without a browser.
- **The TypeScript config is strict** (`strict`, `noUnused*`, `erasableSyntaxOnly`, `verbatimModuleSyntax`), and type-checking passes.
- **No runtime dependencies and a tiny bundle:** 31 KB of JS, 10 KB gzipped.
- **Shapes are deterministic.** The same seed gives identical output (verified).
- **DOM handling is safe.** User-supplied strings only reach the page through `textContent` or `value`, and parsing of `localStorage` data is defensive.
- **Deployment is simple and works.** The relative `base` makes the build portable, and the live site serves the current `HEAD`.

### What holds it back

1. **The DOM is the source of truth.** `readState()` reconstructs state from the inputs on every action, and some readers also _write_ normalized values back. That's why the render loop overwrites the Start Frame field (U4), why history can only store a seed (U2), and why nothing can be shared or restored.
2. **There's one monolithic regenerate.** Any change reruns the whole pipeline: map, automata, palette, fill and all 16 frames. A playback-only tweak costs as much as a new monster (U10).
3. **Contracts between stages are implicit.** Shading assumes palettes run dark→light, the eye logic assumes a separate eye palette, and the renderer assumes a margin around the sprite. None of these is written down or tested, and the recent resolution/display refactor broke all three (G1–G3, G6).
4. **Rendering mixes concerns.** Layer motion, edge clamping, eye shading and rasterization all live in one function. The export path reuses an animation frame as the still image (E1).
5. **There's no safety net.** No tests, no linting, and no CI checks beyond "it builds".

## Proposed structure

Stay framework-free; the app is small enough for that. The changes that matter are a single state object, pure derivations from it, and thin DOM bindings.

```
src/
  core/                        # pure + deterministic: no DOM, no Math.random
    random.ts                  # seed hashing (splitmix32) + mulberry32/sfc32; floats in [0, 1)
    noise.ts                   # Math.imul hash; value noise (or OpenSimplex)
    shape.ts                   # random fill + walks + symmetry → BoolGrid (Uint8Array, w*h)
    automata.ts
    palette/
      procedural.ts            # cosine palette WITH luminance ramp; modes = parameter presets
      custom.ts                # parse/validate (#rgb, #rrggbb, #rrggbbaa), sort by luminance, resample to N
      adjust.ts                # hue / saturation / brightness / ramp
    fill.ts                    # flood fill + shading; outline cells kept apart from body cells
    layers.ts                  # filter groups, detect eyes, link each eye to its parent layer
    sprite.ts                  # generateSprite(params) → { layers, bounds }   (pure)
    motion.ts                  # offsetsAt(sprite, phase, amount); rest pose = all zeros
  render/
    rasterize.ts               # sprite + offsets → ImageData (Uint32Array writes), with margin
    export.ts                  # still PNG (rest pose, ×N), sheet (L→R, rows) + JSON meta, GIF/APNG
  app/
    params.ts                  # one schema per control: {min, max, step, default, integer}
                               #   → defaults, clamping, HTML attributes, validation messages
    state.ts                   # AppState + selectors (shape / palette / fill / motion / playback)
    url.ts                     # AppState ⇄ URL hash (shareable, reproducible)
    history.ts                 # back/forward stack of AppState snapshots
    storage.ts                 # safe localStorage (try/catch, versioned keys, memory fallback)
    palettes.ts                # saved-palette CRUD
    preview.ts                 # rAF only while playing; redraw on frame/size change; ResizeObserver; DPR-aware
    controls.ts                # inputs ⇄ state; validate on change/blur; label/aria wiring
  main.ts                      # composition only
index.html                     # static markup with proper <label for>, instead of an innerHTML template
tests/                         # Vitest for core; one Playwright smoke test (optional)
```

### Data flow

```
                ┌─ shape params ──► shape grid ──┐
AppState ───────┼─ palette params ► palettes ────┼─► sprite (layers) ─► frames ─► preview
                └─ fill params ──────────────────┘    (motion params)    │      (playback params)
                                                                         └────► export
```

Each arrow is a memoized pure function keyed only on its own inputs:

- Changing FPS, Direction or Start Frame touches only playback.
- Changing Move Amount rebuilds only the frames.
- Random Color reruns palette and fill, but not shape.
- Every combination stays reproducible from `AppState` alone.

### Seeds

- One visible master seed, with sub-seeds derived from it deterministically: `shape = hash(seed, 'shape')`, `palette = hash(seed, 'palette')`, `eyes = hash(seed, 'eyes')`.
- **Random Color** sets an explicit palette-seed override, which is stored in state and in the URL. **Random Shape** changes the master seed and keeps the override.
- The URL hash holds the whole state, so a link reproduces a monster exactly. Export filenames can include a short form of it.

### Rendering & animation

- **Rasterizing:** Draw at native resolution into an `ImageData` with a margin equal to the outline (1 px) plus the maximum bob.
- **Motion:** `offset(layer, f) = round(amp_px × amount × sin(2π·f/N + phase(layer)))`, with no per-layer clamping. Eyes and holes use their parent layer's phase. The rest pose is offset 0 for every layer.
- **Preview:** Draw the cached frame with `drawImage` at an integer _device-pixel_ scale. Redraw only when the frame index or the container size changes.
- **Export:**
  - Still PNG: the rest pose, optionally upscaled.
  - Sprite sheet: frames left→right, wrapping onto new rows when the sheet gets very wide, plus a small JSON metadata file.
  - Optional animated GIF/APNG.

### Testing

The core is deterministic, so cheap Node-side tests cover most of the risk:

| Test                                                                      | Guards against            |
| ------------------------------------------------------------------------- | ------------------------- |
| Palette luminance is non-decreasing for every mode and every custom input | G1, G2, G4                |
| Eye palette ≠ body palette for the same seed                              | G3                        |
| Map is mirror-symmetric at symmetry = 100                                 | shape regressions         |
| Every layer cell (outline included) lies inside the rasterized bounds     | G6                        |
| Eye offset equals its parent's offset in every frame                      | G7                        |
| Rest pose has all offsets = 0, and PNG export uses it                     | E1                        |
| Sheet tile _k_ equals frame `start + k·dir`                               | E2                        |
| Params schema clamps every field; huge values return quickly              | U3                        |
| History round-trips full state back and forward                           | U2                        |
| Snapshot: hash of rasterized frames for seeds 1…5                         | unintended visual changes |

Add one Playwright smoke test on top: load the page, press Next and Previous, then Export, and check that the download has the expected dimensions.

### Tooling & CI

- **`package.json`:**
  - `"private": true`, `"engines": { "node": ">=22.12" }`
  - Scripts: `dev`, `build` (`vite build` only), `typecheck`, `lint`, `test`, and `check` (typecheck + lint + test + build).
- **Node version:** `.nvmrc` pinned to the current LTS (24 or 26).
- **Linting and formatting:** ESLint with typescript-eslint (or Biome), plus Prettier with `semi: false` and `singleQuote: true` to match the existing style.
- **Workflows:**
  - `ci.yml` runs on pull requests and pushes: `npm ci && npm run check`.
  - `deploy-pages.yml` runs on `main` after CI passes, with a current Node LTS, current action majors, `cancel-in-progress: false`, and Pages permissions scoped to the deploy job.
- **Dependabot** for `npm` and `github-actions` (monthly), so the toolchain doesn't drift like it has this year.

### On frameworks

Plain TypeScript with a tiny store (`get`/`set`/`subscribe`) is enough for this UI. If it grows a palette editor, a batch grid or a gallery, Preact with signals or Lit would be the lightest step up. That isn't needed now.
