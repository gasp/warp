import {
  HeatField,
  PALETTES,
  colourTable,
  paletteStops,
  type PaletteName
} from './heat'

// Throws instead of console.assert so a failure gives a non-zero exit code.
function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const close = (a: number, b: number, epsilon = 1e-5) =>
  Math.abs(a - b) < epsilon
const still = { remanence: 1e9, rise: 0, spread: 0 }
const total = (field: HeatField) => field.heat.reduce((sum, h) => sum + h, 0)
const at = (field: HeatField, x: number, y: number) =>
  field.heat[y * field.columns + x]

/** RGBA pixels for `field` whose red channel is `coverage` at the cells given. */
function pixels(field: HeatField, covered: [number, number, number][]) {
  const data = new Uint8ClampedArray(field.columns * field.rows * 4)
  for (const [x, y, coverage] of covered) data[(y * field.columns + x) * 4] = coverage
  return data
}

// Fading: after `remanence` seconds, 1/e of the heat is left, however the
// time is cut up.
for (const steps of [1, 7, 60]) {
  const field = new HeatField(5, 5)
  field.heat.fill(0.8)
  for (let i = 0; i < steps; i++) {
    field.cool(2 / steps, { ...still, remanence: 2 })
  }
  check(
    field.heat.every(h => close(h, 0.8 / Math.E)),
    `fades to 1/e over the remanence in ${steps} steps`
  )
}
{
  const field = new HeatField(3, 3)
  field.heat.fill(1)
  field.cool(0.01, { ...still, remanence: 0 })
  check(total(field) === 0, 'no remanence fades at once')
  field.heat.fill(1)
  field.cool(0, { ...still, remanence: 0 })
  check(total(field) === 9, 'no time, no change')
}

// Rising: heat moves up `rise` cells per second and leaves at the top.
{
  const field = new HeatField(3, 10)
  field.heat[8 * 3 + 1] = 1
  field.cool(1, { ...still, rise: 3 })
  check(close(at(field, 1, 5), 1), 'rises 3 cells in a second at 3 cells/s')
  check(close(total(field), 1), 'rising keeps the heat')
  field.cool(0.5, { ...still, rise: 3 })
  check(
    close(at(field, 1, 3), 0.5) && close(at(field, 1, 4), 0.5),
    'a half-cell rise shares the heat between two cells'
  )
  field.cool(2, { ...still, rise: 3 })
  check(total(field) === 0, 'heat leaves through the top')
}

// Spreading: the peak lowers, the heat spreads evenly and is kept away from
// the edges, however much is asked for at once.
for (const spread of [0.5, 3, 100]) {
  const field = new HeatField(41, 41)
  field.heat[20 * 41 + 20] = 1
  field.cool(1, { ...still, spread })
  check(at(field, 20, 20) < 1, `spread ${spread} lowers the peak`)
  check(close(total(field), 1), `spread ${spread} keeps the heat`)
  check(
    close(at(field, 19, 20), at(field, 21, 20)) &&
      close(at(field, 20, 19), at(field, 20, 21)) &&
      close(at(field, 19, 20), at(field, 20, 19)),
    `spread ${spread} is even all round`
  )
  check(
    field.heat.every(h => h >= 0),
    `spread ${spread} never goes below cold`
  )
}

// Warming: towards the temperature times the coverage, never cooling.
{
  const field = new HeatField(4, 1)
  field.heat[3] = 0.95
  const covered = pixels(field, [
    [0, 0, 255],
    [1, 0, 51],
    [3, 0, 255]
  ])
  field.warm(covered, 0.9, 1 / 60, 0)
  check(close(at(field, 0, 0), 0.9), 'no warm-up heats a covered cell at once')
  check(close(at(field, 1, 0), 0.18), 'a partly covered cell heats less')
  check(at(field, 2, 0) === 0, 'an uncovered cell stays cold')
  check(close(at(field, 3, 0), 0.95), 'a hotter cell keeps its heat')

  const slow = new HeatField(1, 1)
  slow.warm(pixels(slow, [[0, 0, 255]]), 1, 0.5, 0.5)
  check(
    close(at(slow, 0, 0), 1 - 1 / Math.E),
    'over the warm-up, a cell heats most of the way'
  )
}

// Palettes: black when cold, near white at the hottest, brighter as they heat.
const brightness = (table: Uint8ClampedArray, i: number) =>
  0.2126 * table[i * 4] + 0.7152 * table[i * 4 + 1] + 0.0722 * table[i * 4 + 2]
for (const name of Object.keys(PALETTES) as PaletteName[]) {
  const table = colourTable(PALETTES[name])
  check(table.length === 256 * 4, `${name}: 256 colours`)
  check(
    table[0] === 0 && table[1] === 0 && table[2] === 0,
    `${name}: cold is black`
  )
  check(brightness(table, 255) > 240, `${name}: hottest is near white`)
  for (let i = 1; i < 256; i++) {
    check(
      brightness(table, i) >= brightness(table, i - 1) - 1,
      `${name}: colour ${i} is no darker than colour ${i - 1}`
    )
    check(table[i * 4 + 3] === 255, `${name}: colour ${i} is opaque`)
  }
}
check(
  paletteStops('nonsense') === PALETTES.thermal,
  'an unknown palette falls back to thermal'
)

// Painting: each cell gets the colour of its temperature.
{
  const field = new HeatField(3, 1)
  field.heat.set([0, 0.5, 2])
  const table = colourTable(PALETTES.fire)
  const out = new Uint8ClampedArray(3 * 4)
  field.paint(out, table)
  const colour = (i: number) => [...out.slice(i * 4, i * 4 + 4)].join()
  const entry = (i: number) => [...table.slice(i * 4, i * 4 + 4)].join()
  check(colour(0) === entry(0), 'cold paints the first colour')
  check(colour(1) === entry(127), 'half hot paints the middle colour')
  check(colour(2) === entry(255), 'past the hottest paints the last colour')
}

console.log('heat: all checks passed')
