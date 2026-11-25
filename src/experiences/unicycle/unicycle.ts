import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { getDistance, type Point } from '../../lib/geometry'
import { easeTowards } from '../../lib/interpolations'
import { drawLines } from '../../lib/lines'
import { parseColor, strokeNeon } from '../../lib/neon'
import {
  LEFT_ANKLE,
  LEFT_FOOT_INDEX,
  LEFT_HEEL,
  RIGHT_ANKLE,
  RIGHT_FOOT_INDEX,
  RIGHT_HEEL,
  bodyCentre,
  bodyScale,
  hipCentre,
  midpoint
} from '../../lib/pose'
import type { Projector } from '../../lib/projector'

/** The Configure canvas. The Run tab's stage keeps its height. */
export const WIDTH = 800
export const HEIGHT = 600

export const SETTINGS_KEY = 'warp:unicycle'

/** Lengths are in % of the body scale, so the look holds at any distance. */
export const DEFAULTS = {
  radius: 45,
  /**
   * 0 leaves the body where it stands, the wheel hanging below its feet; 1
   * raises it until the wheel stands where the feet were.
   */
  lift: 1,
  spokes: 5,
  /** Thickness of the rim; the spokes are half as thick. */
  rim: 7,
  palette: 'thermal',
  /** What the wheel heats the cells it covers to: 0 cold, 1 white hot. */
  heat: 0.9,
  /**
   * Seconds a covered cell takes to heat most of the way; 0 at once. Above
   * 0, where the wheel lingers glows hotter than where it passes, though the
   * rise and spread then keep a thin rim from ever reaching `heat`.
   */
  warmup: 0,
  /** Seconds the heat takes to fade most of the way once the wheel left. */
  remanence: 1.5,
  /** Stage px per second the heat drifts up. */
  rise: 40,
  /** Diffusion, in stage px² per second: how fast the heat blurs out. */
  spread: 50,
  color: '#4dd2ff',
  frame: '#d8d8e0',
  width: 3,
  halo: 30,
  glow: 0.8
}
export type UnicycleSettings = typeof DEFAULTS

/** Down the seat post from the hips, as a share of the way to the hub. */
const SADDLE_DROP = 0.12
const SADDLE_LENGTH = 40
const PEDAL_LENGTH = 14
/** Seconds the rolling lags behind the hub, so the wheel turns smoothly. */
const ROLL_EASING = 0.12
const RIM_POINTS = 64

const FEET = [
  LEFT_ANKLE,
  RIGHT_ANKLE,
  LEFT_HEEL,
  RIGHT_HEEL,
  LEFT_FOOT_INDEX,
  RIGHT_FOOT_INDEX
]

export type Unicycle = {
  /** The pose, raised onto the saddle. */
  pose: Point[]
  /** Where the body's line widths are measured. */
  centre: Point
  /** Body scale of the pose, that lengths and widths are a share of. */
  scale: number
  hub: Point
  radius: number
  saddle: Point
}

export type Rider = Unicycle & {
  /** How far the wheel has turned, in radians, clockwise on screen. */
  angle: number
  /** The hub's x, eased: the wheel rolls by how far it moves. */
  rolled: number
}

const lerpPoint = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t
})

/**
 * `pose` riding a unicycle seen side on: the hub between the ankles, which
 * read as the feet on level cranks, and the saddle under the hips. With
 * `lift`, the whole body rises with the wheel, so that the wheel stands on
 * the floor, the lowest point of the feet.
 */
export function mountUnicycle(
  pose: Point[],
  { radius, lift }: Pick<UnicycleSettings, 'radius' | 'lift'>
): Unicycle {
  const scale = bodyScale(pose)
  const r = (Math.max(0, radius) * scale) / 100
  const feet = midpoint(pose[LEFT_ANKLE], pose[RIGHT_ANKLE])
  const floor = Math.max(...FEET.map(i => pose[i].y))
  const raise =
    Math.min(1, Math.max(0, lift)) * Math.max(0, r - (floor - feet.y))
  const raised = raise ? pose.map(({ x, y }) => ({ x, y: y - raise })) : pose
  const hub = { x: feet.x, y: feet.y - raise }
  return {
    pose: raised,
    centre: bodyCentre(raised),
    scale,
    hub,
    radius: r,
    saddle: lerpPoint(hipCentre(raised), hub, SADDLE_DROP)
  }
}

/**
 * The riders of `poses`. Each carries on the wheel of the nearest rider in
 * `previous`, since pose order is not kept from one detection to the next,
 * and turns it by how far its hub rolled in `dt` seconds; a pose with none
 * near starts a new wheel.
 */
export function trackRiders(
  previous: Rider[],
  poses: Point[][],
  settings: Pick<UnicycleSettings, 'radius' | 'lift'>,
  dt: number
): Rider[] {
  const unmatched = [...previous]
  return poses.map(pose => {
    const unicycle = mountUnicycle(pose, settings)
    // Between two frames a person moves less than their own torso.
    let nearest = -1
    let distance = unicycle.scale
    unmatched.forEach((rider, i) => {
      const d = getDistance(rider.hub, unicycle.hub)
      if (d < distance) {
        nearest = i
        distance = d
      }
    })
    if (nearest < 0) return { ...unicycle, angle: 0, rolled: unicycle.hub.x }
    const match = unmatched.splice(nearest, 1)[0]
    const rolled = easeTowards(match.rolled, unicycle.hub.x, dt, ROLL_EASING)
    const turn = unicycle.radius > 0 ? (rolled - match.rolled) / unicycle.radius : 0
    return { ...unicycle, angle: match.angle + turn, rolled }
  })
}

const around = (centre: Point, angle: number, distance: number): Point => ({
  x: centre.x + Math.cos(angle) * distance,
  y: centre.y + Math.sin(angle) * distance
})

/** The rim, closed, and the spokes, from the hub out, on the stage. */
export function wheelLines(
  { hub, radius, angle }: Rider,
  spokes: number
): { rim: Point[]; spokes: Point[][] } {
  const count = Math.max(0, Math.round(spokes))
  return {
    rim: Array.from({ length: RIM_POINTS + 1 }, (_, i) =>
      around(hub, angle + (2 * Math.PI * i) / RIM_POINTS, radius)
    ),
    spokes: Array.from({ length: count }, (_, i) => [
      hub,
      around(hub, angle + (2 * Math.PI * i) / count, radius)
    ])
  }
}

/**
 * Strokes the wheel in the context's current style, sized for the canvas:
 * the shape the wheel heats.
 */
export function strokeWheel(
  ctx: CanvasRenderingContext2D,
  rider: Rider,
  settings: UnicycleSettings,
  { project, scale }: Projector
) {
  const unit = (rider.scale * scale) / 100
  const { rim, spokes } = wheelLines(rider, settings.spokes)
  ctx.lineWidth = settings.rim * unit
  ctx.stroke(drawLines([rim.map(project)]))
  if (!spokes.length) return
  ctx.lineWidth = settings.rim * unit * 0.5
  ctx.stroke(drawLines(spokes.map(spoke => spoke.map(project))))
}

/** Seat post, saddle, cranks and pedals: everything but the wheel. */
export function frameLines({ pose, scale, hub, saddle }: Unicycle): Point[][] {
  const post = { x: hub.x - saddle.x, y: hub.y - saddle.y }
  const length = Math.hypot(post.x, post.y) || 1
  const across = { x: -post.y / length, y: post.x / length }
  const half = (SADDLE_LENGTH * scale) / 200
  const pedalHalf = (PEDAL_LENGTH * scale) / 200
  const pedals = [
    [LEFT_ANKLE, LEFT_FOOT_INDEX],
    [RIGHT_ANKLE, RIGHT_FOOT_INDEX]
  ].map(([ankle, toe]) => midpoint(pose[ankle], pose[toe]))
  return [
    [saddle, hub],
    [
      { x: saddle.x - across.x * half, y: saddle.y - across.y * half },
      { x: saddle.x + across.x * half, y: saddle.y + across.y * half }
    ],
    ...pedals.flatMap(pedal => [
      [hub, pedal],
      [
        { x: pedal.x - pedalHalf, y: pedal.y },
        { x: pedal.x + pedalHalf, y: pedal.y }
      ]
    ])
  ]
}

/** The frame, then the body over it, as neon lines. The wheel is the heat. */
export function drawRider(
  ctx: CanvasRenderingContext2D,
  rider: Rider,
  settings: UnicycleSettings,
  { project, scale }: Projector
) {
  const unit = (rider.scale * scale) / 100
  const style = (color: string) => ({
    color: parseColor(color),
    width: settings.width * unit,
    halo: settings.halo * unit,
    glow: settings.glow
  })
  const frame = frameLines(rider).map(line => line.map(project))
  strokeNeon(ctx, drawLines(frame), style(settings.frame))
  const bones = PoseLandmarker.POSE_CONNECTIONS.map(({ start, end }) => [
    project(rider.pose[start]),
    project(rider.pose[end])
  ])
  strokeNeon(ctx, drawLines(bones), style(settings.color))
}
