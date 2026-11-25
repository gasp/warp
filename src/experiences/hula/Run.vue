<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useFrames } from '../../lib/frames'
import { applyHomography } from '../../lib/homography'
import { persisted } from '../../lib/persisted'
import { bodyCentre } from '../../lib/pose'
import { canvasPixelRatio, homographyProjector } from '../../lib/projector'
import { useRun } from '../../lib/run'
import { DEFAULTS, HEIGHT, SETTINGS_KEY, drawHoops } from './hoops'

// Saved by the Configure tab.
const settings = persisted(SETTINGS_KEY, DEFAULTS)
const { viewport, poses, paneContainer, cameraToStage, stageToViewport } =
  useRun('Hula hoop', HEIGHT)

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

useFrames((_, time) => {
  const ctx = context
  if (!ctx) return
  const { ratio, width, height } = canvasSize.value
  ctx.clearRect(0, 0, width, height)
  const toStage = cameraToStage.value
  const toViewport = stageToViewport.value
  if (!toStage || !toViewport) return
  for (const pose of poses.value) {
    const onStage = pose.map(landmark => applyHomography(toStage, landmark))
    const projector = homographyProjector(
      toViewport,
      bodyCentre(onStage),
      ratio
    )
    drawHoops(ctx, onStage, time, settings, projector)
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
