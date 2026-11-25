<script setup lang="ts">
import { Pane } from 'tweakpane'
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import { dancerPose } from '../../lib/dancer'
import { useFrames } from '../../lib/frames'
import { persisted } from '../../lib/persisted'
import { canvasPixelRatio, scaling } from '../../lib/projector'
import { FireLayer } from './fire'
import { PALETTES } from './heat'
import {
  DEFAULTS,
  HEIGHT,
  SETTINGS_KEY,
  WIDTH,
  drawRider,
  strokeWheel,
  trackRiders,
  type Rider
} from './unicycle'

const ratio = canvasPixelRatio()
const settings = persisted(SETTINGS_KEY, DEFAULTS)
// How the dancer is shown here only, so not saved with the settings.
const preview = reactive({ play: true, speed: 1, rider: true })

const canvas = ref<HTMLCanvasElement | null>(null)
const paneContainer = ref<HTMLElement | null>(null)

let context: CanvasRenderingContext2D | null = null
let fire: FireLayer | null = null
let pane: Pane | null = null
let riders: Rider[] = []
let dancerTime = 0

// Pausing stops the dancer only: the heat keeps fading and rising.
useFrames(dt => {
  const ctx = context
  if (!ctx || !fire) return
  if (preview.play) dancerTime += dt * preview.speed
  const pose = dancerPose(dancerTime, { width: WIDTH, height: HEIGHT })
  riders = trackRiders(riders, [pose], settings, dt)
  const projector = scaling(ratio)
  const { width, height } = ctx.canvas
  fire.fit(width, height, ratio)
  fire.update(dt, settings, stamp => {
    for (const rider of riders) strokeWheel(stamp, rider, settings, projector)
  })
  ctx.clearRect(0, 0, width, height)
  fire.draw(ctx, settings.palette)
  if (!preview.rider) return
  for (const rider of riders) drawRider(ctx, rider, settings, projector)
})

function createPane(container: HTMLElement): Pane {
  const p = new Pane({ container, title: 'Unicycle' })

  const wheel = p.addFolder({ title: 'wheel' })
  wheel.addBinding(settings, 'radius', { min: 15, max: 100, step: 1 })
  wheel.addBinding(settings, 'lift', { min: 0, max: 1, step: 0.01 })
  wheel.addBinding(settings, 'spokes', {
    label: 'spokes (preview)',
    min: 0,
    max: 12,
    step: 1
  })
  wheel.addBinding(settings, 'rim', { min: 1, max: 25, step: 0.5 })

  const heat = p.addFolder({ title: 'fire' })
  heat.addBinding(settings, 'palette', {
    options: Object.fromEntries(Object.keys(PALETTES).map(name => [name, name]))
  })
  heat.addBinding(settings, 'heat', { min: 0, max: 1, step: 0.01 })
  heat.addBinding(settings, 'warmup', {
    label: 'warm-up (s)',
    min: 0,
    max: 3,
    step: 0.05
  })
  heat.addBinding(settings, 'remanence', {
    label: 'remanence (s)',
    min: 0.05,
    max: 10,
    step: 0.05
  })
  heat.addBinding(settings, 'rise', { min: 0, max: 200, step: 1 })
  heat.addBinding(settings, 'spread', { min: 0, max: 400, step: 5 })

  const rider = p.addFolder({ title: 'rider' })
  rider.addBinding(settings, 'color', { label: 'body color' })
  rider.addBinding(settings, 'frame', { label: 'frame color' })
  rider.addBinding(settings, 'width', {
    label: 'line width',
    min: 0.5,
    max: 12,
    step: 0.1
  })
  rider.addBinding(settings, 'halo', { min: 0, max: 100, step: 1 })
  rider.addBinding(settings, 'glow', {
    label: 'intensity',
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
  dancer.addBinding(preview, 'rider')
  return p
}

onMounted(() => {
  context = canvas.value!.getContext('2d')
  fire = new FireLayer()
  pane = createPane(paneContainer.value!)
})

onUnmounted(() => {
  context = null
  fire = null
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
