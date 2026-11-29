/**
 * Desired dough temperature (DDT): the water temperature that lands a mixed dough at a target
 * temperature. Water = DDT × factor − (room + flour + preferment + friction), where the factor
 * is the number of temperatures that go into the dough: 3 for a straight dough (room, flour,
 * friction), 4 with a levain or other preferment. Works the same in °F or °C, as long as every
 * value, friction included, is in the same unit.
 */
export type TempUnit = 'F' | 'C'

export type DdtInput = {
  /** Target temperature of the mixed dough. */
  ddt: number
  room: number
  flour: number
  /** Levain or preferment temperature; leave out for a straight dough. */
  preferment?: number
  /** Heat the mix adds (a temperature difference, not a reading). Blank counts as 0. */
  friction: number
}

/** Typical friction factors in °F. Every mixer differs, so these are starting points. */
export const FRICTION_F = { hand: 4, mixer: 24 } as const
export type MixMethod = keyof typeof FRICTION_F

/** Above this the water can stress the levain or yeast, so mix it into the flour first. */
export const HOT_WATER_F = 105
/** Below this you'll need ice water (or to chill the flour). */
export const COLD_WATER_F = 40

/** The temperatures added up in the formula, in order: room, flour, [preferment,] friction. */
export function ddtTerms({ room, flour, preferment, friction }: DdtInput): number[] {
  const f = Number.isFinite(friction) ? friction : 0
  return preferment === undefined ? [room, flour, f] : [room, flour, preferment, f]
}

/** Water temperature for the target. NaN while a temperature is blank. */
export function waterTemp(input: DdtInput): number {
  const terms = ddtTerms(input)
  return input.ddt * terms.length - terms.reduce((a, b) => a + b, 0)
}

const F_TO_C = 5 / 9
/** Convert a temperature reading. */
export const convertTemp = (v: number, from: TempUnit, to: TempUnit) =>
  from === to ? v : from === 'F' ? (v - 32) * F_TO_C : v / F_TO_C + 32
/** Convert a temperature difference, such as a friction factor (no 32° offset). */
export const convertTempDelta = (v: number, from: TempUnit, to: TempUnit) => (from === to ? v : from === 'F' ? v * F_TO_C : v / F_TO_C)

/** How a water temperature should be flagged in the chart. */
export function waterFlag(water: number, unit: TempUnit): 'hot' | 'cold' | undefined {
  const f = convertTemp(water, unit, 'F')
  if (f > HOT_WATER_F) return 'hot'
  if (f < COLD_WATER_F) return 'cold'
  return undefined
}
