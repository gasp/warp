export type Rgb = [number, number, number]

const WHITE: Rgb = [255, 255, 255]

/** `#rgb` or `#rrggbb`, as Tweakpane's colour inputs give them; white otherwise. */
export function parseColor(hex: string): Rgb {
  const digits = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(hex.trim())?.[1]
  if (!digits) return WHITE
  const full =
    digits.length === 3 ? [...digits].map(d => d + d).join('') : digits
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) as Rgb
}

export const mixColors = (a: Rgb, b: Rgb, t: number): Rgb =>
  a.map((c, i) => Math.round(c + (b[i] - c) * t)) as Rgb

export const rgba = ([r, g, b]: Rgb, alpha = 1) =>
  `rgba(${r}, ${g}, ${b}, ${alpha})`

export type NeonStyle = {
  color: Rgb
  /**
   * In canvas px, like `halo`. Blurs ignore the canvas transform, so the
   * canvas is drawn untransformed, in its own px.
   */
  width: number
  /** Blur radius of the glow around the line. */
  halo: number
  /** Opacity of the glow, 0 to 1. */
  glow: number
}

/**
 * A pale core inside a coloured line and its glow. Strokes add up like light,
 * so crossings and overlaps burn brighter. `paint` turns a colour into the
 * stroke style: the plain colour by default, or a gradient that fades the
 * line, and its glow with it.
 */
export function strokeNeon(
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  { color, width, halo, glow }: NeonStyle,
  paint: (color: Rgb) => string | CanvasGradient = rgba
) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.lineWidth = width
  ctx.strokeStyle = paint(color)
  ctx.shadowColor = rgba(color, glow)
  ctx.shadowBlur = halo
  ctx.stroke(path)

  ctx.shadowColor = 'transparent'
  ctx.lineWidth = width * 0.4
  ctx.strokeStyle = paint(mixColors(color, WHITE, 0.7))
  ctx.stroke(path)
  ctx.restore()
}
