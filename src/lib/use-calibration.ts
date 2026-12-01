import {
  computed,
  onScopeDispose,
  reactive,
  shallowRef,
  watch,
  type Ref
} from 'vue'
import {
  TOUCH_TARGETS,
  averageQuads,
  fitPlacement,
  markerTiles,
  pointingHand,
  quadDistance,
  type Fit,
  type Match
} from './calibration'
import type { Camera } from './camera'
import { cameraPlacement } from './camera-placement'
import type { Point } from './geometry'
import { applyHomography, type Homography, type Quad } from './homography'
import {
  isProjectable,
  mapQuad,
  type CameraPlacement,
  type Size
} from './mapping'
import { MARKER_COUNT, MARKER_MODULES, detectMarkers } from './markers'

const SCAN_INTERVAL_MS = 150
/** Wider frames are scaled down before the scan. */
const MAX_SCAN_WIDTH = 1280
/** The fit must hold for this many scans in a row, within STABLE_DISTANCE. */
const STABLE_SCANS = 5
/** In tape widths, like the fit error. */
const STABLE_DISTANCE = 0.01
const MAX_ERROR = 0.02
/** Below this many markers the frame corners are extrapolated from too little. */
const FEW_MARKERS = 3
const UNSEEN_HINT_MS = 6000

const HOLD_MS = 1500
/** In camera frame widths. */
const HOLD_RADIUS = 0.03
/** How far the hand must leave a captured dot before the next hold counts. */
const LEAVE_DISTANCE = 0.1

export type CalibrationMethod = 'markers' | 'touch'

/**
 * Works out the camera placement instead of dragging its corners.
 *
 * `markers`: the beamer casts coded squares, the camera finds them. Each one
 * tells which part of the throw it is, so seeing a few of them is enough.
 *
 * `touch`: for a camera that sees none of the projection, facing the room
 * from the wall for instance. Someone holds a hand on 4 projected dots in
 * turn; the pose detector gives where the camera sees that hand.
 */
export function useCalibration(options: {
  tracking: Camera
  viewport: Ref<Size>
  toWall: Ref<Homography | null>
  toViewport: Ref<Homography | null>
}) {
  const { tracking, viewport, toWall, toViewport } = options

  const state = reactive({
    method: null as CalibrationMethod | null,
    status: 'not run yet',
    /** Touch: the dot being captured, 0 to 3. */
    step: 0,
    /** Touch: 0 to 1, how long the hand has held still on the dot. */
    hold: 0
  })

  const tiles = computed(() =>
    markerTiles(viewport.value, MARKER_MODULES, MARKER_COUNT)
  )

  /** The touch dots in viewport px; null when the beamer cannot show them. */
  const targets = computed(() => {
    const view = toViewport.value
    return view && TOUCH_TARGETS.every(p => isProjectable(view, p))
      ? mapQuad(view, TOUCH_TARGETS)
      : null
  })

  /** Markers: the ones read in the last scan, in camera frame coordinates. */
  const markersInView = shallowRef<Quad[]>([])
  /** Touch: where the camera saw the hand on each dot captured so far. */
  const captured = shallowRef<Point[]>([])

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  let timer = 0
  let lastSeen = 0
  let stable: Fit[] = []

  let touched: Point[] = []
  let anchor: { point: Point; since: number } | null = null
  /** The dot just captured: the hand has to leave it first. */
  let leaving: Point | null = null

  function start(method: CalibrationMethod) {
    finish('cancelled')
    if (!toWall.value || (method === 'touch' && !targets.value)) {
      state.status = 'place the beamer corners first'
      return
    }
    state.method = method
    state.step = 0
    state.hold = 0
    stable = []
    touched = []
    markersInView.value = []
    captured.value = []
    anchor = null
    leaving = null
    lastSeen = performance.now()
    tracking.start()
    if (method === 'markers') {
      state.status = 'looking for markers…'
      timer = window.setInterval(scan, SCAN_INTERVAL_MS)
    } else {
      showTouchStatus()
    }
  }

  function finish(status: string) {
    if (!state.method) return
    clearInterval(timer)
    markersInView.value = []
    state.method = null
    state.hold = 0
    state.status = status
  }

  /** False when the frame would reach past the beamer's horizon. */
  function apply(placement: CameraPlacement): boolean {
    const view = toViewport.value
    if (!view || !placement.corners.every(c => isProjectable(view, c)))
      return false
    cameraPlacement.corners = placement.corners
    cameraPlacement.mirrored = placement.mirrored
    return true
  }

  function grabFrame(): ImageData | null {
    const { video } = tracking
    if (!video.videoWidth) return null
    const scale = Math.min(1, MAX_SCAN_WIDTH / video.videoWidth)
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return context.getImageData(0, 0, canvas.width, canvas.height)
  }

  function scan() {
    const wall = toWall.value
    if (!wall) return finish('place the beamer corners first')
    if (tracking.camera.status === 'failed') return finish('camera failed')
    const frame = tracking.camera.status === 'running' ? grabFrame() : null
    if (!frame) {
      state.status = 'waiting for the camera…'
      return
    }

    const byId = new Map(tiles.value.map(tile => [tile.id, tile]))
    const matches: Match[] = []
    const read: Quad[] = []
    for (const marker of detectMarkers(frame)) {
      const tile = byId.get(marker.id)
      if (!tile) continue
      read.push(marker.corners)
      marker.corners.forEach((camera, i) => {
        matches.push({ camera, wall: applyHomography(wall, tile.corners[i]) })
      })
    }
    markersInView.value = read
    const seen = read.length

    const now = performance.now()
    if (seen) lastSeen = now
    const fit = seen ? fitPlacement(matches, cameraPlacement.zoom) : null
    if (!fit || fit.error > MAX_ERROR) {
      stable = []
      if (seen) {
        state.status = `${seen} seen, but they do not line up.\nIs the wall flat?`
      } else if (now - lastSeen > UNSEEN_HINT_MS) {
        state.status =
          'no marker in view.\nAim the camera at the projection,\nor cancel and calibrate by touch.'
      } else {
        state.status = 'looking for markers…'
      }
      return
    }

    const first = stable[0]?.placement
    const moved =
      first &&
      (first.mirrored !== fit.placement.mirrored ||
        quadDistance(first.corners, fit.placement.corners) > STABLE_DISTANCE)
    if (moved) stable = []
    stable.push(fit)
    state.status = `${seen} of ${tiles.value.length} markers in view,\nkeep the camera still…`
    if (stable.length < STABLE_SCANS) return

    const applied = apply({
      corners: averageQuads(stable.map(s => s.placement.corners)),
      mirrored: fit.placement.mirrored,
      zoom: fit.placement.zoom
    })
    if (!applied) {
      stable = []
      state.status = 'the camera frame falls outside\nwhat the beamer can show'
      return
    }
    const precision = `±${(fit.error * 100).toFixed(1)}%`
    finish(
      seen < FEW_MARKERS
        ? `rough fit from ${seen} marker${seen > 1 ? 's' : ''} (${precision}).\nShow the camera more of the\nprojection for a tighter one.`
        : `calibrated on ${seen} markers,\n${precision} of the tape`
    )
  }

  function showTouchStatus() {
    const { camera } = tracking
    if (camera.status === 'failed') return finish('camera failed')
    if (camera.model === 'failed') return finish('pose model failed')
    state.status =
      camera.status !== 'running'
        ? 'waiting for the camera…'
        : camera.model !== 'ready'
          ? 'loading the pose model…'
          : `hold a hand on dot ${state.step + 1} of 4\nuntil it fills`
  }

  watch(
    () => [tracking.camera.status, tracking.camera.model, state.step],
    () => {
      if (state.method === 'touch') showTouchStatus()
    }
  )

  watch(tracking.poses, poses => {
    if (state.method !== 'touch') return
    const hand = poses[0] ? pointingHand(poses[0]) : null
    if (!hand) {
      anchor = null
      state.hold = 0
      return
    }
    const distance = (a: Point) => Math.hypot(hand.x - a.x, hand.y - a.y)
    if (leaving) {
      if (distance(leaving) < LEAVE_DISTANCE) return
      leaving = null
    }
    const now = performance.now()
    if (!anchor || distance(anchor.point) > HOLD_RADIUS) {
      anchor = { point: hand, since: now }
    }
    state.hold = Math.min(1, (now - anchor.since) / HOLD_MS)
    if (state.hold < 1) return

    touched.push(hand)
    captured.value = [...touched]
    leaving = hand
    anchor = null
    state.hold = 0
    if (touched.length < TOUCH_TARGETS.length) {
      state.step = touched.length
      return
    }
    const fit = fitPlacement(
      touched.map((camera, i) => ({ camera, wall: TOUCH_TARGETS[i] })),
      cameraPlacement.zoom
    )
    finish(
      fit && apply(fit.placement)
        ? 'calibrated by touch'
        : 'those 4 points do not make\na usable frame, try again'
    )
  })

  onScopeDispose(() => clearInterval(timer))

  return {
    state,
    tiles,
    targets,
    markersInView,
    captured,
    start,
    cancel: () => finish('cancelled')
  }
}
