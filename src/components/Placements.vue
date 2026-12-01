<script setup lang="ts">
import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { Pane, type ListInputBindingApi } from 'tweakpane'
import {
  computed,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
  watchEffect
} from 'vue'
import { pointingHand } from '../lib/calibration'
import { addCameraButton, devices, useCamera } from '../lib/camera'
import { cameraPlacement, tapeCorners } from '../lib/camera-placement'
import type { Point } from '../lib/geometry'
import {
  applyHomography,
  composeHomographies,
  isConvexQuad,
  toCssMatrix3d,
  type Quad
} from '../lib/homography'
import {
  cameraToViewport,
  isProjectable,
  mapQuad,
  scaleQuad,
  viewportToWall,
  wallToViewport
} from '../lib/mapping'
import { MARKER_MODULES, markerCells } from '../lib/markers'
import { persisted } from '../lib/persisted'
import { RATIOS, fitCorners, projection, useViewport } from '../lib/projection'
import { useCalibration, type CalibrationMethod } from '../lib/use-calibration'
import Projection from './Projection.vue'

const PATTERN_HEIGHT = 900
const FEED_SIZE = 1000
// With object-fit: fill, the FEED_SIZE box shows exactly the camera frame.
const FEED_TO_FRAME = [1 / FEED_SIZE, 0, 0, 0, 1 / FEED_SIZE, 0, 0, 0, 1]
/** Height of the touch calibration's camera view, of the viewport's shorter side. */
const INSET_HEIGHT = 0.3
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }
}

type Mode = 'beamer' | 'camera'

const viewport = useViewport()
const tracking = useCamera()
const { stream, poses } = tracking
const ui = reactive({ mode: 'beamer' as Mode, corner: 0 })
const cameraView = persisted('warp:placements-view', {
  video: true,
  opacity: 0.5,
  skeleton: true
})
const paneContainer = ref<HTMLElement | null>(null)
const feed = ref<HTMLVideoElement | null>(null)
const insetFeed = ref<HTMLVideoElement | null>(null)
// Width over height of the camera frame, once the camera reports it.
const frameAspect = ref(4 / 3)
const updateFrameAspect = () => {
  const { videoWidth, videoHeight } = tracking.video
  if (videoWidth && videoHeight) frameAspect.value = videoWidth / videoHeight
}
let pane: Pane | null = null

const tapePx = computed(() => scaleQuad(projection.corners, viewport.value))
const toViewport = computed(() => wallToViewport(tapePx.value))
const toWall = computed(() => viewportToWall(tapePx.value))

const cameraPx = computed(() => {
  const m = toViewport.value
  const { corners } = cameraPlacement
  return m && corners.every(c => isProjectable(m, c))
    ? mapQuad(m, corners)
    : null
})

const frameToViewport = computed(() =>
  cameraPx.value ? cameraToViewport(cameraPlacement, tapePx.value) : null
)

const activeCorners = computed(() =>
  ui.mode === 'beamer' ? tapePx.value : cameraPx.value
)

const calibration = useCalibration({ tracking, viewport, toWall, toViewport })

// In modules: the tile is the black square plus one white module all around.
const markerShapes = computed(() =>
  calibration.tiles.value.map(tile => ({
    ...tile,
    cells: markerCells(tile.id)
      .map(({ x, y }) => `M${x + 1} ${y + 1}h1v1h-1z`)
      .join('')
  }))
)

// The active quad comes last so its handles are drawn on top.
const quads = computed(() => {
  const beamerQuad = { mode: 'beamer' as const, corners: tapePx.value }
  const cameraQuad = { mode: 'camera' as const, corners: cameraPx.value }
  return ui.mode === 'beamer'
    ? [cameraQuad, beamerQuad]
    : [beamerQuad, cameraQuad]
})

// Square cells and a circle only look right on the wall once the corners and
// the ratio match the tape.
const pattern = computed(() => {
  const { w, h } = RATIOS.find(r => r.label === projection.ratio)!
  const width = (PATTERN_HEIGHT * w) / h
  const height = PATTERN_HEIGHT
  const perUnit = Math.max(1, Math.round(8 / Math.max(w, h)))
  const cell = height / (h * perUnit)
  let grid = ''
  for (let x = cell; x < width - 1; x += cell) grid += `M${x} 0V${height}`
  for (let y = cell; y < height - 1; y += cell) grid += `M0 ${y}H${width}`
  return { width, height, grid }
})

const feedTransform = computed(() => {
  const m = frameToViewport.value
  return m && toCssMatrix3d(composeHomographies(FEED_TO_FRAME, m))
})

// Only the crop between the handles is shown: with a zoom, the rest of the
// frame is still mapped (its poses count) but stays out of the way.
const feedClip = computed(
  () => `inset(${Math.max(0, 50 - 50 / cameraPlacement.zoom)}%)`
)

const skeleton = computed(() => {
  const m = frameToViewport.value
  const pose = poses.value[0]
  if (!m || !pose) return null
  // With a zoom, the frame reaches past the crop and may cross the horizon.
  const centre = { x: 0.5, y: 0.5 }
  const points = pose.map(landmark =>
    isProjectable(m, landmark, centre) ? applyHomography(m, landmark) : null
  )
  const bones = PoseLandmarker.POSE_CONNECTIONS.map(({ start, end }) => {
    const a = points[start]
    const b = points[end]
    return a && b ? `M${a.x} ${a.y}L${b.x} ${b.y}` : ''
  }).join('')
  return { points: points.filter(p => p !== null), bones }
})

watchEffect(
  () => {
    if (feed.value) feed.value.srcObject = stream.value
    if (insetFeed.value) insetFeed.value.srcObject = stream.value
  },
  { flush: 'post' }
)

/**
 * Touch calibration: the camera's own view of the body, centred on the tape
 * between the dots. It shows whether a hand is seen as pointing, without
 * going through the camera placement that is being measured, which would
 * send the hand to the wrong place whenever that placement is off.
 */
const touchInset = computed(() => {
  if (calibration.state.method !== 'touch') return null
  const { width: vw, height: vh } = viewport.value
  const height = Math.round(Math.min(vw, vh) * INSET_HEIGHT)
  const width = Math.round(height * frameAspect.value)
  const view = toViewport.value
  const tapeCentre = { x: 0.5, y: 0.5 }
  const centre =
    view && isProjectable(view, tapeCentre)
      ? applyHomography(view, tapeCentre)
      : { x: vw / 2, y: vh / 2 }
  const left = Math.min(Math.max(0, centre.x - width / 2), vw - width)
  const top = Math.min(Math.max(0, centre.y - height / 2), vh - height)

  const pose = poses.value[0]
  const scale = (p: Point) => ({ x: p.x * width, y: p.y * height })
  const points = pose?.map(scale) ?? []
  const bones = pose
    ? PoseLandmarker.POSE_CONNECTIONS.map(({ start, end }) => {
        const a = points[start]
        const b = points[end]
        return `M${a.x} ${a.y}L${b.x} ${b.y}`
      }).join('')
    : ''
  const hand = pose && pointingHand(pose)
  return {
    left,
    top,
    width,
    height,
    points,
    bones,
    pointer: hand ? scale(hand) : null
  }
})

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

function moveCorner(index: number, to: Point) {
  if (ui.mode === 'beamer') moveBeamerCorner(index, to)
  else moveCameraCorner(index, to)
}

function moveBeamerCorner(index: number, to: Point) {
  const next = [...projection.corners] as Quad
  next[index] = {
    x: clamp01(to.x / viewport.value.width),
    y: clamp01(to.y / viewport.value.height)
  }
  // The warp cannot be drawn onto a crossed or dented quad.
  if (isConvexQuad(next)) projection.corners = next
}

function moveCameraCorner(index: number, to: Point) {
  const wall = toWall.value
  const view = toViewport.value
  if (!wall || !view) return
  const next = [...cameraPlacement.corners] as Quad
  next[index] = applyHomography(wall, to)
  if (isConvexQuad(next) && next.every(c => isProjectable(view, c))) {
    cameraPlacement.corners = next
  }
}

function toggleCalibration(method: CalibrationMethod) {
  if (calibration.state.method === method) calibration.cancel()
  else calibration.start(method)
}

function reset() {
  if (ui.mode === 'camera') {
    cameraPlacement.corners = tapeCorners()
    return
  }
  const { width, height } = viewport.value
  projection.corners = fitCorners(projection.ratio, width, height)
}

let drag: { index: number; offset: Point } | null = null

function select(index: number) {
  ui.corner = index
  pane?.refresh()
}

function startDrag(index: number, event: PointerEvent) {
  const corner = activeCorners.value?.[index]
  if (!corner) return
  select(index)
  drag = { index, offset: { x: corner.x - event.clientX, y: corner.y - event.clientY } }
  ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
}

function onDrag(event: PointerEvent) {
  if (!drag) return
  moveCorner(drag.index, {
    x: event.clientX + drag.offset.x,
    y: event.clientY + drag.offset.y
  })
}

function endDrag() {
  drag = null
}

function onKeydown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (event.target instanceof HTMLInputElement) return
  // event.code, so 1-4 work without shift on AZERTY too
  const digit = /^(Digit|Numpad)([1-4])$/.exec(event.code)
  if (digit) {
    event.preventDefault()
    select(Number(digit[2]) - 1)
    return
  }
  // Hides the pane only: the handles stay, so corners can still be dragged.
  if (event.key.toLowerCase() === 'h' && pane) {
    pane.hidden = !pane.hidden
    return
  }
  const arrow = ARROWS[event.key]
  if (!arrow) return
  event.preventDefault()
  const corner = activeCorners.value?.[ui.corner]
  if (!corner) return
  const step = event.shiftKey ? 10 : 1
  moveCorner(ui.corner, { x: corner.x + arrow.x * step, y: corner.y + arrow.y * step })
}

const deviceOptions = () => [
  { text: 'default', value: '' },
  ...devices.list.map(d => ({ text: d.label, value: d.deviceId }))
]

function createPane(container: HTMLElement): Pane {
  const p = new Pane({ container, title: 'Placements  (h to hide)' })
  const mode = p.addBinding(ui, 'mode', {
    options: { beamer: 'beamer', camera: 'camera' }
  })
  p.addBinding(ui, 'corner', {
    label: 'corner',
    options: { '1 top-left': 0, '2 top-right': 1, '3 bottom-right': 2, '4 bottom-left': 3 }
  })
  p.addButton({ title: 'reset corners' }).on('click', reset)

  const beamer = p.addFolder({ title: 'beamer' })
  const ratio = beamer.addBinding(projection, 'ratio', {
    label: 'tape ratio',
    options: Object.fromEntries(RATIOS.map(r => [r.label, r.label]))
  })

  // Cross-multiplication: whichever side was measured gives the other one.
  const sizeFolder = beamer.addFolder({ title: 'wall size (cm)' })
  const size = persisted('warp:wall-size', { width: 160, height: 90 })
  let syncing = false
  const sync = (from: 'width' | 'height') => {
    if (syncing) return
    const { w, h } = RATIOS.find(r => r.label === projection.ratio)!
    const round = (n: number) => Math.round(n * 10) / 10
    if (from === 'width') size.height = round((size.width * h) / w)
    else size.width = round((size.height * w) / h)
    syncing = true
    sizeFolder.refresh()
    syncing = false
  }
  sizeFolder.addBinding(size, 'width', { min: 0, step: 0.1 }).on('change', () => sync('width'))
  sizeFolder.addBinding(size, 'height', { min: 0, step: 0.1 }).on('change', () => sync('height'))
  ratio.on('change', () => sync('width'))
  sync('width')

  const cameraFolder = p.addFolder({ title: 'camera' })
  addCameraButton(cameraFolder, tracking)
  const device = cameraFolder.addBinding(devices, 'selected', {
    label: 'device',
    options: deviceOptions()
  }) as ListInputBindingApi<string>
  watch(
    () => devices.list,
    () => (device.options = deviceOptions())
  )
  cameraFolder.addBinding(cameraPlacement, 'mirrored')
  // The handles stay put, so the feed grows around them: zoom, then align.
  cameraFolder.addBinding(cameraPlacement, 'zoom', {
    min: 1,
    max: 4,
    step: 0.1
  })
  cameraFolder.addBinding(cameraView, 'video')
  cameraFolder.addBinding(cameraView, 'opacity', { min: 0, max: 1, step: 0.05 })
  cameraFolder.addBinding(cameraView, 'skeleton')

  const auto = cameraFolder.addFolder({ title: 'auto-calibrate' })
  const methods: [CalibrationMethod, string][] = [
    ['markers', 'from projected markers'],
    ['touch', 'by touching 4 dots']
  ]
  for (const [method, title] of methods) {
    const button = auto.addButton({ title })
    button.on('click', () => toggleCalibration(method))
    watchEffect(() => {
      button.title = calibration.state.method === method ? 'cancel' : title
    })
  }
  const status = auto.addBinding(calibration.state, 'status', {
    readonly: true,
    multiline: true,
    rows: 3,
    // Polling rewrites the pane, which closes any open list: refresh on change.
    interval: 0
  })
  // No label: the messages need the pane's full width. Set here because a
  // null `label` among the options makes Tweakpane drop them all, `interval`
  // included.
  status.label = null
  watch(
    () => calibration.state.status,
    () => status.refresh()
  )
  // Nothing in the beamer folder is safe to change mid-calibration.
  mode.on('change', calibration.cancel)

  const showModeFolder = () => {
    beamer.hidden = ui.mode !== 'beamer'
    cameraFolder.hidden = ui.mode !== 'camera'
  }
  mode.on('change', showModeFolder)
  showModeFolder()

  const keys = p.addFolder({ title: 'shortcuts' })
  const shortcuts = {
    corner: '1-4 or click it',
    nudge: 'arrows, shift = 10px',
    pane: 'h',
    fullscreen: 'f, esc to leave'
  }
  for (const key of Object.keys(shortcuts) as (keyof typeof shortcuts)[]) {
    keys.addBinding(shortcuts, key, { readonly: true, interval: 0 })
  }

  // A focused list would otherwise eat the arrow and digit shortcuts.
  p.on('change', () => (document.activeElement as HTMLElement | null)?.blur())
  return p
}

onMounted(() => {
  pane = createPane(paneContainer.value!)
  window.addEventListener('keydown', onKeydown)
  tracking.video.addEventListener('resize', updateFrameAspect)
  updateFrameAspect()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  tracking.video.removeEventListener('resize', updateFrameAspect)
  pane?.dispose()
  pane = null
})
</script>

<template>
  <Projection :width="pattern.width" :height="pattern.height">
    <!-- Beamer only: the camera would film it back into the feed. -->
    <svg
      v-show="ui.mode === 'beamer' && !calibration.state.method"
      class="pattern"
      :width="pattern.width"
      :height="pattern.height"
      :viewBox="`0 0 ${pattern.width} ${pattern.height}`"
    >
      <rect :width="pattern.width" :height="pattern.height" fill="#111" />
      <path :d="pattern.grid" stroke="#555" stroke-width="2" />
      <path
        :d="`M0 0L${pattern.width} ${pattern.height}M${pattern.width} 0L0 ${pattern.height}`"
        stroke="#555"
        stroke-width="2"
      />
      <circle
        :cx="pattern.width / 2"
        :cy="pattern.height / 2"
        :r="Math.min(pattern.width, pattern.height) / 4"
        stroke="#fff"
        stroke-width="4"
        fill="none"
      />
      <rect
        x="4"
        y="4"
        :width="pattern.width - 8"
        :height="pattern.height - 8"
        stroke="#fff"
        stroke-width="8"
        fill="none"
      />
      <g fill="#fff" font-size="56" font-family="sans-serif">
        <text x="32" y="80">1</text>
        <text :x="pattern.width - 32" y="80" text-anchor="end">2</text>
        <text :x="pattern.width - 32" :y="pattern.height - 32" text-anchor="end">3</text>
        <text x="32" :y="pattern.height - 32">4</text>
        <text
          :x="pattern.width / 2"
          :y="pattern.height / 2 + 20"
          text-anchor="middle"
        >
          {{ projection.ratio }}
        </text>
      </g>
    </svg>

    <template #overlay>
      <video
        v-if="
          ui.mode === 'camera' &&
          cameraView.video &&
          feedTransform &&
          !calibration.state.method
        "
        ref="feed"
        class="feed"
        :style="{
          width: `${FEED_SIZE}px`,
          height: `${FEED_SIZE}px`,
          transform: feedTransform,
          clipPath: feedClip,
          opacity: cameraView.opacity
        }"
        autoplay
        playsinline
      />

      <svg
        v-if="
          ui.mode === 'camera' &&
          cameraView.skeleton &&
          skeleton &&
          !calibration.state.method
        "
        class="skeleton"
        :width="viewport.width"
        :height="viewport.height"
      >
        <path :d="skeleton.bones" />
        <circle
          v-for="(point, i) in skeleton.points"
          :key="i"
          :cx="point.x"
          :cy="point.y"
          r="6"
        />
      </svg>

      <!-- Nothing else is shown with the markers: the camera has to read them. -->
      <svg
        v-if="calibration.state.method === 'markers'"
        class="markers"
        :width="viewport.width"
        :height="viewport.height"
        shape-rendering="crispEdges"
      >
        <g
          v-for="tile in markerShapes"
          :key="tile.id"
          :transform="`translate(${tile.x} ${tile.y}) scale(${tile.module})`"
        >
          <rect :width="MARKER_MODULES + 2" :height="MARKER_MODULES + 2" fill="#fff" />
          <rect x="1" y="1" :width="MARKER_MODULES" :height="MARKER_MODULES" fill="#000" />
          <path :d="tile.cells" fill="#fff" />
        </g>
      </svg>

      <svg
        v-if="calibration.state.method === 'touch' && calibration.targets.value"
        class="touch"
        :width="viewport.width"
        :height="viewport.height"
      >
        <g
          v-for="(target, i) in calibration.targets.value"
          :key="i"
          :class="{
            done: i < calibration.state.step,
            current: i === calibration.state.step
          }"
          :transform="`translate(${target.x} ${target.y})`"
        >
          <circle r="60" class="ring" />
          <circle
            v-if="i === calibration.state.step"
            :r="60 * calibration.state.hold"
            class="fill"
          />
          <text y="12">{{ i + 1 }}</text>
        </g>
      </svg>

      <div
        v-if="touchInset"
        class="inset"
        :style="{
          left: `${touchInset.left}px`,
          top: `${touchInset.top}px`,
          width: `${touchInset.width}px`,
          height: `${touchInset.height}px`
        }"
      >
        <video ref="insetFeed" autoplay playsinline muted />
        <svg :viewBox="`0 0 ${touchInset.width} ${touchInset.height}`">
          <path :d="touchInset.bones" />
          <circle
            v-for="(point, i) in touchInset.points"
            :key="i"
            :cx="point.x"
            :cy="point.y"
            r="3"
          />
          <circle
            v-if="touchInset.pointer"
            class="pointer"
            :cx="touchInset.pointer.x"
            :cy="touchInset.pointer.y"
            r="14"
          />
        </svg>
        <span>{{
          touchInset.pointer ? 'camera view: pointing' : 'camera view: reach out a hand'
        }}</span>
      </div>

      <svg
        v-if="!calibration.state.method"
        class="handles"
        :width="viewport.width"
        :height="viewport.height"
      >
        <template v-for="quad in quads" :key="quad.mode">
          <g
            v-for="(corner, i) in quad.corners ?? []"
            :key="i"
            class="handle"
            :class="[
              quad.mode,
              {
                active: quad.mode === ui.mode,
                selected: quad.mode === ui.mode && i === ui.corner
              }
            ]"
            :transform="`translate(${corner.x} ${corner.y})`"
            @pointerdown="startDrag(i, $event)"
            @pointermove="onDrag"
            @pointerup="endDrag"
            @pointercancel="endDrag"
          >
            <circle r="32" class="hit" />
            <path d="M-48 0H48M0 -48V48" />
            <circle r="16" />
            <text x="22" y="-22">{{ i + 1 }}</text>
          </g>
        </template>
      </svg>

      <div ref="paneContainer" class="pane" />
    </template>
  </Projection>
</template>

<style scoped>
.pattern {
  display: block;
}

.feed {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  object-fit: fill;
  pointer-events: none;
}

.skeleton,
.markers,
.touch,
.handles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.skeleton path {
  fill: none;
  stroke: #ff4d8d;
  stroke-width: 6;
  stroke-linecap: round;
}

.skeleton circle {
  fill: #fff;
}

.touch g {
  opacity: 0.25;
}

.touch g.done,
.touch g.current {
  opacity: 1;
}

.touch .ring {
  fill: none;
  stroke: #fff;
  stroke-width: 6;
}

.touch .done .ring {
  fill: #2ee6d6;
  stroke: #2ee6d6;
}

.touch .fill {
  fill: #ff4d8d;
}

.touch text {
  fill: #fff;
  font: 600 36px sans-serif;
  text-anchor: middle;
  user-select: none;
}

.touch .done text {
  fill: #000;
}

.inset {
  position: absolute;
  overflow: hidden;
  pointer-events: none;
  border: 2px solid #fff;
  background: #000;
}

.inset video,
.inset svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.inset video {
  object-fit: fill;
  opacity: 0.35;
}

.inset path {
  fill: none;
  stroke: #ff4d8d;
  stroke-width: 3;
  stroke-linecap: round;
}

.inset circle {
  fill: #fff;
}

.inset .pointer {
  fill: none;
  stroke: #2ee6d6;
  stroke-width: 4;
}

.inset span {
  position: absolute;
  left: 8px;
  bottom: 6px;
  color: #fff;
  font: 600 14px sans-serif;
  text-shadow: 0 0 4px #000;
}

.handle {
  pointer-events: all;
  cursor: grab;
  touch-action: none;
  color: #2ee6d6;
}

.handle.camera {
  color: #ffd24d;
}

.handle:not(.active) {
  pointer-events: none;
  opacity: 0.35;
}

.handle.selected {
  color: #ff4d8d;
}

.handle path,
.handle circle {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
}

.handle .hit {
  stroke: none;
}

.handle text {
  fill: currentColor;
  font: 600 18px sans-serif;
  user-select: none;
}

.pane {
  position: absolute;
  right: 20px;
  top: 20px;
  width: 280px;
}
</style>
