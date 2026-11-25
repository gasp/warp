import { onMounted, onUnmounted } from 'vue'

/** Longest step handed to `draw`, so a hidden tab does not jump on return. */
const MAX_STEP = 0.1

/**
 * Calls `draw` on every frame while the calling component is mounted, with
 * the seconds since the previous frame and the current time in seconds.
 */
export function useFrames(draw: (dt: number, time: number) => void) {
  let frame = 0
  let last = 0

  function loop(now: number) {
    frame = requestAnimationFrame(loop)
    const dt = last ? Math.min((now - last) / 1000, MAX_STEP) : 0
    last = now
    draw(dt, now / 1000)
  }

  onMounted(() => {
    frame = requestAnimationFrame(loop)
  })

  onUnmounted(() => {
    cancelAnimationFrame(frame)
    frame = 0
  })
}
