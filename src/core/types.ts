import type { EyeSettings } from './eyes.ts'
import type { MouthSettings } from './mouths.ts'
import type { ShapeSettings } from './shape.ts'

/** `classic` is the palette of the original algorithm. The other modes make OKLCH color ramps. */
export type PaletteMode = 'random' | 'classic' | 'warm' | 'cool' | 'pastel' | 'monochrome'

/** A color with channels from 0 to 1. */
export interface Color {
  r: number
  g: number
  b: number
  a: number
}

export interface PaletteSettings {
  /** A missing or unknown mode gives `classic`. */
  mode?: PaletteMode | string
  /** Seed of a procedural palette. A custom palette does not use it. */
  seed?: number
  hueShift?: number
  saturation?: number
  brightness?: number
  contrast?: number
  jitter?: number
  /** A custom palette. When it has one or more valid colors, it replaces the procedural palette. */
  customColors?: Array<Color | string>
}

/** A grid of cells, stored row by row: `data[y * width + x]` is 1 for a filled cell and 0 for an empty cell. */
export interface Grid {
  width: number
  height: number
  data: Uint8Array
}

/**
 * How a cell gets its color: from the palette of its layer (`fill`), as the outline color (`outline`),
 * as a dark version of the eye palette (`pupil`, the center of an eye), or from the body palette
 * (`lid`, a part of an eye that a lid covers).
 */
export type CellRole = 'fill' | 'outline' | 'pupil' | 'lid'

export interface SpriteCell {
  x: number
  y: number
  role: CellRole
  /** Palette index of a fill cell. 0 is the darkest color. */
  shade: number
}

export interface SpriteLayer {
  /**
   * A body layer uses the body palette. A hole layer uses the eye palette (an eye from a hole) or
   * the accent palette (another hole). An eye layer is a placed eye; it uses the eye palette. A
   * mouth layer uses the accent palette.
   */
  kind: 'body' | 'hole' | 'eye' | 'mouth'
  /** True for an eye: an eye layer, or a hole that is drawn as an eye. */
  isEye: boolean
  /** For a hole, an eye or a mouth layer: the index of the body layer that it moves with. For a body layer: -1. */
  parent: number
  /** Phase offset of the bob animation ("start time" in the original algorithm). */
  startTime: number
  cells: SpriteCell[]
  /** For an eye that blinks: the cells of the closed eye. */
  closedCells?: SpriteCell[]
  /** For an eye that blinks: when the eye is closed, as parts of the animation loop (0 to 1). */
  blink?: { start: number; length: number }
}

export interface Sprite {
  /** Size of the frame, in pixels. All cells are inside the frame in every animation frame. */
  width: number
  height: number
  /** The largest offset of the bob animation, in pixels. The frame has this much room above and below the body. */
  maxBob: number
  /** The filled cells of the body, after smoothing, in frame coordinates. */
  shape: Grid
  /** Layers in drawing order. Holes come after the body layers. */
  layers: SpriteLayer[]
  /** Body palette, from dark to light. */
  palette: Color[]
  /** Accent palette for the holes that are not eyes, from dark to light. */
  accentPalette: Color[]
  /** Eye palette, from dark to light. */
  eyePalette: Color[]
}

export interface SpriteSettings {
  seed: number
  /** Size of the frame in pixels, from 16 to 128. */
  width: number
  height: number
  colorCount: number
  outline: boolean
  /** Settings of the body shape. A missing value uses the value of the original algorithm. */
  shape?: Partial<ShapeSettings>
  /** Body parts smaller than this part of the largest part are dropped (0 to 1). The original value is 0.25. */
  minPartSize?: number
  /**
   * Placed eyes. Without this setting, or with the classic style, some holes become eyes, as in
   * the original algorithm. With placed eyes, all holes are markings.
   */
  eyes?: Partial<EyeSettings>
  /** A mouth below the eyes. Without this setting, or with the style none, there is no mouth. */
  mouth?: Partial<MouthSettings>
  palette: PaletteSettings
}
