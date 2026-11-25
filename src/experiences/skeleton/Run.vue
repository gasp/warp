<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useFrames } from '../../lib/frames'
import { applyHomography } from '../../lib/homography'
import { persisted } from '../../lib/persisted'
import { canvasPixelRatio, homographyProjector } from '../../lib/projector'
import { useRun } from '../../lib/run'
import {
  DEFAULTS,
  HEIGHT,
  SETTINGS_KEY,
  drawBody,
  trackBodies,
  type Body
} from './bones'

// Saved by the Configure tab.
const settings = persisted(SETTINGS_KEY, DEFAULTS)
const { viewport, poses, paneContainer, cameraToStage, stageToViewport } =
  useRun('Skeleton', HEIGHT)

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
let bodies: Body[] = []

useFrames(dt => {
  const ctx = context
  if (!ctx) return
  const { ratio, width, height } = canvasSize.value
  ctx.clearRect(0, 0, width, height)
  const toStage = cameraToStage.value
  const toViewport = stageToViewport.value
  if (!toStage || !toViewport) {
    bodies = []
    return
  }
  const onStage = poses.value.map(pose =>
    pose.map(landmark => applyHomography(toStage, landmark))
  )
  bodies = trackBodies(bodies, onStage, settings.bending, dt)
  for (const body of bodies) {
    drawBody(
      ctx,
      body,
      settings,
      homographyProjector(toViewport, body.centre, ratio)
    )
  }
})

onMounted(() => {
  context = canvas.value!.getContext('2d')
})

onUnmounted(() => {
  context = null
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
