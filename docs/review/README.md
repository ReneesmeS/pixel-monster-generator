# Project review

> **Status: closed.** All the findings of this review are fixed (steps 1 to 4 of the [roadmap](../ROADMAP.md)). The review stays as a record of the project at commit `aea624b`. The [changelog](../../CHANGELOG.md), the roadmap and the test names use its IDs (for example, G1 or U3).

A review of where Pixel Monster Maker stands as of commit `aea624b` (December 2026): what works, what doesn't, and what to change. The findings were reproduced, not just read from the code. See [How this was verified](#how-this-was-verified).

| Document                           | Contents                                                                          |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| [findings.md](findings.md)         | Every issue found, with its severity, location, evidence and a suggested fix      |
| [architecture.md](architecture.md) | An assessment of the current structure and setup, and a proposed target structure |
| [../ROADMAP.md](../ROADMAP.md)     | The plan that follows from this review, with its progress                         |

## Where things stand

**What's healthy.**

- The project builds cleanly under strict TypeScript.
- It deploys to GitHub Pages on every push to `main`, and the live bundle matches `HEAD`.
- The footprint is tiny: 31 KB of JS (10 KB gzipped) and two dev dependencies.
- The generation core is already separate from the UI, as pure, seeded functions.

**What isn't.** A lot of what the UI promises doesn't actually happen:

- In the default state, four palette controls (including the Random Color button) have no visible effect.
- Every default monster is shaded upside down.
- Export PNG saves a mid-animation frame, with parts out of place and outlines cut off at the edges.
- Sprite sheets are laid out right-to-left.

Most of these trace back to a few slips in the port from the Godot original, plus side effects of the most recent change (separating sprite resolution from display size). Nearly all of them are small, local fixes.

## Top issues

| ID                                                                                                               | Severity | Issue                                                                         | Measured impact                                                                                   |
| ---------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [G1](findings.md#g1--high--the-default-palette-is-ordered-lightdark-so-every-default-monster-is-lit-from-below)  | High     | The default palette is ordered light→dark, but the shading expects dark→light | 0% of 400 default sprites are lit from above                                                      |
| [G2](findings.md#g2--high--procedural-palettes-lost-the-luminance-ramp-so-most-modes-shade-wrong-and-look-muddy) | High     | Procedural palettes lost the upstream luminance ramp                          | Warm and Monochrome are inverted, Cool and Pastel are random; about 1 in 4 entries are near-black |
| [G3](findings.md#g3--high--the-eye-palette-is-always-identical-to-the-body-palette)                              | High     | The eye palette is always identical to the body palette                       | 400 / 400 sprites                                                                                 |
| [E1](findings.md#e1--high--export-png-saves-a-displaced-animation-frame-at-wh)                                   | High     | Export PNG saves animation frame 0 instead of the rest pose, with no margin   | 94.5% have displaced parts; 82% have clipped outlines                                             |
| [U1](findings.md#u1--high--random-color-mode-jitter-and-palette-seed-do-nothing-in-the-default-state)            | High     | Random Color, Mode, Jitter and Palette Seed do nothing by default             | Confirmed in the production build                                                                 |
| [E2](findings.md#e2--medium--sprite-sheets-are-laid-out-right-to-left)                                           | Medium   | Sprite-sheet frames are written right-to-left                                 | Engines play the sheet backwards                                                                  |
| [G7](findings.md#g7--medium--clamping-each-layer-separately-at-the-edges-breaks-the-animation)                   | Medium   | Each layer is clamped separately at the canvas edges                          | Eyes drift out of their sockets in 89% of sprites that have eyes                                  |
| [U2](findings.md#u2--medium--seed-history-loses-monsters)                                                        | Medium   | Seed history adds duplicates, and Next discards the forward history           | A monster you step back from can't be recovered                                                   |
| [U3](findings.md#u3--medium--the-colors-field-isnt-clamped-so-large-values-freeze-or-crash-the-tab)              | Medium   | The Colors field isn't clamped                                                | Typing `1e9` or `1e999` freezes the tab, then crashes it (out of memory)                          |
| [U5](findings.md#u5--medium--field-labels-are-attached-to-the-wrong-controls)                                    | Medium   | Field labels are attached to the wrong controls                               | Clicking "Hue Shift" toggles its Lock; 8 inputs have no label                                     |

There are 23 more items (medium, low and nits) in [findings.md](findings.md), including:

- the dev-dependency security advisories and the end-of-life Node version in CI (S1, S2),
- the missing upstream MIT notice (S3),
- the Start Frame field that rewrites itself while you type (U4),
- and a startup crash when site storage is blocked (U7).

## How this was verified

- **Type-check and production build:** both pass.
- **Headless harness for the core:** The real `src/core` modules, bundled unmodified with esbuild, were run across 300–400 seeds per measurement. The harness included a pixel-exact mirror of `drawSpriteFixedGrid`. The PNG the app actually exported matched the harness output pixel-for-pixel, which validates the measurements above.
- **Headless Chrome on the production build:** The production build was driven through the DevTools protocol to reproduce the UI findings: controls that do nothing, label wiring, the Start Frame field, history, exports, blocked storage, and the mobile layout.
- **Upstream comparison:** The generator was compared line by line with Deep-Fold's [SpriteGenerator](https://github.com/Deep-Fold/SpriteGenerator) (Godot, MIT), to tell deliberate changes apart from porting slips.
- **Dependencies and CI:** `npm audit` and `npm outdated` were run, and the current GitHub Actions and Node LTS releases were checked.

No source files were changed as part of this review.
