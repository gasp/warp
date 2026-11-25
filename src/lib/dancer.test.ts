import { dancerPose } from './dancer'
import { bodyScale, hipCentre, LANDMARK_COUNT } from './pose'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const stage = { width: 800, height: 600 }

let smallest = Infinity
let largest = 0
for (let time = 0; time < 24; time += 0.05) {
  const pose = dancerPose(time, stage)
  check(
    pose.length === LANDMARK_COUNT,
    `${LANDMARK_COUNT} landmarks at ${time}s`
  )
  for (const [i, p] of pose.entries()) {
    check(
      Number.isFinite(p.x) && Number.isFinite(p.y),
      `landmark ${i} is a number at ${time}s`
    )
    check(
      p.x >= 0 && p.x <= stage.width && p.y >= 0 && p.y <= stage.height,
      `landmark ${i} stays on the stage at ${time}s: ${p.x}, ${p.y}`
    )
  }
  // Faces the viewer: the left side, odd landmarks, is on the right.
  check(pose[11].x > pose[12].x, `left shoulder on the right at ${time}s`)
  check(pose[23].x > pose[24].x, `left hip on the right at ${time}s`)
  check(pose[0].y < pose[11].y, `nose above the shoulders at ${time}s`)
  check(pose[23].y < pose[27].y, `hips above the ankles at ${time}s`)
  const scale = bodyScale(pose)
  smallest = Math.min(smallest, scale)
  largest = Math.max(largest, scale)
}
check(smallest > 0.15 * stage.height, `body is a fair size: ${smallest}`)
check(largest < smallest * 1.3, `body size holds: ${smallest} to ${largest}`)

const start = hipCentre(dancerPose(0, stage))
const later = hipCentre(dancerPose(3, stage))
check(Math.abs(later.x - start.x) > stage.width * 0.1, 'the dancer travels')

console.log('dancer: all checks passed')
