import type { Point } from './geometry'
import {
  applyHomography,
  fitHomography,
  isConvexQuad,
  type Quad
} from './homography'
import {
  UNIT_SQUARE,
  cameraCrop,
  mapQuad,
  type CameraPlacement,
  type Size
} from './mapping'

/** A point seen by the camera and where it is known to be on the wall. */
export type Match = {
  /** Normalized to the camera frame, like MediaPipe landmarks. */
  camera: Point
  /** Wall space: the tape is the unit square. */
  wall: Point
}

export type Fit = {
  placement: CameraPlacement
  /** RMS distance between the matches and the fit, in tape widths. */
  error: number
}

// With y pointing down, positive for top-left, top-right, bottom-right, bottom-left.
function signedArea(quad: Quad): number {
  return quad.reduce((sum, a, i) => {
    const b = quad[(i + 1) % 4]
    return sum + (a.x * b.y - b.x * a.y) / 2
  }, 0)
}

/**
 * The camera placement that best explains the matches, with its corners on
 * the crop of `zoom`; null when they do not pin one down. 4 matches are
 * enough, more average the noise out.
 */
export function fitPlacement(matches: Match[], zoom = 1): Fit | null {
  const toWall = fitHomography(
    matches.map(({ camera, wall }) => ({ from: camera, to: wall }))
  )
  if (!toWall) return null
  const frame = mapQuad(toWall, UNIT_SQUARE)
  if (!frame.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)))
    return null
  if (!isConvexQuad(frame)) return null
  // A frame that lands flipped on the wall is a mirrored camera; cameraCrop
  // then lists the corners from the top-right, in the order the handles show.
  const mirrored = signedArea(frame) < 0
  const corners = mapQuad(toWall, cameraCrop({ mirrored, zoom }))
  const squares = matches.map(({ camera, wall }) => {
    const p = applyHomography(toWall, camera)
    return (p.x - wall.x) ** 2 + (p.y - wall.y) ** 2
  })
  const error = Math.sqrt(squares.reduce((a, b) => a + b, 0) / squares.length)
  return { placement: { corners, mirrored, zoom }, error }
}

/** Largest distance between matching corners. */
export const quadDistance = (a: Quad, b: Quad): number =>
  Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)))

export function averageQuads(quads: Quad[]): Quad {
  return UNIT_SQUARE.map((_, i) => ({
    x: quads.reduce((sum, q) => sum + q[i].x, 0) / quads.length,
    y: quads.reduce((sum, q) => sum + q[i].y, 0) / quads.length
  })) as Quad
}

export type MarkerTile = {
  id: number
  /** Top-left of the white tile, in viewport px. */
  x: number
  y: number
  /** Side of one module in px; the tile adds one white module all around. */
  module: number
  /** The black square's corners, in viewport px. */
  corners: Quad
}

/**
 * Markers spread over the whole viewport, not just the tape: the more of the
 * beamer's throw they cover, the likelier the camera has a few in view.
 * 3 across the short side keeps them readable on a low resolution camera.
 */
export function markerTiles(
  { width, height }: Size,
  modules: number,
  maxCount: number
): MarkerTile[] {
  const cells = modules + 2
  const module = Math.floor(Math.min(width, height) / 3.2 / cells)
  if (module < 1) return []
  const size = module * cells
  const cols = Math.floor(width / size)
  const rows = Math.floor(height / size)
  const gapX = (width - cols * size) / (cols + 1)
  const gapY = (height - rows * size) / (rows + 1)
  const tiles: MarkerTile[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (tiles.length === maxCount) return tiles
      const x = Math.round(gapX + col * (size + gapX))
      const y = Math.round(gapY + row * (size + gapY))
      const near = module
      const far = size - module
      tiles.push({
        id: tiles.length,
        x,
        y,
        module,
        corners: [
          { x: x + near, y: y + near },
          { x: x + far, y: y + near },
          { x: x + far, y: y + far },
          { x: x + near, y: y + far }
        ]
      })
    }
  }
  return tiles
}

/** Where the touch targets sit on the tape: within reach, far enough apart. */
export const TOUCH_TARGETS: Quad = [
  { x: 0.2, y: 0.25 },
  { x: 0.8, y: 0.25 },
  { x: 0.8, y: 0.8 },
  { x: 0.2, y: 0.8 }
]

type Landmark = Point & { visibility?: number }

const INDEX_FINGERS = [
  { finger: 19, shoulder: 11, hip: 23 },
  { finger: 20, shoulder: 12, hip: 24 }
]

/**
 * The fingertip of the hand reaching out, in camera frame coordinates; null
 * while both hands rest by the body, so standing still is not taken for
 * pointing.
 */
export function pointingHand(pose: Landmark[]): Point | null {
  let best: { point: Point; reach: number } | null = null
  for (const { finger, shoulder, hip } of INDEX_FINGERS) {
    const [f, s, h] = [pose[finger], pose[shoulder], pose[hip]]
    if (!f || !s || !h || (f.visibility ?? 1) < 0.5) continue
    const torso = Math.hypot(s.x - h.x, s.y - h.y)
    if (!torso) continue
    const reach = Math.hypot(f.x - h.x, f.y - h.y) / torso
    if (reach > 0.6 && reach > (best?.reach ?? 0)) {
      best = { point: { x: f.x, y: f.y }, reach }
    }
  }
  return best?.point ?? null
}
