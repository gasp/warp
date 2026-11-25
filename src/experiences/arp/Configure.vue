<script setup lang="ts">
import { Pane } from 'tweakpane'
import { ref, onMounted, onUnmounted } from 'vue'
import { getDistance, type Point } from '../../lib/geometry'
import { HEIGHT, HOME, RADIUS, WIDTH, drawFigure } from './figure'

const config = { debug: false }

const canvas = ref<HTMLCanvasElement | null>(null)
const paneContainer = ref<HTMLElement | null>(null)
const cursor = ref('default')

let context: CanvasRenderingContext2D | null = null
let pane: Pane | null = null
let frame = 0
/** Pointer to circle centre while the circle is held. */
let grab: Point | null = null

// unit: pixels
let x = WIDTH * HOME.x
let y = HEIGHT * HOME.y

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n))

// Nothing moves on its own: draw once per change, at most once per frame.
function requestDraw() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    draw()
  })
}

function draw() {
  if (!context) return
  context.clearRect(0, 0, WIDTH, HEIGHT)
  drawFigure(context, WIDTH, HEIGHT, { x, y }, config.debug)
}

/** In drawing units, which are the canvas's own pixels. */
function toCanvas(event: PointerEvent): Point {
  const el = canvas.value!
  const rect = el.getBoundingClientRect()
  return {
    x: ((event.clientX - rect.left) * el.width) / rect.width,
    y: ((event.clientY - rect.top) * el.height) / rect.height
  }
}

const onCircle = (p: Point) => getDistance(p, { x, y }) <= RADIUS

function onPointerDown(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  const p = toCanvas(event)
  if (!onCircle(p)) return
  grab = { x: x - p.x, y: y - p.y }
  canvas.value!.setPointerCapture(event.pointerId)
  cursor.value = 'grabbing'
}

function onPointerMove(event: PointerEvent) {
  if (!event.isPrimary) return
  const p = toCanvas(event)
  if (!grab) {
    cursor.value = onCircle(p) ? 'grab' : 'default'
    return
  }
  // Kept on the canvas, where it can always be grabbed back.
  x = clamp(p.x + grab.x, 0, WIDTH)
  y = clamp(p.y + grab.y, 0, HEIGHT)
  requestDraw()
}

function onPointerUp(event: PointerEvent) {
  if (!event.isPrimary) return
  grab = null
  cursor.value = onCircle(toCanvas(event)) ? 'grab' : 'default'
}

function reset() {
  x = WIDTH * HOME.x
  y = HEIGHT * HOME.y
  requestDraw()
}

function createPane(container: HTMLElement): Pane {
  const p = new Pane({ container, title: 'Arp' })
  p.addBinding(config, 'debug')
  p.addButton({ title: 'reset position' }).on('click', reset)
  p.on('change', requestDraw)
  return p
}

onMounted(() => {
  context = canvas.value!.getContext('2d')
  pane = createPane(paneContainer.value!)
  draw()
})

onUnmounted(() => {
  cancelAnimationFrame(frame)
  frame = 0
  context = null
  pane?.dispose()
  pane = null
})
</script>

<template>
  <canvas
    ref="canvas"
    :width="WIDTH"
    :height="HEIGHT"
    :style="{ cursor }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  />
  <div ref="paneContainer" class="pane" />
</template>

<style scoped>
canvas {
  background-color: #888;
  touch-action: none;
}

.pane {
  position: fixed;
  top: 20px;
  right: 20px;
  width: 300px;
}
</style>
