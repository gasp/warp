import type { Point } from './geometry'
import { applyHomography, type Homography } from './homography'

/**
 * Where stage px land on a canvas. Effects are worked out on the stage and
 * drawn through a projector, so the Configure and Run tabs share them.
 */
export type Projector = {
  project: (p: Point) => Point
  /** Canvas px per stage px, for line widths and blurs. */
  scale: number
}

/** Canvas px per CSS px: sharp on dense screens, capped as glows cost per px. */
export const canvasPixelRatio = () => Math.min(window.devicePixelRatio || 1, 2)

export const scaling = (scale: number): Projector => ({
  project: ({ x, y }) => ({ x: x * scale, y: y * scale }),
  scale
})

/**
 * Through `m`, then `pixelRatio`. A perspective map enlarges some parts of the
 * stage more than others: the scale is the one around `at`.
 */
export function homographyProjector(
  m: Homography,
  at: Point,
  pixelRatio: number
): Projector {
  const project = (p: Point) => {
    const q = applyHomography(m, p)
    return { x: q.x * pixelRatio, y: q.y * pixelRatio }
  }
  const o = applyHomography(m, at)
  const dx = applyHomography(m, { x: at.x + 1, y: at.y })
  const dy = applyHomography(m, { x: at.x, y: at.y + 1 })
  const area = Math.abs(
    (dx.x - o.x) * (dy.y - o.y) - (dx.y - o.y) * (dy.x - o.x)
  )
  return { project, scale: Math.sqrt(area) * pixelRatio }
}
