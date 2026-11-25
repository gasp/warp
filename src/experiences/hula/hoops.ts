import type { Point } from '../../lib/geometry'
import { drawCurves } from '../../lib/lines'
import {
  mixColors,
  parseColor,
  rgba,
  strokeNeon,
  type Rgb
} from '../../lib/neon'
import { bodyScale, hipCentre, shoulderCentre } from '../../lib/pose'
import type { Projector } from '../../lib/projector'

/** The Configure canvas. The Run tab's stage keeps its height. */
export const WIDTH = 800
export const HEIGHT = 600

export const SETTINGS_KEY = 'warp:hula'

/** Lengths are in % of the body scale, so the look holds at any distance. */
export const DEFAULTS = {
  lines: 3,
  /** Turns per second; below 0 the lines run the other way. */
  speed: 0.6,
  /** How much of a turn each line covers, head to tail. */
  trail: 0.6,
  /** Up the torso: 0 at the hips, 1 at the shoulders. */
  height: 0.2,
  spacing: 16,
  radius: 110,
  /** Depth of the ellipse over its width. */
  flatness: 0.22,
  /** Degrees the lines rock either way. */
  tilt: 12,
  width: 3,
  halo: 30,
  glow: 0.9,
  /** Brightness of the part behind the body. */
  back: 0.25,
  color: '#ff4d8d',
  color2: '#ffd24d'
}
export type HulaSettings = typeof DEFAULTS

/** Points per whole turn of a line. */
const SAMPLES_PER_TURN = 120
/** Rocks per second of each line's tilt. */
const WOBBLE = 0.23
/** Radians round its centre over which a trail's ends fade out. */
const MARGIN = 0.15

export type Trail = {
  color: Rgb
  /** The centre of the ellipse the trail runs on. */
  centre: Point
  /** From the end of the tail to the head. */
  points: Point[]
  /** Brightness at each point: fading along the tail, dimmer behind the body. */
  alphas: number[]
}

const rotate = ({ x, y }: Point, angle: number): Point => ({
  x: x * Math.cos(angle) - y * Math.sin(angle),
  y: x * Math.sin(angle) + y * Math.cos(angle)
})

/**
 * The lines running round the waist of `pose` at `time` seconds. Each one
 * follows a flat ellipse across the spine, as a hoop does seen from the
 * front: its lower half is the near one, in front of the body.
 */
export function hoopTrails(
  pose: Point[],
  time: number,
  settings: HulaSettings
): Trail[] {
  const hips = hipCentre(pose)
  const shoulders = shoulderCentre(pose)
  const spine = { x: shoulders.x - hips.x, y: shoulders.y - hips.y }
  const length = Math.hypot(spine.x, spine.y) || 1
  const up = { x: spine.x / length, y: spine.y / length }
  const across = { x: -up.y, y: up.x }
  const down = { x: -up.x, y: -up.y }

  const unit = bodyScale(pose) / 100
  const waist = {
    x: hips.x + spine.x * settings.height,
    y: hips.y + spine.y * settings.height
  }
  const major = settings.radius * unit
  const minor = major * settings.flatness
  const count = Math.max(1, Math.round(settings.lines))
  const direction = settings.speed < 0 ? -1 : 1
  const samples = Math.max(2, Math.ceil(settings.trail * SAMPLES_PER_TURN) + 1)
  const first = parseColor(settings.color)
  const last = parseColor(settings.color2)

  return Array.from({ length: count }, (_, i) => {
    const rise = (i - (count - 1) / 2) * settings.spacing * unit
    const centre = { x: waist.x + up.x * rise, y: waist.y + up.y * rise }
    // Slightly different speeds, so the lines drift apart and back together.
    const head =
      2 * Math.PI * (time * settings.speed * (1 + 0.12 * i) + i / count)
    const tilt =
      ((settings.tilt * Math.PI) / 180) *
      Math.sin(2 * Math.PI * WOBBLE * time + i * 2.1)
    const u = rotate(across, tilt)
    const v = rotate(down, tilt)

    const points: Point[] = []
    const alphas: number[] = []
    for (let k = 0; k < samples; k++) {
      const along = k / (samples - 1)
      const a = head - direction * 2 * Math.PI * settings.trail * (1 - along)
      const cos = Math.cos(a)
      const sin = Math.sin(a)
      points.push({
        x: centre.x + u.x * major * cos + v.x * minor * sin,
        y: centre.y + u.y * major * cos + v.y * minor * sin
      })
      const front = (1 + sin) / 2
      alphas.push(along ** 1.5 * (settings.back + (1 - settings.back) * front))
    }
    const color = count === 1 ? first : mixColors(first, last, i / (count - 1))
    return { color, centre, points, alphas }
  })
}

/**
 * The start angle and the stops, as offset and alpha, of a conic gradient
 * round `centre` that gives every point of a trail its brightness, so the
 * whole trail is one stroke. A trail winds round its centre once at most, so
 * the angle round it tells how far along the trail a pixel is.
 */
export function trailStops(centre: Point, points: Point[], alphas: number[]) {
  const angles = points.map(p => Math.atan2(p.y - centre.y, p.x - centre.x))
  for (let k = 1; k < angles.length; k++) {
    const turns = Math.round((angles[k - 1] - angles[k]) / (2 * Math.PI))
    angles[k] += turns * 2 * Math.PI
  }
  const first = Math.min(angles[0], angles[angles.length - 1])
  const sweep = Math.abs(angles[angles.length - 1] - angles[0])
  const margin = Math.min(MARGIN, (2 * Math.PI - sweep) / 2)
  const start = first - margin
  const offset = (angle: number) =>
    Math.min(1, Math.max(0, (angle - start) / (2 * Math.PI)))
  const stops: [number, number][] = [
    // Transparent past either end of the trail, where its caps spill over.
    [0, 0],
    ...angles.map((angle, k): [number, number] => [offset(angle), alphas[k]]),
    [offset(first + sweep + margin), 0]
  ]
  return { start, stops }
}

const fadeAlong =
  (
    ctx: CanvasRenderingContext2D,
    centre: Point,
    points: Point[],
    alphas: number[]
  ) =>
  (color: Rgb) => {
    const { start, stops } = trailStops(centre, points, alphas)
    const gradient = ctx.createConicGradient(start, centre.x, centre.y)
    for (const [offset, alpha] of stops) {
      gradient.addColorStop(offset, rgba(color, alpha))
    }
    return gradient
  }

export function drawHoops(
  ctx: CanvasRenderingContext2D,
  pose: Point[],
  time: number,
  settings: HulaSettings,
  { project, scale }: Projector
) {
  const unit = (bodyScale(pose) * scale) / 100
  for (const trail of hoopTrails(pose, time, settings)) {
    const points = trail.points.map(project)
    const centre = project(trail.centre)
    strokeNeon(
      ctx,
      drawCurves([points]),
      {
        color: trail.color,
        width: settings.width * unit,
        halo: settings.halo * unit,
        glow: settings.glow
      },
      fadeAlong(ctx, centre, points, trail.alphas)
    )
  }
}
