/**
 * The random streams that come from one seed (with `deriveSeed`). Each part of the generator has
 * its own stream, so that a change in one part does not change the others.
 */
export const STREAM = {
  /** The eye palette, from the palette seed. */
  eyePalette: 1,
  /** The independent body that low symmetry mixes in, from the sprite seed. */
  asymmetry: 2,
  /** The placement of the eyes, from the sprite seed. */
  eyes: 3,
  /** The placement of the mouth, from the sprite seed. */
  mouth: 4,
  /** The palette seed, from the monster seed, when the palette seed is not fixed. */
  palette: 100,
  /** The first stream for the Auto settings. Each setting adds its own index. */
  settings: 200,
  /** The first stream for the quality filter. Each new attempt adds its number. */
  retry: 1000,
  /** The first stream for the gallery: monster i of the gallery adds i. */
  gallery: 2000,
} as const
