import { describe, expect, it } from 'vitest'
import { ballRadius, canStack, carve, deposit, resample, stackCenters } from './snowField'

const sum = (values: Float32Array) => values.reduce((total, value) => total + value, 0)

describe('deposit', () => {
  it('adds snow around the landing column', () => {
    const field = new Float32Array(40)
    deposit(field, 20, 2, 30)
    expect(field[20]).toBeGreaterThan(0)
    expect(field[18]).toBeGreaterThan(0)
    expect(field[22]).toBeGreaterThan(0)
    expect(field[5]).toBe(0)
  })

  it('never piles higher than the cap', () => {
    const field = new Float32Array(40)
    for (let i = 0; i < 2000; i += 1) deposit(field, 20, 3, 12)
    expect(Math.max(...field)).toBeLessThanOrEqual(12)
  })

  it('does not leave a needle — snow slides to the neighbours', () => {
    const field = new Float32Array(60)
    for (let i = 0; i < 300; i += 1) deposit(field, 30, 2, 40)
    for (let x = 20; x < 40; x += 1) {
      expect(Math.abs(field[x] - field[x + 1])).toBeLessThanOrEqual(2.5)
    }
  })

  it('ignores a landing spot outside the field', () => {
    const field = new Float32Array(10)
    deposit(field, -3, 2, 30)
    deposit(field, 99, 2, 30)
    expect(sum(field)).toBeGreaterThanOrEqual(0)
    expect(Number.isFinite(sum(field))).toBe(true)
  })
})

describe('carve', () => {
  it('takes snow from the columns it passes and reports how much', () => {
    const field = new Float32Array(50).fill(10)
    const before = sum(field)
    const taken = carve(field, 10, 20, 0.7)
    expect(taken).toBeGreaterThan(0)
    expect(sum(field)).toBeCloseTo(before - taken, 3)
    expect(field[15]).toBeCloseTo(3, 3)
    expect(field[30]).toBe(10)
  })

  it('works whichever way the ball rolls', () => {
    const left = new Float32Array(50).fill(10)
    const right = new Float32Array(50).fill(10)
    expect(carve(left, 20, 10, 0.5)).toBeCloseTo(carve(right, 10, 20, 0.5), 3)
  })

  it('returns nothing on bare ground', () => {
    expect(carve(new Float32Array(50), 0, 49, 0.7)).toBe(0)
  })
})

describe('ballRadius', () => {
  it('grows with the snow gathered, up to the limit', () => {
    expect(ballRadius(Math.PI * 100, 40)).toBeCloseTo(10, 5)
    expect(ballRadius(Math.PI * 400, 40)).toBeCloseTo(20, 5)
    expect(ballRadius(1e9, 40)).toBe(40)
  })
})

describe('canStack', () => {
  it('accepts a smaller ball placed over a bigger one', () => {
    expect(canStack({ x: 100, r: 14 }, { x: 104, r: 24 })).toBe(true)
  })

  it('rejects a ball that is bigger than the one below', () => {
    expect(canStack({ x: 100, r: 30 }, { x: 100, r: 20 })).toBe(false)
  })

  it('rejects a ball dropped beside, not above', () => {
    expect(canStack({ x: 160, r: 14 }, { x: 100, r: 24 })).toBe(false)
  })
})

describe('stackCenters', () => {
  it('seats each ball a little into the one below', () => {
    const centers = stackCenters(500, [24, 16, 10])
    expect(centers).toHaveLength(3)
    // 맨 아래 공은 바닥에 살짝 묻힌다
    expect(centers[0]).toBeGreaterThan(500 - 24)
    expect(centers[0]).toBeLessThan(500)
    // 위로 갈수록 화면 위쪽(작은 y), 겹치되 중심이 아래 공 밖에 있다
    expect(centers[1]).toBeLessThan(centers[0] - 24 * 0.5)
    expect(centers[1]).toBeGreaterThan(centers[0] - 24 - 16)
    expect(centers[2]).toBeLessThan(centers[1])
  })
})

describe('resample', () => {
  it('keeps the shape when the window gets wider or narrower', () => {
    const field = new Float32Array(100).fill(8)
    const wider = resample(field, 200)
    const narrower = resample(field, 50)
    expect(wider).toHaveLength(200)
    expect(narrower).toHaveLength(50)
    expect(wider[150]).toBeCloseTo(8, 5)
    expect(narrower[25]).toBeCloseTo(8, 5)
  })

  it('starts empty from nothing', () => {
    expect(sum(resample(new Float32Array(0), 30))).toBe(0)
  })
})
