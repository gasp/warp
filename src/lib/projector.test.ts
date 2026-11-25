import type { Point } from './geometry'
import {
  applyHomography,
  getHomography,
  rectQuad,
  type Quad
} from './homography'
import { homographyProjector, scaling } from './projector'
import { mixColors, parseColor, rgba } from './neon'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const near = (a: number, b: number, epsilon = 1e-6) => Math.abs(a - b) < epsilon
const nearPoint = (a: Point, b: Point) => near(a.x, b.x) && near(a.y, b.y)

const double = scaling(2)
check(
  nearPoint(double.project({ x: 3, y: 4 }), { x: 6, y: 8 }),
  'scaling scales points'
)
check(double.scale === 2, 'scaling gives its scale')

const tripled = getHomography(rectQuad(100, 100), rectQuad(300, 300))!
const flat = homographyProjector(tripled, { x: 50, y: 50 }, 2)
check(
  nearPoint(flat.project({ x: 10, y: 20 }), { x: 60, y: 120 }),
  'maps then applies the pixel ratio'
)
check(near(flat.scale, 6, 1e-6), `uniform map scale: ${flat.scale}`)

// Narrower at the top: the stage shrinks towards it.
const keystone: Quad = [
  { x: 300, y: 0 },
  { x: 700, y: 0 },
  { x: 1000, y: 600 },
  { x: 0, y: 600 }
]
const perspective = getHomography(rectQuad(800, 600), keystone)!
const top = homographyProjector(perspective, { x: 400, y: 50 }, 1)
const bottom = homographyProjector(perspective, { x: 400, y: 550 }, 1)
check(
  top.scale < bottom.scale,
  `smaller where the stage is squeezed: ${top.scale} < ${bottom.scale}`
)
check(
  nearPoint(
    top.project({ x: 0, y: 0 }),
    applyHomography(perspective, { x: 0, y: 0 })
  ),
  'projects through the homography'
)

check(parseColor('#2ee6d6').join() === '46,230,214', 'parses #rrggbb')
check(parseColor('#fA0').join() === '255,170,0', 'parses #rgb')
check(parseColor('teal').join() === '255,255,255', 'falls back to white')
check(
  mixColors([0, 0, 0], [255, 255, 255], 0.5).join() === '128,128,128',
  'mixes halfway'
)
check(
  mixColors([255, 0, 0], [0, 0, 255], 0).join() === '255,0,0',
  'mixes from the first'
)
check(
  rgba(parseColor('#ff4d8d'), 0.5) === 'rgba(255, 77, 141, 0.5)',
  'adds alpha'
)
check(rgba([1, 2, 3]) === 'rgba(1, 2, 3, 1)', 'opaque by default')

console.log('projector and neon: all checks passed')
