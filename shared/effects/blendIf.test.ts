import { describe, expect, it } from 'vitest'
import { activeBlendIf, applyBlendIf, blendIfGray, fullBlendIf, rangeWeight } from './blendIf'
import type { BlendIfEffect, BlendRange } from './types'

const range = (black: [number, number], white: [number, number]): BlendRange => ({ black, white })

function underBlack(lo: number, hi: number): BlendIfEffect {
  const b = fullBlendIf()
  b.bands.gray.under = range([lo, hi], [255, 255])
  return b
}

describe('one slider', () => {
  it('cuts hard at a point that is not split', () => {
    const r = range([50, 50], [200, 200])
    expect(rangeWeight(r, 49)).toBe(0)
    expect(rangeWeight(r, 50)).toBe(1)
    expect(rangeWeight(r, 200)).toBe(1)
    expect(rangeWeight(r, 201)).toBe(0)
  })

  it('fades across a split point counting both ends', () => {
    const r = range([10, 20], [255, 255])
    expect(rangeWeight(r, 9)).toBe(0)
    expect(rangeWeight(r, 10)).toBeCloseTo(1 / 11)
    expect(rangeWeight(r, 20)).toBe(1)
    const w = range([0, 0], [140, 160])
    expect(rangeWeight(w, 152)).toBeCloseTo(9 / 21)
  })
})

describe('the gray it judges by', () => {
  it('rounds a half down', () => {
    expect(blendIfGray(66, 0, 0)).toBe(20)
    expect(blendIfGray(65, 0, 0)).toBe(19)
    expect(blendIfGray(123, 126, 151)).toBe(128)
    expect(blendIfGray(120, 129, 149)).toBe(128)
  })
})

describe('whether it does anything', () => {
  it('is off while every slider is at its end', () => {
    expect(activeBlendIf([fullBlendIf()])).toBeNull()
    expect(activeBlendIf([underBlack(30, 30)])).not.toBeNull()
  })
})

describe('taking the node back out', () => {
  const px = (...v: number[]) => new Uint8ClampedArray(v)

  it('restores what was under it where the backdrop is too dark', () => {
    const before = px(0, 0, 0, 255, 200, 200, 200, 255)
    const out = px(255, 255, 255, 255, 255, 255, 255, 255)
    const own = px(255, 255, 255, 255, 255, 255, 255, 255)
    expect(applyBlendIf(out, before, own, underBlack(50, 50))).toBe(true)
    expect([...out]).toEqual([0, 0, 0, 255, 255, 255, 255, 255])
  })

  it('leaves the pixels alone where nothing is hidden', () => {
    const out = px(255, 255, 255, 255)
    expect(applyBlendIf(out, px(200, 200, 200, 255), px(255, 255, 255, 255), underBlack(50, 50))).toBe(false)
    expect([...out]).toEqual([255, 255, 255, 255])
  })

  it('asks only the backdrop where the node has no content of its own', () => {
    const b = fullBlendIf()
    b.bands.gray.self = range([100, 100], [255, 255])
    const out = px(255, 255, 255, 255)
    expect(applyBlendIf(out, px(200, 200, 200, 255), px(0, 0, 0, 0), b)).toBe(false)
  })

  it('fades a partly hidden pixel towards what was under it', () => {
    const out = px(255, 255, 255, 255)
    applyBlendIf(out, px(0, 0, 0, 255), px(255, 255, 255, 255), underBlack(0, 1))
    expect(out[0]).toBe(128)
    expect(out[3]).toBe(255)
  })
})
