import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { getDistance, type Point } from '../../lib/geometry'
import { drawCurves } from '../../lib/lines'
import { parseColor, strokeNeon } from '../../lib/neon'
import { bodyCentre, bodyScale } from '../../lib/pose'
import type { Projector } from '../../lib/projector'

/** The Configure canvas. The Run tab's stage keeps its height. */
export const WIDTH = 800
export const HEIGHT = 600

export const SETTINGS_KEY = 'warp:skeleton'

/** Sizes are in % of the body scale, so the look holds at any distance. */
export const DEFAULTS = {
  color: '#2ee6d6',
  width: 3,
  halo: 30,
  glow: 0.8,
  /** 0 keeps the bones rigid; towards 1 they lag behind and bend. */
  bending: 0.4
}
export type SkeletonSettings = typeof DEFAULTS

/** Points along each bone, ends included. */
const POINTS = 9
/** Seconds the middle of a bone lags behind with bending at 1. */
const MAX_LAG = 0.4
/**
 * Bones shorter than this share of the body scale lag less, as the square of
 * their length: the hands and face move fastest on the shortest bones, and
 * would scribble.
 */
const FULL_BEND = 0.5

export type Bone = Point[]

export type Body = {
  bones: Bone[]
  centre: Point
  /** What the line width and halo are a share of. */
  scale: number
}

const lerpPoint = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t
})

export function straightBones(pose: Point[]): Bone[] {
  return PoseLandmarker.POSE_CONNECTIONS.map(({ start, end }) =>
    Array.from({ length: POINTS }, (_, i) =>
      lerpPoint(pose[start], pose[end], i / (POINTS - 1))
    )
  )
}

/**
 * Eases `bones` for `dt` seconds towards the straight bones of `pose`, whose
 * body scale is `scale`. Their ends stay on the joints and the points between
 * lag behind, the middle the most, so a moving bone bends and straightens
 * back once it stops.
 */
export function bendBones(
  bones: Bone[],
  pose: Point[],
  bending: number,
  dt: number,
  scale: number
): Bone[] {
  return straightBones(pose).map((target, b) => {
    const length = getDistance(target[0], target[POINTS - 1])
    const stiffness = Math.min(1, (length / (FULL_BEND * scale)) ** 2)
    const lag = bending * MAX_LAG * stiffness
    return target.map((p, i) => {
      if (i === 0 || i === POINTS - 1) return p
      const tau = lag * Math.sin((Math.PI * i) / (POINTS - 1))
      if (tau <= 0) return p
      return lerpPoint(bones[b][i], p, 1 - Math.exp(-dt / tau))
    })
  })
}

/**
 * The bodies of `poses`. Each carries on the bones of the nearest body in
 * `previous`, since pose order is not kept from one detection to the next;
 * a pose with none near starts straight.
 */
export function trackBodies(
  previous: Body[],
  poses: Point[][],
  bending: number,
  dt: number
): Body[] {
  const unmatched = [...previous]
  return poses.map(pose => {
    const centre = bodyCentre(pose)
    const scale = bodyScale(pose)
    // Between two frames a person moves less than their own torso.
    let nearest = -1
    let distance = scale
    unmatched.forEach((body, i) => {
      const d = getDistance(body.centre, centre)
      if (d < distance) {
        nearest = i
        distance = d
      }
    })
    const match = nearest < 0 ? null : unmatched.splice(nearest, 1)[0]
    return {
      bones: match
        ? bendBones(match.bones, pose, bending, dt, scale)
        : straightBones(pose),
      centre,
      scale
    }
  })
}

export function drawBody(
  ctx: CanvasRenderingContext2D,
  body: Body,
  settings: SkeletonSettings,
  { project, scale }: Projector
) {
  const unit = (body.scale * scale) / 100
  const path = drawCurves(body.bones.map(bone => bone.map(project)))
  strokeNeon(ctx, path, {
    color: parseColor(settings.color),
    width: settings.width * unit,
    halo: settings.halo * unit,
    glow: settings.glow
  })
}
