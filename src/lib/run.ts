import { Pane } from 'tweakpane'
import { computed, onMounted, onUnmounted, useTemplateRef } from 'vue'
import { addCameraButton, useCamera } from './camera'
import { cameraPlacement } from './camera-placement'
import {
  cameraToStage,
  isProjectable,
  scaleQuad,
  stageToViewport,
  wallToViewport
} from './mapping'
import { projection, stageSize, useViewport } from './projection'

/**
 * What every Run tab needs: its own camera and pose detector, a pane to start
 * them (h hides it), and the maps from the camera frame to the stage and from
 * the stage to the viewport. The stage is the taped area, `stageHeight` px
 * tall like the Configure tab's canvas, so settings mean the same in both.
 * Everything else comes from the other tabs through localStorage: the beamer
 * corners and the camera placement from Placements, the device, pose count
 * and detection rate from whichever tab set them last.
 */
export function useRun(title: string, stageHeight: number) {
  const viewport = useViewport()
  const tracking = useCamera()
  // The Run templates bind this with ref="paneContainer".
  const paneContainer = useTemplateRef<HTMLElement>('paneContainer')
  let pane: Pane | null = null

  const stage = computed(() => stageSize(projection.ratio, stageHeight))
  const tapePx = computed(() => scaleQuad(projection.corners, viewport.value))
  const toStage = computed(() => cameraToStage(cameraPlacement, stage.value))

  // Null while part of the camera frame lies beyond the beamer's horizon, as
  // Placements does: such a frame cannot be drawn in the viewport.
  const toViewport = computed(() => {
    const wall = wallToViewport(tapePx.value)
    if (!wall) return null
    if (!cameraPlacement.corners.every(c => isProjectable(wall, c))) return null
    return stageToViewport(stage.value, tapePx.value)
  })

  function onKeydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key.toLowerCase() === 'h' && pane) pane.hidden = !pane.hidden
  }

  onMounted(() => {
    pane = new Pane({
      container: paneContainer.value!,
      title: `${title}  (h to hide)`
    })
    addCameraButton(pane, tracking)
    window.addEventListener('keydown', onKeydown)
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', onKeydown)
    pane?.dispose()
    pane = null
  })

  return {
    viewport,
    poses: tracking.poses,
    stage,
    cameraToStage: toStage,
    stageToViewport: toViewport
  }
}
