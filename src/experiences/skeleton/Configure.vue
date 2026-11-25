<script setup lang="ts">
import { Pane } from 'tweakpane'
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import { dancerPose } from '../../lib/dancer'
import { useFrames } from '../../lib/frames'
import { persisted } from '../../lib/persisted'
import { canvasPixelRatio, scaling } from '../../lib/projector'
import {
  DEFAULTS,
  HEIGHT,
  SETTINGS_KEY,
  WIDTH,
  drawBody,
  trackBodies,
  type Body
} from './bones'

const ratio = canvasPixelRatio()
const settings = persisted(SETTINGS_KEY, DEFAULTS)
// How the dancer is shown here only, so not saved with the settings.
const preview = reactive({ play: true, speed: 1 })

const canvas = ref<HTMLCanvasElement | null>(null)
const paneContainer = ref<HTMLElement | null>(null)

let context: CanvasRenderingContext2D | null = null
let pane: Pane | null = null
let bodies: Body[] = []
let time = 0

useFrames(dt => {
  const ctx = context
  if (!ctx) return
  if (preview.play) time += dt * preview.speed
  const pose = dancerPose(time, { width: WIDTH, height: HEIGHT })
  // The bones settle at the real pace, as in Run, even while paused.
  bodies = trackBodies(bodies, [pose], settings.bending, dt)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  for (const body of bodies) drawBody(ctx, body, settings, scaling(ratio))
})

function createPane(container: HTMLElement): Pane {
  const p = new Pane({ container, title: 'Skeleton' })
  p.addBinding(settings, 'color')
  p.addBinding(settings, 'width', {
    label: 'line width',
    min: 0.5,
    max: 12,
    step: 0.1
  })
  const halo = p.addFolder({ title: 'halo' })
  halo.addBinding(settings, 'halo', {
    label: 'size',
    min: 0,
    max: 100,
    step: 1
  })
  halo.addBinding(settings, 'glow', {
    label: 'intensity',
    min: 0,
    max: 1,
    step: 0.05
  })
  p.addBinding(settings, 'bending', { min: 0, max: 1, step: 0.01 })
  p.addButton({ title: 'reset' }).on('click', () => {
    Object.assign(settings, DEFAULTS)
    p.refresh()
  })
  const dancer = p.addFolder({ title: 'preview' })
  dancer.addBinding(preview, 'play')
  dancer.addBinding(preview, 'speed', { min: 0.1, max: 3, step: 0.1 })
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
