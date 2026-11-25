<script setup lang="ts">
import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { Pane } from 'tweakpane'
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import { dancerPose } from '../../lib/dancer'
import { useFrames } from '../../lib/frames'
import type { Point } from '../../lib/geometry'
import { persisted } from '../../lib/persisted'
import { canvasPixelRatio, scaling, type Projector } from '../../lib/projector'
import { DEFAULTS, HEIGHT, SETTINGS_KEY, WIDTH, drawHoops } from './hoops'

const ratio = canvasPixelRatio()
const settings = persisted(SETTINGS_KEY, DEFAULTS)
// How the dancer is shown here only, so not saved with the settings.
const preview = reactive({ play: true, speed: 1, body: true })

const canvas = ref<HTMLCanvasElement | null>(null)
const paneContainer = ref<HTMLElement | null>(null)

let context: CanvasRenderingContext2D | null = null
let pane: Pane | null = null
let dancerTime = 0

/** The dancer's bones, faint: only there to show where the waist is. */
function drawReference(
  ctx: CanvasRenderingContext2D,
  pose: Point[],
  { project, scale }: Projector
) {
  const path = new Path2D()
  for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
    const a = project(pose[start])
    const b = project(pose[end])
    path.moveTo(a.x, a.y)
    path.lineTo(b.x, b.y)
  }
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'
  ctx.lineWidth = 2 * scale
  ctx.lineCap = 'round'
  ctx.stroke(path)
  ctx.restore()
}

// Pausing stops the dancer only: the lines keep running, as they would
// round someone standing still.
useFrames((dt, time) => {
  const ctx = context
  if (!ctx) return
  if (preview.play) dancerTime += dt * preview.speed
  const pose = dancerPose(dancerTime, { width: WIDTH, height: HEIGHT })
  const projector = scaling(ratio)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  if (preview.body) drawReference(ctx, pose, projector)
  drawHoops(ctx, pose, time, settings, projector)
})

function createPane(container: HTMLElement): Pane {
  const p = new Pane({ container, title: 'Hula hoop' })
  p.addBinding(settings, 'lines', { min: 1, max: 8, step: 1 })
  p.addBinding(settings, 'speed', {
    label: 'turns / s',
    min: -3,
    max: 3,
    step: 0.05
  })
  p.addBinding(settings, 'trail', { min: 0.05, max: 1, step: 0.01 })

  const shape = p.addFolder({ title: 'shape' })
  shape.addBinding(settings, 'height', { min: -0.5, max: 1, step: 0.01 })
  shape.addBinding(settings, 'spacing', { min: 0, max: 60, step: 1 })
  shape.addBinding(settings, 'radius', { min: 20, max: 200, step: 1 })
  shape.addBinding(settings, 'flatness', { min: 0.02, max: 1, step: 0.01 })
  shape.addBinding(settings, 'tilt', { min: 0, max: 45, step: 1 })

  const neon = p.addFolder({ title: 'neon' })
  neon.addBinding(settings, 'color', { label: 'bottom color' })
  neon.addBinding(settings, 'color2', { label: 'top color' })
  neon.addBinding(settings, 'width', {
    label: 'line width',
    min: 0.5,
    max: 12,
    step: 0.1
  })
  neon.addBinding(settings, 'halo', { min: 0, max: 100, step: 1 })
  neon.addBinding(settings, 'glow', {
    label: 'intensity',
    min: 0,
    max: 1,
    step: 0.05
  })
  neon.addBinding(settings, 'back', {
    label: 'behind body',
    min: 0,
    max: 1,
    step: 0.05
  })

  p.addButton({ title: 'reset' }).on('click', () => {
    Object.assign(settings, DEFAULTS)
    p.refresh()
  })
  const dancer = p.addFolder({ title: 'preview' })
  dancer.addBinding(preview, 'play')
  dancer.addBinding(preview, 'speed', { min: 0.1, max: 3, step: 0.1 })
  dancer.addBinding(preview, 'body')
  return p
}

onMounted(() => {
  context = canvas.value!.getContext('2d')
  pane = createPane(paneContainer.value!)
})

onUnmounted(() => {
  context = null
  pane?.dispose()
  pane = null
})
</script>

<template>
  <canvas
    ref="canvas"
    :width="Math.round(WIDTH * ratio)"
    :height="Math.round(HEIGHT * ratio)"
    :style="{ width: `${WIDTH}px`, height: `${HEIGHT}px` }"
  />
  <div ref="paneContainer" class="pane" />
</template>

<style scoped>
canvas {
  display: block;
  margin: 0 auto;
  background-color: #000;
}

.pane {
  position: fixed;
  top: 20px;
  right: 20px;
  width: 300px;
}
</style>
