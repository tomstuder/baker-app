import { describe, expect, it } from 'vitest'
import { convertTemp, convertTempDelta, ddtTerms, FRICTION_F, waterFlag, waterTemp } from './ddt'

describe('desired dough temperature', () => {
  it('uses a factor of 4 with a preferment', () => {
    // 78 × 4 − (72 + 72 + 72 + 4) = 92
    expect(waterTemp({ ddt: 78, room: 72, flour: 72, preferment: 72, friction: FRICTION_F.hand })).toBe(92)
  })

  it('uses a factor of 3 for a straight dough', () => {
    // 76 × 3 − (70 + 68 + 24) = 66
    expect(waterTemp({ ddt: 76, room: 70, flour: 68, friction: FRICTION_F.mixer })).toBe(66)
    expect(ddtTerms({ ddt: 76, room: 70, flour: 68, friction: 24 })).toHaveLength(3)
  })

  it('treats blank friction as 0 and a blank temperature as unknown', () => {
    expect(waterTemp({ ddt: 75, room: 75, flour: 75, friction: Number.NaN })).toBe(75)
    expect(waterTemp({ ddt: 75, room: Number.NaN, flour: 75, friction: 0 })).toBeNaN()
  })

  it('gives the same water temperature in °C as in °F', () => {
    const f = waterTemp({ ddt: 78, room: 68, flour: 66, preferment: 74, friction: 4 })
    const toC = (v: number) => convertTemp(v, 'F', 'C')
    const c = waterTemp({ ddt: toC(78), room: toC(68), flour: toC(66), preferment: toC(74), friction: convertTempDelta(4, 'F', 'C') })
    expect(c).toBeCloseTo(toC(f), 9)
  })

  it('converts readings and differences', () => {
    expect(convertTemp(212, 'F', 'C')).toBeCloseTo(100)
    expect(convertTemp(25, 'C', 'F')).toBeCloseTo(77)
    expect(convertTempDelta(9, 'F', 'C')).toBeCloseTo(5)
    expect(convertTempDelta(5, 'C', 'F')).toBeCloseTo(9)
  })

  it('flags water that is too hot or needs ice', () => {
    expect(waterFlag(110, 'F')).toBe('hot')
    expect(waterFlag(43, 'C')).toBe('hot')
    expect(waterFlag(35, 'F')).toBe('cold')
    expect(waterFlag(80, 'F')).toBeUndefined()
  })
})
