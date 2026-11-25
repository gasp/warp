import { dancerPose } from '../../lib/dancer'
import { getDistance, type Point } from '../../lib/geometry'
import {
  applyHomography,
  getHomography,
  rectQuad,
  type Quad
} from '../../lib/homography'
import { parseColor } from '../../lib/neon'
import { bodyScale, hipCentre, shoulderCentre } from '../../lib/pose'
import { DEFAULTS, hoopTrails, trailStops } from './hoops'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const stage = { width: 800, height: 600 }
const pose = dancerPose(2, stage)
const scale = bodyScale(pose)
const hips = hipCentre(pose)
const shoulders = shoulderCentre(pose)
const waist: Point = {
  x: hips.x + (shoulders.x - hips.x) * DEFAULTS.height,
  y: hips.y + (shoulders.y - hips.y) * DEFAULTS.height
}

const trails = hoopTrails(pose, 1.3, DEFAULTS)
check(trails.length === DEFAULTS.lines, 'one trail per line')
check(
  hoopTrails(pose, 0, { ...DEFAULTS, lines: 0 }).length === 1,
  'always at least one line'
)
check(
  trails[0].color.join() === parseColor(DEFAULTS.color).join(),
  'lowest line has the first colour'
)
check(
  trails[trails.length - 1].color.join() === parseColor(DEFAULTS.color2).join(),
  'highest line has the second colour'
)
check(
  trails[0].centre.y > trails[trails.length - 1].centre.y,
  'lines stack up the torso'
)

const reach =
  ((DEFAULTS.radius + DEFAULTS.spacing * (DEFAULTS.lines - 1)) * scale) / 100
for (const [i, { points, alphas }] of trails.entries()) {
  check(
    points.length === alphas.length,
    `trail ${i} has a brightness per point`
  )
  for (const p of points) {
    check(
      getDistance(p, waist) <= reach + 1e-6,
      `trail ${i} stays round the waist`
    )
  }
  check(
    alphas.every(a => a >= 0 && a <= 1),
    `trail ${i} brightness is 0 to 1`
  )
  check(alphas[0] === 0, `trail ${i} fades out at its tail`)
  check(
    alphas[alphas.length - 1] > alphas[Math.floor(alphas.length / 2)],
    `trail ${i} is brightest at its head`
  )
}

// A whole turn on an upright body, without tilt: the lower, near half is
// brighter than the half behind the body.
const upright = Array.from({ length: 33 }, () => ({ x: 400, y: 300 }))
upright[11] = { x: 440, y: 150 }
upright[12] = { x: 360, y: 150 }
upright[23] = { x: 420, y: 300 }
upright[24] = { x: 380, y: 300 }
const turn = { ...DEFAULTS, lines: 1, trail: 1, tilt: 0, back: 0.2, height: 0 }
const [ring] = hoopTrails(upright, 0.4, turn)
const depth = ring.points.map((p, k) => {
  const along = k / (ring.points.length - 1)
  return {
    below: p.y > 300,
    light: along > 0 ? ring.alphas[k] / along ** 1.5 : 0
  }
})
const front = depth.filter(d => d.below && d.light > 0)
const back = depth.filter(d => !d.below && d.light > 0)
check(
  front.length > 0 && back.length > 0,
  'a whole turn goes in front and behind'
)
check(
  Math.min(...front.map(d => d.light)) >
    Math.max(...back.map(d => d.light)) - 1e-9,
  'the near half is brighter than the far half'
)
check(
  Math.max(...back.map(d => d.light)) <= 0.6 + 1e-9 &&
    Math.min(...back.map(d => d.light)) >= 0.2 - 1e-9,
  'behind the body the brightness drops towards `back`'
)

// The tail stays behind the head whichever way the lines run.
for (const speed of [0.6, -0.6]) {
  const settings = { ...DEFAULTS, lines: 1, speed }
  const head = (time: number) => {
    const { points } = hoopTrails(pose, time, settings)[0]
    return points[points.length - 1]
  }
  const { points } = hoopTrails(pose, 1, settings)[0]
  const headBefore = head(0.98)
  const headAfter = head(1.02)
  const behindHead = points[points.length - 2]
  check(
    getDistance(headBefore, behindHead) < getDistance(headAfter, behindHead),
    `the tail follows the head at speed ${speed}`
  )
}

// The gradient lights each point of a trail with that point's brightness,
// for trails of any length, either way round, seen through a keystone.
const keystone: Quad = [
  { x: 300, y: 40 },
  { x: 700, y: 0 },
  { x: 1000, y: 600 },
  { x: 0, y: 640 }
]
const perspective = getHomography(rectQuad(800, 600), keystone)!
for (const trail of [0.1, 0.6, 1]) {
  for (const speed of [0.6, -0.6]) {
    for (const seen of ['flat', 'keystone']) {
      const project = (p: Point) =>
        seen === 'flat' ? p : applyHomography(perspective, p)
      const settings = { ...DEFAULTS, trail, speed }
      for (const line of hoopTrails(pose, 0.7, settings)) {
        const centre = project(line.centre)
        const points = line.points.map(project)
        const { start, stops } = trailStops(centre, points, line.alphas)
        const label = `trail ${trail}, speed ${speed}, ${seen}`
        check(
          stops.every(([offset]) => offset >= 0 && offset <= 1),
          `${label}: offsets are 0 to 1`
        )
        const inner = stops.slice(1, -1).map(([offset]) => offset)
        const rising = inner.every((o, k) => k === 0 || o >= inner[k - 1])
        const falling = inner.every((o, k) => k === 0 || o <= inner[k - 1])
        check(rising || falling, `${label}: offsets follow the trail`)
        const sorted = [...stops].sort((a, b) => a[0] - b[0])
        points.forEach((p, k) => {
          const turn =
            (Math.atan2(p.y - centre.y, p.x - centre.x) - start) / (2 * Math.PI)
          const at = turn - Math.floor(turn)
          const above = sorted.findIndex(([offset]) => offset >= at - 1e-9)
          const [o1, a1] = sorted[Math.max(0, above - 1)]
          const [o2, a2] = sorted[above]
          const alpha =
            o2 === o1 ? a2 : a1 + ((a2 - a1) * (at - o1)) / (o2 - o1)
          check(
            Math.abs(alpha - line.alphas[k]) < 1e-6 ||
              (trail === 1 && (k === 0 || k === points.length - 1)),
            `${label}: point ${k} lit at ${alpha}, wants ${line.alphas[k]}`
          )
        })
      }
    }
  }
}

console.log('hoops: all checks passed')
