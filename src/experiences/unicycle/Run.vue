<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useFrames } from '../../lib/frames'
import { applyHomography } from '../../lib/homography'
import { persisted } from '../../lib/persisted'
import { canvasPixelRatio, homographyProjector } from '../../lib/projector'
import { useRun } from '../../lib/run'
import { FireLayer } from './fire'
import {
  DEFAULTS,
  HEIGHT,
  SETTINGS_KEY,
  strokeWheel,
  trackRiders,
  type Rider
} from './unicycle'

// Saved by the Configure tab.
const settings = persisted(SETTINGS_KEY, DEFAULTS)
const {
  viewport,
  poses,
  paneContainer,
  stage,
  cameraToStage,
  stageToViewport
} = useRun('Unicycle', HEIGHT)

const canvas = ref<HTMLCanvasElement | null>(null)
const canvasSize = computed(() => {
  const ratio = canvasPixelRatio()
  const { width, height } = viewport.value
  return {
    ratio,
    width: Math.round(width * ratio),
    height: Math.round(height * ratio)
  }
})

let context: CanvasRenderingContext2D | null = null
let fire: FireLayer | null = null
let riders: Rider[] = []

useFrames(dt => {
  const ctx = context
  if (!ctx || !fire) return
  const { ratio, width, height } = canvasSize.value
  ctx.clearRect(0, 0, width, height)
  const toStage = cameraToStage.value
  const toViewport = stageToViewport.value
  if (!toStage || !toViewport) {
    riders = []
    return
  }
  // The heat is laid over the whole canvas, in cells sized for the stage's
  // middle, so its flow reads the same in stage px as in Configure.
  const middle = { x: stage.value.width / 2, y: stage.value.height / 2 }
  fire.fit(width, height, homographyProjector(toViewport, middle, ratio).scale)

  const onStage = poses.value.map(pose =>
    pose.map(landmark => applyHomography(toStage, landmark))
  )
  riders = trackRiders(riders, onStage, settings, dt)
  const projectors = riders.map(rider =>
    homographyProjector(toViewport, rider.centre, ratio)
  )
  // Only the burning rim shows here: no rider, no spokes.
  const rimOnly = { ...settings, spokes: 0 }
  fire.update(dt, settings, stamp => {
    riders.forEach((rider, i) =>
      strokeWheel(stamp, rider, rimOnly, projectors[i])
    )
  })
  fire.draw(ctx, settings.palette)
})

onMounted(() => {
  context = canvas.value!.getContext('2d')
  fire = new FireLayer()
})

onUnmounted(() => {
  context = null
  fire = null
})
</script>

<template>
  <div class="stage">
    <canvas
      ref="canvas"
      :width="canvasSize.width"
      :height="canvasSize.height"
    />
    <div ref="paneContainer" class="pane" />
  </div>
</template>

<style scoped>
.stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #000;
}

canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.pane {
  position: absolute;
  right: 20px;
  top: 20px;
  width: 280px;
}
</style>
