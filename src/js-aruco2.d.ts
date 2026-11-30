declare module 'js-aruco2' {
  type Marker = {
    id: number
    /** Image px, clockwise from the marker's own top-left corner. */
    corners: { x: number; y: number }[]
    hammingDistance: number
  }

  class Dictionary {
    constructor(name: string)
    /** One string of '0' and '1' per marker id, row by row; '1' is white. */
    codeList: string[]
    /** Modules per side, the black border included. */
    markSize: number
  }

  class Detector {
    constructor(config?: {
      dictionaryName?: string
      maxHammingDistance?: number
    })
    detect(image: {
      width: number
      height: number
      data: Uint8ClampedArray
    }): Marker[]
  }

  const aruco: {
    AR: { Dictionary: typeof Dictionary; Detector: typeof Detector }
  }
  export default aruco
}
