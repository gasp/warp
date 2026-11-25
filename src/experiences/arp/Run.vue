<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import Projection from '../../components/Projection.vue'
import { useFrames } from '../../lib/frames'
import { getDistance, type Point } from '../../lib/geometry'
import { applyHomography } from '../../lib/homography'
import { easeTowards } from '../../lib/interpolations'
import { NOSE } from '../../lib/pose'
import { useRun } from '../../lib/run'
import { HEIGHT, HOME, drawFigure } from './figure'

// Canvas px per stage px: the beamer's warp can enlarge the stage.
const RESOLUTION = 2
// How long the circle takes to close most of the gap to the nose.
const FOLLOW = 0.25

// The figure fills the tape, at its ratio and at the Configure canvas's height.
const { stage, cameraToStage, poses, paneContainer } = useRun('Arp', HEIGHT)

const canvas = ref<HTMLCanvasElement | null>(null)

let context: CanvasRenderingContext2D | null = null
let centre: Point = {
  x: stage.value.width * HOME.x,
  y: stage.value.height * HOME.y
}
/** Latest nose, clamped to the stage. The circle eases towards it. */
let destination: Point | null = null

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n))

function draw() {
  if (!context) return
  const { width, height } = stage.value
  context.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0)
  context.clearRect(0, 0, width, height)
  drawFigure(context, width, height, centre, false)
}

// The circle is centred on the nose. With several people it stays on the
// nearest one, so it does not jump between them.
watch(poses, next => {
  const m = cameraToStage.value
  if (!m || next.length === 0) return
  const noses = next.map(pose => applyHomography(m, pose[NOSE]))
  const nose = noses.reduce((a, b) =>
    getDistance(a, centre) <= getDistance(b, centre) ? a : b
  )
  // Kept on the stage, as the mouse keeps it on the canvas in Configure.
  const { width, height } = stage.value
  destination = { x: clamp(nose.x, 0, width), y: clamp(nose.y, 0, height) }
})

useFrames(dt => {
  const target = destination
  if (!context || !target) return
  const left = getDistance(centre, target)
  if (left < 0.5) {
    if (left > 0) {
      centre = target
      draw()
    }
    return
  }
  centre = {
    x: easeTowards(centre.x, target.x, dt, FOLLOW),
    y: easeTowards(centre.y, target.y, dt, FOLLOW)
  }
  draw()
})

// Resizing the canvas clears it.
watch(
  () => [stage.value.width, stage.value.height],
  () => {
    const { width, height } = stage.value
    centre = { x: clamp(centre.x, 0, width), y: clamp(centre.y, 0, height) }
    if (destination) {
      destination = {
        x: clamp(destination.x, 0, width),
        y: clamp(destination.y, 0, height)
      }
    }
    draw()
  },
  { flush: 'post' }
)

onMounted(() => {
  context = canvas.value!.getContext('2d')
  draw()
})

onUnmounted(() => {
  context = null
})
</script>

<template>
  <Projection :width="stage.width" :height="stage.height">
    <canvas
      ref="canvas"
      :width="stage.width * RESOLUTION"
      :height="stage.height * RESOLUTION"
      :style="{ width: `${stage.width}px`, height: `${stage.height}px` }"
    />
    <template #overlay>
      <div ref="paneContainer" class="pane" />
    </template>
  </Projection>
</template>

<style scoped>
canvas {
  display: block;
  background-color: #888;
}

.pane {
  position: absolute;
  right: 20px;
  top: 20px;
  width: 280px;
}
</style>
