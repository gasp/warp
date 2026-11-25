import { easeTowards, whichSegment } from './interpolations'

console.assert(
  whichSegment(3, [1, 1, 1]).join('') === [1, 1, 1].join(''),
  'failed to resole linear case'
)

console.assert(
  whichSegment(6, [1, 1, 1]).join('') === [2, 2, 2].join(''),
  'failed to resole linear case with ratio 2'
)

console.assert(
  whichSegment(6, [1, 2, 3]).join('') === [1, 2, 3].join(''),
  'failed to resole simple case'
)

console.assert(
  whichSegment(12, [1, 2, 3]).join('') === [2, 4, 6].join(''),
  'failed to resole simple case with ratio 2'
)

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

check(easeTowards(0, 100, 0, 0.25) === 0, 'no time, no move')
check(easeTowards(0, 100, 1, 0) === 100, 'no easing, arrives at once')
const step = easeTowards(0, 100, 0.1, 0.25)
check(step > 0 && step < 100, 'a step closes part of the gap')
check(
  near(
    easeTowards(easeTowards(0, 100, 0.05, 0.25), 100, 0.05, 0.25),
    easeTowards(0, 100, 0.1, 0.25)
  ),
  'two half steps match one step'
)
let at = 0
for (let i = 0; i < 5; i++) at = easeTowards(at, 100, 0.05, 0.25)
check(at < 100, 'it never passes the destination')
