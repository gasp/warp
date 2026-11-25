import { HeatField, colourTable, paletteStops } from './heat'
import type { UnicycleSettings } from './unicycle'

/** Stage px per heat cell. */
const CELL = 2

function context2d(settings?: CanvasRenderingContext2DSettings) {
  const ctx = document.createElement('canvas').getContext('2d', settings)
  if (!ctx) throw new Error('fire: no 2D canvas')
  return ctx
}

/**
 * The heat the wheels leave on a canvas: a coarse grid of cells over it,
 * warmed under the wheels, fading, drifting up and blurring everywhere, and
 * drawn in the colours of a heat palette. The grid is in canvas px, so the
 * wheels warm it through the same projection as everything else.
 */
export class FireLayer {
  private field = new HeatField(0, 0)
  /** Canvas px per cell. */
  private cell = 1
  /** Stage px per cell, which the flow settings are given in. */
  private stagePerCell = CELL
  /** Where the wheels are drawn, one px per cell, to read their coverage. */
  private readonly stamp = context2d({ willReadFrequently: true })
  /** The heat's colours, one px per cell, scaled up onto the canvas. */
  private readonly picture = context2d()
  private image = new ImageData(1, 1)
  private palette = ''
  private colours: Uint8ClampedArray = new Uint8ClampedArray(256 * 4)

  /**
   * Lays the cells over a `width` × `height` px canvas that shows `scale`
   * canvas px per stage px. A change of grid clears the heat.
   */
  fit(width: number, height: number, scale: number) {
    const cell = Math.max(1, CELL * scale)
    const columns = Math.max(1, Math.ceil(width / cell))
    const rows = Math.max(1, Math.ceil(height / cell))
    const { field } = this
    if (
      columns === field.columns &&
      rows === field.rows &&
      Math.abs(cell - this.cell) < 1e-6
    ) {
      return
    }
    this.cell = cell
    this.stagePerCell = cell / scale
    this.field = new HeatField(columns, rows)
    this.stamp.canvas.width = this.picture.canvas.width = columns
    this.stamp.canvas.height = this.picture.canvas.height = rows
    this.image = this.picture.createImageData(columns, rows)
  }

  /**
   * Moves the heat on by `dt` seconds, then warms the cells under what
   * `strokeWheels` strokes, in canvas px, in the style it is handed.
   */
  update(
    dt: number,
    settings: UnicycleSettings,
    strokeWheels: (ctx: CanvasRenderingContext2D) => void
  ) {
    const { field, stamp, cell, stagePerCell } = this
    field.cool(dt, {
      remanence: settings.remanence,
      rise: settings.rise / stagePerCell,
      spread: settings.spread / stagePerCell ** 2
    })

    stamp.setTransform(1, 0, 0, 1, 0, 0)
    stamp.globalCompositeOperation = 'source-over'
    stamp.fillStyle = '#000'
    stamp.fillRect(0, 0, field.columns, field.rows)
    stamp.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0)
    // Overlaps keep the coverage of the most covering stroke.
    stamp.globalCompositeOperation = 'lighten'
    stamp.strokeStyle = '#fff'
    stamp.lineCap = 'round'
    stamp.lineJoin = 'round'
    strokeWheels(stamp)
    const coverage = stamp.getImageData(0, 0, field.columns, field.rows).data
    field.warm(coverage, settings.heat, dt, settings.warmup)
  }

  /** Adds the heat onto `ctx`, like light, in the colours of `palette`. */
  draw(ctx: CanvasRenderingContext2D, palette: string) {
    if (palette !== this.palette) {
      this.palette = palette
      this.colours = colourTable(paletteStops(palette))
    }
    const { field, cell, image } = this
    field.paint(image.data, this.colours)
    this.picture.putImageData(image, 0, 0)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    // Bilinear: the spread already smooths the heat, and 'high' costs several
    // times as much on a full-screen canvas.
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(
      this.picture.canvas,
      0,
      0,
      field.columns * cell,
      field.rows * cell
    )
    ctx.restore()
  }
}
