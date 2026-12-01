<script setup lang="ts">
import { PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import { computed, ref, watchEffect } from 'vue'
import { pointingHand } from '../lib/calibration'
import type { Point } from '../lib/geometry'
import type { Quad } from '../lib/homography'
import type { CalibrationMethod } from '../lib/use-calibration'

/** In the overlay's own units; it scales to the width it is given. */
const WIDTH = 280

/**
 * What the camera itself sees during an auto-calibration, in its own frame.
 * Nothing goes through the camera placement being measured: drawn on the
 * wall through a wrong placement, it would send the hand to the wrong place.
 */
const { stream, method, pose, markers, captured } = defineProps<{
  stream: MediaStream | null
  method: CalibrationMethod
  /** The first pose the camera sees, normalized to its frame. */
  pose: NormalizedLandmark[] | undefined
  /** Markers: the ones read in the last scan, normalized to the frame. */
  markers: Quad[]
  /** Touch: where the hand was seen on each dot captured so far. */
  captured: Point[]
}>()

const video = ref<HTMLVideoElement | null>(null)
const aspect = ref(4 / 3)

watchEffect(
  () => {
    if (video.value) video.value.srcObject = stream
  },
  { flush: 'post' }
)

function updateAspect() {
  const { videoWidth, videoHeight } = video.value ?? {}
  if (videoWidth && videoHeight) aspect.value = videoWidth / videoHeight
}

const height = computed(() => Math.round(WIDTH / aspect.value))
const toView = (p: Point) => ({ x: p.x * WIDTH, y: p.y * height.value })

const skeleton = computed(() => {
  if (method !== 'touch' || !pose) return null
  const joints = pose.map(toView)
  const bones = PoseLandmarker.POSE_CONNECTIONS.map(({ start, end }) => {
    const a = joints[start]
    const b = joints[end]
    return `M${a.x} ${a.y}L${b.x} ${b.y}`
  }).join('')
  const hand = pointingHand(pose)
  return { joints, bones, pointer: hand && toView(hand) }
})

const markerOutlines = computed(() =>
  method === 'markers'
    ? markers
        .map(quad => `M${quad.map(toView).map(p => `${p.x} ${p.y}`).join('L')}Z`)
        .join('')
    : ''
)

const capturedDots = computed(() =>
  method === 'touch' ? captured.map(toView) : []
)

const caption = computed(() => {
  if (method === 'markers') {
    const n = markers.length
    return n ? `${n} marker${n > 1 ? 's' : ''} read` : 'no marker read'
  }
  return skeleton.value?.pointer ? 'pointing' : 'reach out a hand'
})
</script>

<template>
  <div
    class="preview"
    :class="{ blurred: method === 'markers' }"
    :style="{ aspectRatio: `${WIDTH} / ${height}` }"
  >
    <video
      ref="video"
      autoplay
      playsinline
      muted
      @loadedmetadata="updateAspect"
      @resize="updateAspect"
    />
    <svg :viewBox="`0 0 ${WIDTH} ${height}`">
      <path v-if="markerOutlines" class="marker" :d="markerOutlines" />
      <template v-if="skeleton">
        <path class="bones" :d="skeleton.bones" />
        <circle
          v-for="(joint, i) in skeleton.joints"
          :key="i"
          class="joint"
          :cx="joint.x"
          :cy="joint.y"
          r="3"
        />
        <circle
          v-if="skeleton.pointer"
          class="pointer"
          :cx="skeleton.pointer.x"
          :cy="skeleton.pointer.y"
          r="14"
        />
      </template>
      <g
        v-for="(dot, i) in capturedDots"
        :key="i"
        class="captured"
        :transform="`translate(${dot.x} ${dot.y})`"
      >
        <circle r="9" />
        <text y="4">{{ i + 1 }}</text>
      </g>
    </svg>
    <span>{{ caption }}</span>
  </div>
</template>

<style scoped>
.preview {
  position: relative;
  margin: 4px 4px 0;
  overflow: hidden;
  pointer-events: none;
  border-radius: 2px;
  background: #000;
}

video,
svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

video {
  object-fit: fill;
  opacity: 0.35;
}

/*
 * The pane is projected with the markers: a sharp preview would put small
 * copies of them on the wall, for the camera to read as false matches.
 */
.blurred video {
  filter: blur(8px);
}

.marker {
  fill: rgb(46 230 214 / 0.35);
  stroke: #2ee6d6;
  stroke-width: 2;
}

.bones {
  fill: none;
  stroke: #ff4d8d;
  stroke-width: 3;
  stroke-linecap: round;
}

.joint {
  fill: #fff;
}

.pointer {
  fill: none;
  stroke: #2ee6d6;
  stroke-width: 4;
}

.captured circle {
  fill: #2ee6d6;
}

.captured text {
  fill: #000;
  font: 600 11px sans-serif;
  text-anchor: middle;
}

span {
  position: absolute;
  left: 6px;
  bottom: 4px;
  color: #fff;
  font: 600 11px sans-serif;
  text-shadow: 0 0 4px #000;
}
</style>
