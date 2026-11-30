import type { Point } from './geometry'
import {
  applyHomography,
  composeHomographies,
  getHomography,
  rectQuad,
  type Homography,
  type Quad
} from './homography'

export type Size = { width: number; height: number }

export type CameraPlacement = {
  /**
   * Wall-space corners of the camera's crop (see `zoom`); the tape is the
   * unit square.
   */
  corners: Quad
  /** Flips the frame left-right inside the same corners. */
  mirrored: boolean
  /**
   * The corners hold the centre 1/zoom of the frame, so a camera that sees
   * far more than the beamer can still be placed with handles on screen. The
   * rest of the frame carries on beyond the corners: poses there still map.
   */
  zoom: number
}

export const UNIT_SQUARE = rectQuad(1, 1)

const TAPE_CENTRE: Point = { x: 0.5, y: 0.5 }

export const scaleQuad = (quad: Quad, { width, height }: Size): Quad =>
  quad.map(p => ({ x: p.x * width, y: p.y * height })) as Quad

export const mapQuad = (m: Homography, quad: Quad): Quad =>
  quad.map(p => applyHomography(m, p)) as Quad

export const wallToViewport = (tapePx: Quad) =>
  getHomography(UNIT_SQUARE, tapePx)

export const viewportToWall = (tapePx: Quad) =>
  getHomography(tapePx, UNIT_SQUARE)

/**
 * The part of the frame, normalized like MediaPipe landmarks, whose corners
 * are the placement's corners.
 */
export function cameraCrop({
  mirrored,
  zoom
}: Pick<CameraPlacement, 'mirrored' | 'zoom'>): Quad {
  const near = 0.5 - 0.5 / zoom
  const far = 0.5 + 0.5 / zoom
  const crop: Quad = [
    { x: near, y: near },
    { x: far, y: near },
    { x: far, y: far },
    { x: near, y: far }
  ]
  return mirrored ? [crop[1], crop[0], crop[3], crop[2]] : crop
}

export const cameraToWall = (camera: CameraPlacement) =>
  getHomography(cameraCrop(camera), camera.corners)

/**
 * Maps camera frame points, normalized like MediaPipe landmarks, to
 * viewport px.
 */
export function cameraToViewport(
  camera: CameraPlacement,
  tapePx: Quad
): Homography | null {
  const toWall = cameraToWall(camera)
  const toViewport = wallToViewport(tapePx)
  return toWall && toViewport && composeHomographies(toWall, toViewport)
}

/**
 * Maps camera frame points, normalized like MediaPipe landmarks, to px of a
 * stage of `stage` size laid over the tape.
 */
export function cameraToStage(
  camera: CameraPlacement,
  stage: Size
): Homography | null {
  const toWall = cameraToWall(camera)
  const wallToStage = [stage.width, 0, 0, 0, stage.height, 0, 0, 0, 1]
  return toWall && composeHomographies(toWall, wallToStage)
}

export const stageToViewport = (stage: Size, tapePx: Quad) =>
  getHomography(rectQuad(stage.width, stage.height), tapePx)

/**
 * False for points beyond the horizon of `m` (by default wall points beyond
 * the beamer's horizon): they have no place in the viewport. `reference` is a
 * point known to be on the visible side.
 */
export function isProjectable(
  m: Homography,
  p: Point,
  reference: Point = TAPE_CENTRE
): boolean {
  const w = ({ x, y }: Point) => m[6] * x + m[7] * y + m[8]
  // w is 0 on the horizon and keeps the reference's sign on its side of it.
  return w(p) * w(reference) > 0
}
