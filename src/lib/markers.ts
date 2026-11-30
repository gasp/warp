import aruco from 'js-aruco2'
import type { Quad } from './homography'

const { AR } = aruco

// 36 bits with 12 between any two codes: a stray square on the wall or in the
// room is very unlikely to read as one of ours.
const DICTIONARY = 'ARUCO_MIP_36h12'
/** Wrong bits tolerated in a read, out of 36. */
const MAX_WRONG_BITS = 4

const dictionary = new AR.Dictionary(DICTIONARY)

export const MARKER_COUNT = dictionary.codeList.length
/** Modules per side of the black square, its border included. */
export const MARKER_MODULES = dictionary.markSize

/** The white modules of marker `id`, in modules from the black square's corner. */
export function markerCells(id: number): { x: number; y: number }[] {
  const side = MARKER_MODULES - 2
  const cells: { x: number; y: number }[] = []
  for (let i = 0; i < side * side; i++) {
    if (dictionary.codeList[id][i] === '1') {
      cells.push({ x: 1 + (i % side), y: 1 + Math.floor(i / side) })
    }
  }
  return cells
}

export type DetectedMarker = {
  id: number
  /**
   * The black square's corners, normalized to the image like MediaPipe
   * landmarks, in the marker's own order whichever way up it is seen.
   */
  corners: Quad
}

type Image = { width: number; height: number; data: Uint8ClampedArray }

let detector: InstanceType<typeof AR.Detector> | null = null

function detect(image: Image, flipped: boolean): DetectedMarker[] {
  detector ??= new AR.Detector({
    dictionaryName: DICTIONARY,
    maxHammingDistance: MAX_WRONG_BITS + 1
  })
  return detector.detect(image).map(({ id, corners }) => ({
    id,
    corners: corners.map(({ x, y }) => ({
      x: (flipped ? image.width - x : x) / image.width,
      y: y / image.height
    })) as Quad
  }))
}

function flip({ width, height, data }: Image): Image {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height)
  const flipped = new Uint32Array(width * height)
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      flipped[row + x] = pixels[row + width - 1 - x]
    }
  }
  return { width, height, data: new Uint8ClampedArray(flipped.buffer) }
}

/**
 * Markers found in an RGBA image. A mirrored marker matches no code, so when
 * nothing is found the image is tried again flipped: that is how a mirrored
 * camera still gets calibrated.
 */
export function detectMarkers(image: Image): DetectedMarker[] {
  const markers = detect(image, false)
  return markers.length ? markers : detect(flip(image), true)
}
