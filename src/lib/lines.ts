import { Point } from './geometry'

/**
 * Draw lines
 * usage example:
 * const path = drawLines([
 *  [{x: 0, y: 0}, {x: 100, y: 100}],
 *  [{x: 0, y: 100}, {x: 100, y: 0}, {x: 100, y: 0}]
 * ])
 *
 */

export function drawLines(shapes: Point[][]): Path2D {
  const path = new Path2D()
  for (const shape of shapes) {
    path.moveTo(shape[0].x, shape[0].y)
    for (let i = 1; i < shape.length; i++) {
      path.lineTo(shape[i].x, shape[i].y)
    }
  }

  return path
}

/**
 * Like drawLines, but rounds each polyline into a curve through the middles
 * of its segments, from its first point to its last.
 */
export function drawCurves(shapes: Point[][]): Path2D {
  const path = new Path2D()
  for (const shape of shapes) {
    path.moveTo(shape[0].x, shape[0].y)
    for (let i = 1; i < shape.length - 1; i++) {
      const a = shape[i]
      const b = shape[i + 1]
      path.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2)
    }
    const end = shape[shape.length - 1]
    path.lineTo(end.x, end.y)
  }
  return path
}
