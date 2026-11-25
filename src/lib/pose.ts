import { getDistance, type Point } from './geometry'

// MediaPipe pose landmark indices. Left and right are the person's own.
export const NOSE = 0
export const LEFT_SHOULDER = 11
export const RIGHT_SHOULDER = 12
export const LEFT_HIP = 23
export const RIGHT_HIP = 24
export const LEFT_ANKLE = 27
export const RIGHT_ANKLE = 28
export const LEFT_HEEL = 29
export const RIGHT_HEEL = 30
export const LEFT_FOOT_INDEX = 31
export const RIGHT_FOOT_INDEX = 32
export const LANDMARK_COUNT = 33

export const midpoint = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2
})

export const shoulderCentre = (pose: Point[]) =>
  midpoint(pose[LEFT_SHOULDER], pose[RIGHT_SHOULDER])

export const hipCentre = (pose: Point[]) =>
  midpoint(pose[LEFT_HIP], pose[RIGHT_HIP])

export const bodyCentre = (pose: Point[]) =>
  midpoint(shoulderCentre(pose), hipCentre(pose))

/**
 * The length effects are sized by, in the pose's own units: the torso, or the
 * shoulders when wider, so it holds when the person turns sideways or leans
 * towards the camera.
 */
export function bodyScale(pose: Point[]): number {
  const torso = getDistance(shoulderCentre(pose), hipCentre(pose))
  const shoulders = getDistance(pose[LEFT_SHOULDER], pose[RIGHT_SHOULDER])
  return Math.max(torso, shoulders)
}
