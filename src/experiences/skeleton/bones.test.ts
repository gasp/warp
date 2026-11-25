import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { dancerPose } from '../../lib/dancer'
import { getDistance, type Point } from '../../lib/geometry'
import { bodyScale } from '../../lib/pose'
import { bendBones, straightBones, trackBodies, type Bone } from './bones'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const near = (a: Point, b: Point, epsilon = 1e-6) => getDistance(a, b) < epsilon

const stage = { width: 800, height: 600 }
const moved = (pose: Point[], dx: number) =>
  pose.map(p => ({ x: p.x + dx, y: p.y }))

/** Furthest any point of the bone is from the segment between its ends. */
function bend(bone: Bone): number {
  const a = bone[0]
  const b = bone[bone.length - 1]
  const length = getDistance(a, b)
  return Math.max(
    ...bone.map(
      p =>
        Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length
    )
  )
}

const pose = dancerPose(1, stage)
const straight = straightBones(pose)
check(
  straight.length === PoseLandmarker.POSE_CONNECTIONS.length,
  'one bone per connection'
)
PoseLandmarker.POSE_CONNECTIONS.forEach(({ start, end }, i) => {
  const bone = straight[i]
  check(near(bone[0], pose[start]), `bone ${i} starts on its joint`)
  check(near(bone[bone.length - 1], pose[end]), `bone ${i} ends on its joint`)
  check(bend(bone) < 1e-6, `bone ${i} is straight`)
})

const scale = bodyScale(pose)
const next = moved(pose, 40)
const nextStraight = straightBones(next)
const middle = Math.floor(straight[0].length / 2)
const boneOf = (start: number, end: number) =>
  PoseLandmarker.POSE_CONNECTIONS.findIndex(
    c => c.start === start && c.end === end
  )
const upperArm = boneOf(11, 13)
const face = boneOf(0, 1)

const rigid = bendBones(straight, next, 0, 1 / 60, scale)
rigid.forEach((bone, i) =>
  bone.forEach((p, j) =>
    check(near(p, nextStraight[i][j]), `bending 0 keeps bone ${i} rigid`)
  )
)

const bent = bendBones(straight, next, 0.5, 1 / 60, scale)
const lags = bent.map((bone, i) => nextStraight[i][middle].x - bone[middle].x)
bent.forEach((bone, i) => {
  check(near(bone[0], nextStraight[i][0]), `bone ${i} start follows its joint`)
  check(
    near(bone[bone.length - 1], nextStraight[i][bone.length - 1]),
    `bone ${i} end follows its joint`
  )
  check(
    lags[i] >= 0 && lags[i] < 40,
    `bone ${i} middle lags behind: ${lags[i]}`
  )
  const quarterLag = nextStraight[i][2].x - bone[2].x
  check(quarterLag <= lags[i], `bone ${i} lags most in the middle`)
})
check(lags[upperArm] > 10, `a long bone bends: ${lags[upperArm]}`)
check(
  lags[face] < lags[upperArm] / 10,
  `a face bone bends far less: ${lags[face]} vs ${lags[upperArm]}`
)

const paused = bendBones(straight, next, 0.5, 0, scale)
check(
  near(paused[upperArm][middle], straight[upperArm][middle]),
  'no time, no easing in between the ends'
)

let settling = bent
for (let frame = 0; frame < 300; frame++) {
  settling = bendBones(settling, next, 0.5, 1 / 60, scale)
}
settling.forEach((bone, i) =>
  check(bend(bone) < 1e-3, `bone ${i} straightens back once still`)
)

// Two people whose poses come back in swapped order keep their own bones.
const left = moved(pose, -250)
const right = moved(pose, 250)
const first = trackBodies([], [left, right], 0.5, 1 / 60)
check(first.length === 2, 'one body per pose')
check(
  first.every(body => body.bones.every(bone => bend(bone) < 1e-6)),
  'new bodies start straight'
)
const swapped = trackBodies(
  first,
  [moved(right, 10), moved(left, 10)],
  0.5,
  1 / 60
)
const [nowRight, nowLeft] = swapped
check(
  nowRight.bones[0][middle].x > nowLeft.bones[0][middle].x,
  'bodies keep their own bones when pose order swaps'
)
check(
  Math.abs(nowRight.bones[0][middle].x - first[1].bones[0][middle].x) < 10,
  'the matched body eases from its own position'
)

const far = trackBodies(first, [moved(pose, 2000)], 0.5, 1 / 60)
check(
  far[0].bones.every(bone => bend(bone) < 1e-6),
  'a pose far from every body starts straight'
)

console.log('bones: all checks passed')
