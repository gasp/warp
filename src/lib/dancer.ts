import type { Point } from './geometry'
import type { Size } from './mapping'

const TAU = Math.PI * 2
/** Seconds to go round the figure of eight once. */
const PATH_PERIOD = 12
/** Hip sways per second. */
const BEAT = 0.8

const add = (...vectors: Point[]): Point => ({
  x: vectors.reduce((sum, v) => sum + v.x, 0),
  y: vectors.reduce((sum, v) => sum + v.y, 0)
})
const times = (v: Point, k: number): Point => ({ x: v.x * k, y: v.y * k })
const flipX = (v: Point): Point => ({ x: -v.x, y: v.y })
/** Unit vector `angle` radians from straight down, turning towards +x. */
const fromDown = (angle: number): Point => ({
  x: Math.sin(angle),
  y: Math.cos(angle)
})
/** Unit vector `angle` radians from straight up, turning towards +x. */
const fromUp = (angle: number): Point => ({
  x: Math.sin(angle),
  y: -Math.cos(angle)
})
/** Unit vector `angle` radians from +x, turning towards +y. */
const fromRight = (angle: number): Point => ({
  x: Math.cos(angle),
  y: Math.sin(angle)
})

/** The knee of a leg from `hip` to `ankle`, bent towards +x or -x. */
function knee(
  hip: Point,
  ankle: Point,
  thigh: number,
  shin: number,
  outward: 1 | -1
): Point {
  const length = Math.hypot(ankle.x - hip.x, ankle.y - hip.y)
  const u = { x: (ankle.x - hip.x) / length, y: (ankle.y - hip.y) / length }
  const d = Math.min(length, thigh + shin)
  const along = (thigh * thigh - shin * shin + d * d) / (2 * d)
  const off = Math.sqrt(Math.max(0, thigh * thigh - along * along))
  const normal = { x: -u.y, y: u.x }
  const side = Math.sign(normal.x) === outward ? 1 : -1
  return add(hip, times(u, along), times(normal, side * off))
}

/**
 * A dancer going round a figure of eight, as the 33 MediaPipe pose landmarks
 * in px of a stage of `size`. The dancer faces the viewer, so their left (the
 * odd landmarks) is on the right, as in a camera image.
 */
export function dancerPose(time: number, { width, height }: Size): Point[] {
  const path = (TAU * time) / PATH_PERIOD
  const beat = TAU * BEAT * time
  const sway = Math.sin(beat)
  const bounce = (1 - Math.cos(2 * beat)) / 2
  // The eight lies on the floor, its loops one near the viewer and one far:
  // nearer, the dancer is bigger and lower on the stage.
  const depth = Math.sin(2 * path)
  const metre = height * 0.4 * (1 + 0.06 * depth)
  const at = (v: Point, metres: number) => times(v, metres * metre)

  const ankleY = height * (0.88 + 0.03 * depth)
  const x = width / 2 + width * 0.24 * Math.sin(path)
  const hips = {
    x: x + 0.08 * metre * sway,
    y: ankleY - (0.84 - 0.08 * bounce) * metre
  }
  const lean = -0.12 * sway
  const nod = 0.12 * Math.sin(beat + 0.6)

  const shoulders = add(hips, at(fromUp(lean), 0.5))
  const hipLine = fromRight(-0.14 * sway)
  const shoulderLine = fromRight(0.08 * sway)
  const leftHip = add(hips, at(hipLine, 0.1))
  const rightHip = add(hips, at(hipLine, -0.1))
  const leftShoulder = add(shoulders, at(shoulderLine, 0.18))
  const rightShoulder = add(shoulders, at(shoulderLine, -0.18))

  const headUp = fromUp(lean + nod)
  const headSide = fromRight(lean + nod)
  const nose = add(shoulders, at(headUp, 0.24))
  const face = (sideways: number, upwards: number) =>
    add(nose, at(headSide, sideways), at(headUp, upwards))

  // The arms wave in turn, from close to the body to above the head.
  const arm = (shoulder: Point, phase: number, mirror: (v: Point) => Point) => {
    const raise = (1 + Math.sin(0.5 * beat + phase)) / 2
    const curl = (1 + Math.sin(0.5 * beat + phase + 1.3)) / 2
    const upper = 0.35 + 1.9 * raise
    const fore = upper + 0.3 + 0.6 * curl + 0.25 * Math.sin(2 * beat + phase)
    const towards = (angle: number) => mirror(fromDown(angle))
    const elbow = add(shoulder, at(towards(upper), 0.29))
    const wrist = add(elbow, at(towards(fore), 0.26))
    return {
      elbow,
      wrist,
      pinky: add(wrist, at(towards(fore + 0.35), 0.085)),
      index: add(wrist, at(towards(fore + 0.05), 0.095)),
      thumb: add(wrist, at(towards(fore - 0.45), 0.065))
    }
  }
  const leftArm = arm(leftShoulder, 0, v => v)
  const rightArm = arm(rightShoulder, Math.PI, flipX)

  // The feet stay apart under the path while the hips sway above them.
  const leg = (hip: Point, outward: 1 | -1) => {
    const ankle = { x: x + outward * 0.15 * metre, y: ankleY }
    return {
      knee: knee(hip, ankle, 0.45 * metre, 0.43 * metre, outward),
      ankle,
      heel: add(ankle, { x: -outward * 0.015 * metre, y: 0.05 * metre }),
      toe: add(ankle, { x: outward * 0.06 * metre, y: 0.07 * metre })
    }
  }
  const leftLeg = leg(leftHip, 1)
  const rightLeg = leg(rightHip, -1)

  return [
    nose,
    face(0.015, 0.035),
    face(0.03, 0.037),
    face(0.045, 0.035),
    face(-0.015, 0.035),
    face(-0.03, 0.037),
    face(-0.045, 0.035),
    face(0.075, 0.015),
    face(-0.075, 0.015),
    face(0.025, -0.035),
    face(-0.025, -0.035),
    leftShoulder,
    rightShoulder,
    leftArm.elbow,
    rightArm.elbow,
    leftArm.wrist,
    rightArm.wrist,
    leftArm.pinky,
    rightArm.pinky,
    leftArm.index,
    rightArm.index,
    leftArm.thumb,
    rightArm.thumb,
    leftHip,
    rightHip,
    leftLeg.knee,
    rightLeg.knee,
    leftLeg.ankle,
    rightLeg.ankle,
    leftLeg.heel,
    rightLeg.heel,
    leftLeg.toe,
    rightLeg.toe
  ]
}
