import { describe, expect, it } from 'vitest'
import {
  blankIngredient,
  calculatePricing,
  convertAmount,
  csvCell,
  emptyPricing,
  examplePricing,
  exportFileName,
  ingredientCost,
  parsePricing,
  pricingToCsv,
  pricingToText,
  roundUpTo,
  serializePricing,
  type PricingState,
} from './pricing'

const date = new Date(2026, 10, 29)

describe('ingredient cost', () => {
  it('charges the share of the pack a batch uses', () => {
    // $5 for 1 kg, 250 g used = $1.25
    expect(ingredientCost({ ...blankIngredient(), packPrice: 5, packSize: 1, packUnit: 'kg', used: 250, usedUnit: 'g' })).toBeCloseTo(1.25, 9)
    // $4.54 for 1 lb ≈ 1¢ a gram
    expect(ingredientCost({ ...blankIngredient(), packPrice: 4.5359237, packSize: 1, packUnit: 'lb', used: 100, usedUnit: 'g' })).toBeCloseTo(1, 9)
    // eggs: $3.60 a dozen, 2 used
    expect(ingredientCost({ ...blankIngredient(), packPrice: 3.6, packSize: 12, packUnit: 'each', used: 2, usedUnit: 'each' })).toBeCloseTo(0.6, 9)
  })

  it('counts a blank row as free and flags units that cannot convert', () => {
    expect(ingredientCost(blankIngredient())).toBe(0)
    expect(ingredientCost({ ...blankIngredient(), packPrice: 2, packSize: 0, used: 10 })).toBe(0)
    expect(ingredientCost({ ...blankIngredient(), packPrice: 2, packSize: 1, packUnit: 'l', used: 100, usedUnit: 'g' })).toBeNaN()
  })

  it('converts within a kind only', () => {
    expect(convertAmount(1, 'lb', 'oz')).toBeCloseTo(16, 9)
    expect(convertAmount(1.5, 'l', 'ml')).toBe(1500)
    expect(convertAmount(1, 'kg', 'each')).toBeNaN()
  })
})

describe('pricing a batch', () => {
  it('works through the sourdough example', () => {
    const r = calculatePricing(examplePricing())
    // flours 2.377 + 0.495, salt 0.089, water 0 ≈ 2.96
    expect(r.ingredients).toBeCloseTo(5.99 * (900 / 2267.96185) + 4.49 * (100 / 907.18474) + 3.29 * (20 / 737.08760125), 9)
    // 2 bags at 35¢ + 80¢ of oven = 1.50
    expect(r.materials).toBeCloseTo(1.5, 9)
    expect(r.labor).toBe(15)
    expect(r.costPerPiece).toBeCloseTo(r.batchCost / 2, 9)
    // ≈ $9.73 a loaf, + 50% = $14.60, rounded up to the next 50¢
    expect(r.pricePerPiece).toBe(15)
    expect(r.pricePerBatch).toBe(30)
    expect(r.profitPerPiece).toBeCloseTo(15 - r.costPerPiece, 9)
    expect(r.marginPct).toBeCloseTo((r.profitPerPiece / 15) * 100, 9)
    expect(r.unmatchedUnits).toEqual([])
  })

  it('needs at least one piece for per-piece figures', () => {
    const r = calculatePricing(emptyPricing())
    expect(r.batchCost).toBe(0)
    expect(r.costPerPiece).toBeNaN()
    expect(r.pricePerPiece).toBeNaN()
  })

  it('leaves mismatched rows out of the total and names them', () => {
    const s: PricingState = { ...examplePricing(), ingredients: [{ ...blankIngredient('Milk'), packPrice: 2, packSize: 1, packUnit: 'l', used: 200, usedUnit: 'g' }, blankIngredient()] }
    const r = calculatePricing(s)
    expect(r.ingredients).toBe(0)
    expect(r.unmatchedUnits).toEqual(['Milk'])
  })

  it('rounds up without float noise', () => {
    expect(roundUpTo(2.5, 0.25)).toBe(2.5)
    expect(roundUpTo(0.1 + 0.2, 0.1)).toBeCloseTo(0.3, 9)
    expect(roundUpTo(2.51, 0.5)).toBe(3)
    expect(roundUpTo(2.51, 0)).toBe(2.51)
  })
})

describe('saving in the browser', () => {
  it('round-trips, keeping blank fields blank', () => {
    const s = emptyPricing()
    const back = parsePricing(serializePricing(s))!
    expect(back.pieces).toBeNaN()
    expect(back.ingredients).toHaveLength(1)
    expect(back.ingredients[0].packPrice).toBeNaN()
    const ex = examplePricing()
    const r = calculatePricing(parsePricing(serializePricing(ex))!)
    expect(r.pricePerPiece).toBe(calculatePricing(ex).pricePerPiece)
  })

  it('ignores storage that is missing, corrupt or not ours', () => {
    expect(parsePricing(null)).toBeUndefined()
    expect(parsePricing('{oops')).toBeUndefined()
    expect(parsePricing('{"formula":{}}')).toBeUndefined()
    const odd = parsePricing('{"ingredients":[{"name":"Flour","packUnit":"bucket"},null],"roundTo":7,"extras":[{"per":"week"}]}')!
    expect(odd.ingredients).toHaveLength(1)
    expect(odd.ingredients[0].packUnit).toBe('g')
    expect(odd.roundTo).toBe(0)
    expect(odd.extras[0].per).toBe('piece')
  })
})

describe('exports', () => {
  it('writes a CSV that Excel opens cleanly', () => {
    const s = examplePricing()
    const csv = pricingToCsv(s, calculatePricing(s), date)
    expect(csv.startsWith('﻿Bake pricing,Country sourdough\r\nDate,2026-11-29\r\n')).toBe(true)
    expect(csv).toContain('\r\nBread flour,5.99,5,lb,900,g,2.38\r\n')
    expect(csv).toContain('\r\nBread bag,0.35,piece,0.70\r\n')
    expect(csv).toContain('\r\nSuggested price per piece,15.00\r\n')
    expect(csv).toContain('\r\nMarkup %,50.0\r\n')
  })

  it('quotes CSV text and defuses formulas', () => {
    expect(csvCell('Seeds, mixed')).toBe('"Seeds, mixed"')
    expect(csvCell('5" pan')).toBe('"5"" pan"')
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('-1+2')).toBe("'-1+2")
    expect(csvCell('-0.50')).toBe('-0.50')
    expect(csvCell(Number.NaN)).toBe('')
  })

  it('writes a readable text summary', () => {
    const s = examplePricing()
    const txt = pricingToText(s, calculatePricing(s), date)
    expect(txt).toMatch(/^Bake pricing: Country sourdough\n2026-11-29 · 2 pieces per batch\n/)
    expect(txt).toContain('  Bread flour: 900 g ($5.99 for 5 lb) = $2.38\n')
    expect(txt).toContain('Your time: 0.75 h at $20.00/h\n')
    expect(txt).toMatch(/Suggested price per piece: +\$15\.00\n/)
  })

  it('names files after the bake and the day', () => {
    expect(exportFileName(examplePricing(), 'csv', date)).toBe('pricing-country-sourdough-2026-11-29.csv')
    expect(exportFileName(emptyPricing(), 'txt', date)).toBe('pricing-bake-2026-11-29.txt')
  })
})
