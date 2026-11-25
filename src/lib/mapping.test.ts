import type { Point } from './geometry'
import {
  applyHomography as apply,
  isConvexQuad,
  rectQuad,
  type Quad
} from './homography'
import {
  UNIT_SQUARE,
  cameraToStage,
  cameraToViewport,
  cameraToWall,
  isProjectable,
  mapQuad,
  stageToViewport,
  viewportToWall,
  wallToViewport,
  type CameraPlacement
} from './mapping'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const near = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6

const tapePx: Quad = [
  { x: 420, y: 180 },
  { x: 1500, y: 140 },
  { x: 1420, y: 1010 },
  { x: 360, y: 930 }
]
const camera: CameraPlacement = {
  corners: [
    { x: -0.3, y: -0.2 },
    { x: 1.4, y: -0.1 },
    { x: 1.3, y: 1.25 },
    { x: -0.2, y: 1.1 }
  ],
  mirrored: false,
  zoom: 1
}
const samples: Point[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
  { x: 0.5, y: 0.5 },
  { x: 0.2, y: 0.8 },
  { x: 0.9, y: 0.15 }
]

const toWall = cameraToWall(camera)!
const toViewport = wallToViewport(tapePx)!
const fromViewport = viewportToWall(tapePx)!
const composed = cameraToViewport(camera, tapePx)!
check(
  [toWall, toViewport, fromViewport, composed].every(m => m !== null),
  'all mappings solve'
)

for (const p of samples) {
  check(
    near(apply(composed, p), apply(toViewport, apply(toWall, p))),
    `composed matches stepwise at ${p.x},${p.y}`
  )
}
UNIT_SQUARE.forEach((frameCorner, i) =>
  check(
    near(apply(composed, frameCorner), apply(toViewport, camera.corners[i])),
    `frame corner ${i} lands on camera corner ${i}`
  )
)

const filling = cameraToViewport(
  { corners: UNIT_SQUARE, mirrored: false, zoom: 1 },
  tapePx
)!
UNIT_SQUARE.forEach((frameCorner, i) =>
  check(
    near(apply(filling, frameCorner), tapePx[i]),
    `filling frame corner ${i} is on the tape`
  )
)
for (const p of samples) {
  check(
    near(apply(filling, p), apply(toViewport, p)),
    `filling frame point ${p.x},${p.y} is the same wall point`
  )
}

const mirrored = cameraToViewport({ ...camera, mirrored: true }, tapePx)!
check(
  near(apply(mirrored, { x: 1, y: 0 }), apply(toViewport, camera.corners[0])),
  'mirrored frame shows its top-right at corner 1'
)
for (const p of samples) {
  check(
    near(apply(mirrored, p), apply(composed, { x: 1 - p.x, y: p.y })),
    `mirroring flips ${p.x},${p.y} inside the same quad`
  )
}

for (const p of [...camera.corners, { x: 0.5, y: 0.5 }, { x: -1, y: 2 }]) {
  check(isProjectable(toViewport, p), `wall ${p.x},${p.y} is projectable`)
  check(
    near(apply(fromViewport, apply(toViewport, p)), p),
    `wall ${p.x},${p.y} survives wall → viewport → wall`
  )
}
const pixels: Point[] = [
  { x: 0, y: 0 },
  { x: 1920, y: 1080 },
  { x: 960, y: 540 },
  { x: 100, y: 1000 }
]
for (const px of pixels) {
  check(
    near(apply(toViewport, apply(fromViewport, px)), px),
    `viewport ${px.x},${px.y} survives viewport → wall → viewport`
  )
}
check(
  isConvexQuad(mapQuad(toViewport, camera.corners)),
  'camera quad stays convex in the viewport'
)

const stage = { width: 1067, height: 800 }
const toStage = cameraToStage(camera, stage)!
const fromStage = stageToViewport(stage, tapePx)!
check(toStage !== null && fromStage !== null, 'stage mappings solve')
UNIT_SQUARE.forEach((frameCorner, i) =>
  check(
    near(apply(toStage, frameCorner), {
      x: camera.corners[i].x * stage.width,
      y: camera.corners[i].y * stage.height
    }),
    `frame corner ${i} lands on the stage where its wall corner is`
  )
)
rectQuad(stage.width, stage.height).forEach((stageCorner, i) =>
  check(
    near(apply(fromStage, stageCorner), tapePx[i]),
    `stage corner ${i} is on the tape`
  )
)
for (const p of samples) {
  check(
    near(apply(fromStage, apply(toStage, p)), apply(composed, p)),
    `camera → stage → viewport matches camera → viewport at ${p.x},${p.y}`
  )
}
const mirroredStage = cameraToStage({ ...camera, mirrored: true }, stage)!
check(
  near(apply(mirroredStage, { x: 1, y: 0 }), {
    x: camera.corners[0].x * stage.width,
    y: camera.corners[0].y * stage.height
  }),
  'mirroring holds on the stage'
)

// Zoomed 2×, the corners hold the centre half of the frame and the rest
// carries on beyond them.
const zoomed = cameraToWall({ corners: UNIT_SQUARE, mirrored: false, zoom: 2 })!
const crop = rectQuad(0.5, 0.5).map(p => ({ x: p.x + 0.25, y: p.y + 0.25 }))
crop.forEach((cropCorner, i) =>
  check(
    near(apply(zoomed, cropCorner), UNIT_SQUARE[i]),
    `zoomed crop corner ${i} lands on corner ${i}`
  )
)
check(
  near(apply(zoomed, { x: 0, y: 0 }), { x: -0.5, y: -0.5 }),
  'zoomed frame corner lands beyond the corners'
)
check(
  near(apply(zoomed, { x: 0.5, y: 0.5 }), { x: 0.5, y: 0.5 }),
  'zoom keeps the frame centre in place'
)
const zoomedSkewed = cameraToWall({ ...camera, zoom: 2 })!
for (const p of samples) {
  const q = { x: 0.25 + p.x / 2, y: 0.25 + p.y / 2 }
  check(
    near(apply(zoomedSkewed, q), apply(toWall, p)),
    `zoom 2 maps crop point ${q.x},${q.y} as zoom 1 maps ${p.x},${p.y}`
  )
}
const zoomedMirrored = cameraToWall({ ...camera, mirrored: true, zoom: 2 })!
check(
  near(apply(zoomedMirrored, { x: 0.75, y: 0.25 }), camera.corners[0]),
  'mirrored zoomed crop shows its top-right at corner 1'
)

// Side edges meet at (500, -100), so the horizon is the line y = -100.
const trapezoid: Quad = [
  { x: 400, y: 100 },
  { x: 600, y: 100 },
  { x: 800, y: 500 },
  { x: 200, y: 500 }
]
const trapezoidToViewport = wallToViewport(trapezoid)!
const trapezoidToWall = viewportToWall(trapezoid)!
check(
  isProjectable(trapezoidToViewport, apply(trapezoidToWall, { x: 500, y: 0 })),
  'point on the tape side of the horizon is projectable'
)
check(
  !isProjectable(
    trapezoidToViewport,
    apply(trapezoidToWall, { x: 500, y: -300 })
  ),
  'point beyond the horizon is not projectable'
)

console.log('mapping: all checks passed')
