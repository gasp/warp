import { dancerPose } from '../../lib/dancer'
import { getDistance, type Point } from '../../lib/geometry'
import {
  LEFT_ANKLE,
  LEFT_HIP,
  RIGHT_ANKLE,
  RIGHT_HIP,
  bodyScale
} from '../../lib/pose'
import {
  DEFAULTS,
  frameLines,
  mountUnicycle,
  trackRiders,
  wheelLines,
  type Rider
} from './unicycle'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const close = (a: number, b: number, epsilon = 1e-6) =>
  Math.abs(a - b) < epsilon
const stage = { width: 800, height: 600 }
const moved = (pose: Point[], dx: number) =>
  pose.map(p => ({ x: p.x + dx, y: p.y }))
const lowest = (pose: Point[]) => Math.max(...pose.slice(27).map(p => p.y))

for (const time of [0, 1.7, 4.2, 9]) {
  const pose = dancerPose(time, stage)
  const scale = bodyScale(pose)
  const radius = (DEFAULTS.radius * scale) / 100

  // Lifted all the way, the wheel stands where the feet stood and the whole
  // body rises with it, unbent.
  const on = mountUnicycle(pose, { radius: DEFAULTS.radius, lift: 1 })
  check(close(on.radius, radius), `${time}: radius is a share of the body`)
  check(
    close(on.hub.y + on.radius, lowest(pose)),
    `${time}: the wheel stands on the floor`
  )
  const raise = pose[0].y - on.pose[0].y
  check(raise > 0, `${time}: the body rises onto the saddle`)
  check(
    on.pose.every(
      (p, i) => close(p.x, pose[i].x) && close(pose[i].y - p.y, raise)
    ),
    `${time}: the body rises in one piece`
  )
  const ankles = [on.pose[LEFT_ANKLE], on.pose[RIGHT_ANKLE]]
  check(
    close(on.hub.x, (ankles[0].x + ankles[1].x) / 2) &&
      close(on.hub.y, (ankles[0].y + ankles[1].y) / 2),
    `${time}: the hub is between the feet`
  )
  const hipsY = (on.pose[LEFT_HIP].y + on.pose[RIGHT_HIP].y) / 2
  check(
    on.saddle.y > hipsY && on.saddle.y < on.hub.y,
    `${time}: the saddle is under the hips, above the hub`
  )

  // Not lifted, the body stays and the wheel hangs below the feet.
  const off = mountUnicycle(pose, { radius: DEFAULTS.radius, lift: 0 })
  check(off.pose === pose, `${time}: without lift the body stays`)
  check(
    off.hub.y + off.radius > lowest(pose),
    `${time}: without lift the wheel goes below the floor`
  )
  const half = mountUnicycle(pose, { radius: DEFAULTS.radius, lift: 0.5 })
  check(
    close(half.hub.y, (on.hub.y + off.hub.y) / 2),
    `${time}: half lift raises half way`
  )

  // A wheel smaller than the feet are tall needs no lift.
  const small = mountUnicycle(pose, { radius: 1, lift: 1 })
  check(small.pose === pose, `${time}: a small wheel lifts nothing`)

  // The frame: post from saddle to hub, saddle, then a crank and a pedal
  // per foot, all from the hub.
  const frame = frameLines(on)
  check(frame.length === 6, `${time}: post, saddle, two cranks, two pedals`)
  check(
    getDistance(frame[0][0], on.saddle) < 1e-9 &&
      getDistance(frame[0][1], on.hub) < 1e-9,
    `${time}: the post runs from saddle to hub`
  )
  check(
    getDistance(frame[2][0], on.hub) < 1e-9 &&
      getDistance(frame[4][0], on.hub) < 1e-9,
    `${time}: the cranks start at the hub`
  )
}

// The wheel: a closed rim round the hub and evenly spread spokes.
{
  const rider: Rider = {
    ...mountUnicycle(dancerPose(0, stage), DEFAULTS),
    angle: 0.3,
    rolled: 0
  }
  const { rim, spokes } = wheelLines(rider, 5)
  check(
    rim.every(p => close(getDistance(p, rider.hub), rider.radius)),
    'the rim is round the hub'
  )
  check(
    getDistance(rim[0], rim[rim.length - 1]) < 1e-9,
    'the rim is closed'
  )
  check(spokes.length === 5, 'one line per spoke')
  check(
    close(
      Math.atan2(spokes[0][1].y - rider.hub.y, spokes[0][1].x - rider.hub.x),
      0.3
    ),
    'the spokes turn with the wheel'
  )
  check(wheelLines(rider, 0).spokes.length === 0, 'no spokes')
}

// Rolling: moving right turns the wheel clockwise on screen, left the other
// way, and over time by the distance over the radius, as without slipping.
{
  const pose = dancerPose(3, stage)
  for (const dx of [60, -60]) {
    let riders = trackRiders([], [pose], DEFAULTS, 0)
    check(riders[0].angle === 0, 'a new wheel starts unturned')
    const target = moved(pose, dx)
    for (let i = 0; i < 120; i++) {
      riders = trackRiders(riders, [target], DEFAULTS, 1 / 60)
    }
    const [rider] = riders
    check(
      Math.sign(rider.angle) === Math.sign(dx),
      `moving ${dx} turns the wheel ${dx > 0 ? 'clockwise' : 'anticlockwise'}`
    )
    check(
      close(rider.angle, dx / rider.radius, 1e-3),
      `moving ${dx} turns the wheel by the distance over the radius`
    )
    const after = trackRiders(riders, [target], DEFAULTS, 1 / 60)[0]
    check(
      close(after.angle, rider.angle, 1e-3),
      'standing still keeps the wheel still'
    )
  }
}

// Two riders keep their own wheels when the poses come in the other order;
// a pose far from both starts a new one.
{
  const a = dancerPose(0, stage)
  const b = moved(a, 300)
  let riders = trackRiders([], [a, b], DEFAULTS, 0)
  for (let i = 0; i < 30; i++) {
    riders = trackRiders(riders, [moved(a, i), moved(b, -i)], DEFAULTS, 1 / 60)
  }
  const [turnedA, turnedB] = riders.map(r => r.angle)
  check(turnedA > 0 && turnedB < 0, 'each wheel turns its own way')
  const swapped = trackRiders(
    riders,
    [moved(b, -29), moved(a, 29)],
    DEFAULTS,
    1 / 60
  )
  check(
    close(swapped[0].angle, turnedB, 0.05) &&
      close(swapped[1].angle, turnedA, 0.05),
    'riders follow their poses, not their order'
  )
  const far = trackRiders(riders, [moved(a, 2000)], DEFAULTS, 1 / 60)
  check(far[0].angle === 0, 'a pose far from every rider gets a new wheel')
}

console.log('unicycle: all checks passed')
