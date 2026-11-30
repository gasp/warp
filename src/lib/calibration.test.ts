import {
  TOUCH_TARGETS,
  fitPlacement,
  markerTiles,
  pointingHand,
  type Match
} from './calibration'
import type { Point } from './geometry'
import {
  applyHomography as apply,
  fitHomography,
  getHomography,
  type Quad
} from './homography'
import { UNIT_SQUARE, cameraToWall, type CameraPlacement } from './mapping'
import {
  MARKER_COUNT,
  MARKER_MODULES,
  detectMarkers,
  markerCells
} from './markers'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const near = (a: Point, b: Point, tolerance = 1e-6) =>
  Math.abs(a.x - b.x) < tolerance && Math.abs(a.y - b.y) < tolerance

const probes: Point[] = [
  { x: 0.1, y: 0.2 },
  { x: 0.9, y: 0.3 },
  { x: 0.5, y: 0.5 },
  { x: 0.3, y: 0.95 }
]

/** Camera points spread over a part of the frame, matched through `camera`. */
function matchesFor(camera: CameraPlacement): Match[] {
  const toWall = cameraToWall(camera)!
  const matches: Match[] = []
  for (let x = 0.3; x < 0.75; x += 0.1) {
    for (let y = 0.4; y < 0.85; y += 0.1) {
      matches.push({ camera: { x, y }, wall: apply(toWall, { x, y }) })
    }
  }
  return matches
}

const corners: Quad = [
  { x: -0.3, y: -0.2 },
  { x: 1.4, y: -0.1 },
  { x: 1.2, y: 1.3 },
  { x: -0.2, y: 1.1 }
]

// fitHomography agrees with the exact 4-point solution
{
  const exact = getHomography(UNIT_SQUARE, corners)!
  const fitted = fitHomography(
    UNIT_SQUARE.map((from, i) => ({ from, to: corners[i] }))
  )!
  for (const p of probes) {
    check(near(apply(exact, p), apply(fitted, p)), 'fit differs from exact')
  }
  check(fitHomography([]) === null, 'no matches should not fit')
  const line = [0, 1, 2, 3, 4].map(i => ({
    from: { x: i / 4, y: i / 4 },
    to: { x: i / 4, y: 0 }
  }))
  check(fitHomography(line) === null, 'collinear matches should not fit')
}

// fitPlacement recovers the placement from points in a part of the frame
for (const mirrored of [false, true]) {
  const camera: CameraPlacement = { corners, mirrored, zoom: 1 }
  const fit = fitPlacement(matchesFor(camera))!
  check(fit !== null, 'placement should fit')
  check(fit.placement.mirrored === mirrored, `mirrored should be ${mirrored}`)
  check(fit.error < 1e-6, 'exact matches should leave no error')
  fit.placement.corners.forEach((c, i) => {
    check(near(c, corners[i]), `corner ${i} off (mirrored ${mirrored})`)
  })
}

// with a zoom, the corners land on the crop: the placement it was matched with
for (const mirrored of [false, true]) {
  const camera: CameraPlacement = { corners, mirrored, zoom: 2.5 }
  const fit = fitPlacement(matchesFor(camera), camera.zoom)!
  check(fit !== null, 'zoomed placement should fit')
  check(fit.placement.mirrored === mirrored, `zoomed mirrored should be ${mirrored}`)
  check(fit.placement.zoom === camera.zoom, 'zoom should be kept')
  fit.placement.corners.forEach((c, i) => {
    check(near(c, corners[i]), `zoomed corner ${i} off (mirrored ${mirrored})`)
  })
}

// noise averages out over many matches, and shows in the error
{
  const camera: CameraPlacement = { corners, mirrored: false, zoom: 1 }
  let seed = 1
  const noise = () =>
    ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.004
  const matches = matchesFor(camera).map(({ camera, wall }) => ({
    camera,
    wall: { x: wall.x + noise(), y: wall.y + noise() }
  }))
  const fit = fitPlacement(matches)!
  check(fit.error > 0 && fit.error < 0.004, 'error should reflect the noise')
  fit.placement.corners.forEach((c, i) => {
    check(near(c, corners[i], 0.03), `noisy corner ${i} too far off`)
  })
}

// touch targets: 4 points are enough
{
  const camera: CameraPlacement = { corners, mirrored: true, zoom: 1 }
  const toCamera = getHomography(corners, [
    UNIT_SQUARE[1],
    UNIT_SQUARE[0],
    UNIT_SQUARE[3],
    UNIT_SQUARE[2]
  ])!
  const fit = fitPlacement(
    TOUCH_TARGETS.map(wall => ({ camera: apply(toCamera, wall), wall }))
  )!
  check(fit.placement.mirrored, 'touch fit should be mirrored')
  fit.placement.corners.forEach((c, i) => {
    check(near(c, camera.corners[i]), `touch corner ${i} off`)
  })
}

// marker tiles fit in the viewport without touching each other
for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1024, height: 768 },
  { width: 800, height: 1280 }
]) {
  const tiles = markerTiles(viewport, MARKER_MODULES, MARKER_COUNT)
  check(tiles.length >= 9, 'expected at least 3 × 3 markers')
  const size = tiles[0].module * (MARKER_MODULES + 2)
  tiles.forEach((a, i) => {
    check(a.id === i, 'ids should be the tile indexes')
    check(
      a.x >= 0 &&
        a.y >= 0 &&
        a.x + size <= viewport.width &&
        a.y + size <= viewport.height,
      'tile outside the viewport'
    )
    for (const b of tiles.slice(i + 1)) {
      check(
        Math.abs(a.x - b.x) >= size || Math.abs(a.y - b.y) >= size,
        'tiles overlap'
      )
    }
  })
}

// pointingHand ignores hands resting by the body
{
  const pose: (Point & { visibility: number })[] = Array.from(
    { length: 33 },
    () => ({
      x: 0,
      y: 0,
      visibility: 1
    })
  )
  const set = (i: number, x: number, y: number) =>
    (pose[i] = { x, y, visibility: 1 })
  set(11, 0.55, 0.3)
  set(12, 0.45, 0.3)
  set(23, 0.54, 0.6)
  set(24, 0.46, 0.6)
  set(19, 0.57, 0.68)
  set(20, 0.43, 0.68)
  check(pointingHand(pose) === null, 'resting hands should not point')
  set(20, 0.2, 0.25)
  const hand = pointingHand(pose)
  check(
    hand !== null && near(hand, { x: 0.2, y: 0.25 }),
    'raised hand should point'
  )
  pose[20].visibility = 0.1
  check(pointingHand(pose) === null, 'hidden hand should not point')
}

// drawn markers are read back, straight, turned and mirrored
{
  const tiles = markerTiles(
    { width: 640, height: 480 },
    MARKER_MODULES,
    MARKER_COUNT
  )
  const draw = (transform: (x: number, y: number) => [number, number]) => {
    const data = new Uint8ClampedArray(640 * 480 * 4).fill(255)
    const fill = (x0: number, y0: number, size: number, value: number) => {
      for (let y = y0; y < y0 + size; y++) {
        for (let x = x0; x < x0 + size; x++) {
          const [tx, ty] = transform(x, y)
          data.fill(value, (ty * 640 + tx) * 4, (ty * 640 + tx) * 4 + 3)
        }
      }
    }
    for (let i = 0; i < 640 * 480; i++) data.fill(0, i * 4, i * 4 + 3)
    for (const tile of tiles) {
      const m = tile.module
      fill(tile.x, tile.y, m * (MARKER_MODULES + 2), 255)
      fill(tile.x + m, tile.y + m, m * MARKER_MODULES, 0)
      for (const cell of markerCells(tile.id)) {
        fill(tile.x + m * (cell.x + 1), tile.y + m * (cell.y + 1), m, 255)
      }
    }
    return { width: 640, height: 480, data }
  }
  const views: [string, (x: number, y: number) => [number, number]][] = [
    ['straight', (x, y) => [x, y]],
    ['upside down', (x, y) => [639 - x, 479 - y]],
    ['mirrored', (x, y) => [639 - x, y]]
  ]
  for (const [name, transform] of views) {
    const seen = detectMarkers(draw(transform))
    check(
      seen.length === tiles.length,
      `${name}: ${seen.length}/${tiles.length} read`
    )
    for (const marker of seen) {
      const tile = tiles[marker.id]
      marker.corners.forEach((corner, i) => {
        const [x, y] = transform(tile.corners[i].x, tile.corners[i].y)
        check(
          near(corner, { x: x / 640, y: y / 480 }, 0.005),
          `${name}: marker ${marker.id} corner ${i} off`
        )
      })
    }
  }
}

console.log('calibration tests passed')
