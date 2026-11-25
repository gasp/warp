import type { Rgb } from '../../lib/neon'

/** A colour at a temperature, from 0 (cold) to 1 (hottest). */
export type Stop = [number, Rgb]

export const PALETTES = {
  /** A thermal camera's: black, violet, magenta, red, orange, yellow, white. */
  thermal: [
    [0, [0, 0, 0]],
    [0.15, [35, 0, 80]],
    [0.35, [135, 0, 140]],
    [0.55, [225, 45, 45]],
    [0.75, [255, 145, 0]],
    [0.9, [255, 225, 60]],
    [1, [255, 255, 230]]
  ],
  /** Embers to flame: black, deep red, red, orange, yellow, white. */
  fire: [
    [0, [0, 0, 0]],
    [0.2, [85, 0, 0]],
    [0.45, [205, 30, 0]],
    [0.65, [255, 115, 0]],
    [0.85, [255, 205, 50]],
    [1, [255, 255, 220]]
  ]
} satisfies Record<string, Stop[]>
export type PaletteName = keyof typeof PALETTES

/** The stops of the palette called `name`, or the thermal one. */
export const paletteStops = (name: string): Stop[] =>
  name in PALETTES ? PALETTES[name as PaletteName] : PALETTES.thermal

/** 256 opaque RGBA colours, from cold to hottest, blended between `stops`. */
export function colourTable(stops: Stop[]): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256 * 4)
  for (let i = 0; i < 256; i++) {
    const t = i / 255
    const above = stops.findIndex(([at]) => at >= t)
    const [t2, c2] = stops[above < 0 ? stops.length - 1 : above]
    const [t1, c1] = stops[Math.max(0, above - 1)]
    const k = t2 > t1 ? (t - t1) / (t2 - t1) : 1
    for (let c = 0; c < 3; c++) table[i * 4 + c] = c1[c] + (c2[c] - c1[c]) * k
    table[i * 4 + 3] = 255
  }
  return table
}

/** How heat moves in one step, in cells and seconds. */
export type Flow = {
  /** Seconds for heat to fade most of the way; 0 fades it at once. */
  remanence: number
  /** Cells per second the heat drifts up. */
  rise: number
  /** Diffusion, in cells² per second: how fast heat spreads out. */
  spread: number
}

/** Diffusion per pass at most, past which the explicit scheme oscillates. */
const MAX_DIFFUSION = 0.25
/** Diffusion passes per step at most; more spreading than that is dropped. */
const MAX_PASSES = 4

/**
 * Temperatures on a grid of `columns` × `rows` cells, row by row from the
 * top, 0 cold and 1 hottest. Heat leaving the grid is lost.
 */
export class HeatField {
  heat: Float32Array
  private spare: Float32Array

  constructor(
    readonly columns: number,
    readonly rows: number
  ) {
    this.heat = new Float32Array(columns * rows)
    this.spare = new Float32Array(columns * rows)
  }

  private swap() {
    const done = this.spare
    this.spare = this.heat
    this.heat = done
  }

  /** Fades, lifts and spreads the heat over `dt` seconds. */
  cool(dt: number, { remanence, rise, spread }: Flow) {
    if (dt <= 0) return
    this.fadeAndRise(remanence > 0 ? Math.exp(-dt / remanence) : 0, rise * dt)
    const amount = Math.max(0, spread * dt)
    if (amount <= 0) return
    const passes = Math.min(MAX_PASSES, Math.ceil(amount / MAX_DIFFUSION))
    const step = Math.min(MAX_DIFFUSION, amount / passes)
    for (let p = 0; p < passes; p++) {
      this.diffuse(step, true)
      this.diffuse(step, false)
    }
  }

  /** Each cell takes the heat from `shift` cells below it, times `fade`. */
  private fadeAndRise(fade: number, shift: number) {
    const { columns, rows, heat } = this
    const up = Math.max(0, shift)
    const whole = Math.floor(up)
    const part = up - whole
    const out = this.spare
    for (let y = 0; y < rows; y++) {
      const y0 = y + whole
      for (let x = 0; x < columns; x++) {
        const a = y0 < rows ? heat[y0 * columns + x] : 0
        const b = y0 + 1 < rows ? heat[(y0 + 1) * columns + x] : 0
        out[y * columns + x] = fade * (a + (b - a) * part)
      }
    }
    this.swap()
  }

  /** One diffusion pass, along the rows or down the columns. */
  private diffuse(amount: number, alongRows: boolean) {
    const { columns, rows, heat } = this
    const out = this.spare
    const stride = alongRows ? 1 : columns
    const length = alongRows ? columns : rows
    const lineStride = alongRows ? columns : 1
    const lines = alongRows ? rows : columns
    for (let line = 0; line < lines; line++) {
      const start = line * lineStride
      for (let k = 0; k < length; k++) {
        const i = start + k * stride
        const before = k > 0 ? heat[i - stride] : 0
        const after = k < length - 1 ? heat[i + stride] : 0
        out[i] = heat[i] + amount * (before + after - 2 * heat[i])
      }
    }
    this.swap()
  }

  /**
   * Warms every cell towards `temperature` × its coverage, the red channel
   * of `pixels` (RGBA, one pixel per cell), over `dt` seconds. `warmup` is
   * how long getting most of the way takes; 0 gets there at once. A cell
   * already hotter keeps its heat.
   */
  warm(
    pixels: Uint8ClampedArray,
    temperature: number,
    dt: number,
    warmup: number
  ) {
    const { heat } = this
    const k = warmup > 0 ? 1 - Math.exp(-Math.max(0, dt) / warmup) : 1
    if (k <= 0) return
    for (let i = 0; i < heat.length; i++) {
      const coverage = pixels[i * 4]
      if (!coverage) continue
      const target = (temperature * coverage) / 255
      if (target > heat[i]) heat[i] += (target - heat[i]) * k
    }
  }

  /** Writes each cell's colour from `colours` (see `colourTable`) into `pixels`. */
  paint(pixels: Uint8ClampedArray, colours: Uint8ClampedArray) {
    const { heat } = this
    for (let i = 0; i < heat.length; i++) {
      const t = heat[i]
      const j = (t >= 1 ? 255 : t > 0 ? Math.floor(t * 255) : 0) * 4
      const o = i * 4
      pixels[o] = colours[j]
      pixels[o + 1] = colours[j + 1]
      pixels[o + 2] = colours[j + 2]
      pixels[o + 3] = colours[j + 3]
    }
  }
}
