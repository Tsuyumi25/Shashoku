import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { DrawnLabel } from '@/lib/labelRaster'
import { joinedPixels, withoutOuterBand } from './joinedStroke'

class StubImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

beforeAll(() => {
  vi.stubGlobal('ImageData', StubImageData)
})

type Pixel = [number, number, number, number]

/** A label whose bitmap is one colour, `w`×`h`, with its corner at `x`,`y`. */
function label(
  x: number,
  y: number,
  w: number,
  h: number,
  at: (px: number, py: number) => Pixel,
  mirror: DrawnLabel['mirror'] = { x: 1, y: 1 },
): DrawnLabel {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) data.set(at(px, py), (py * w + px) * 4)
  return {
    sample: { image: new StubImageData(data, w, h) as unknown as ImageData, marks: [], clusters: [], padding: 0, fill: null },
    missingFamily: null,
    box: { w, h },
    center: { x: x + w / 2, y: y + h / 2 },
    mirror,
    plain: '',
    glow: null,
    tone: null,
  }
}

const BAND: Pixel = [255, 255, 255, 255]
const INK: Pixel = [0, 0, 0, 255]
const pixelAt = (img: ImageData, x: number, y: number): Pixel =>
  Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)) as Pixel

describe('joinedPixels', () => {
  // Own bitmap: band everywhere, letters only in column 0.
  const own = label(0, 0, 4, 1, (x) => (x === 0 ? INK : BAND))
  const ownLetters = label(0, 0, 4, 1, (x) => (x === 0 ? INK : [0, 0, 0, 0]))

  it('takes the band off wherever an object under it is solid', () => {
    const under = label(2, 0, 2, 1, () => INK)
    const out = joinedPixels(own, ownLetters, 'outside', [under])!
    expect(pixelAt(out, 1, 0)).toEqual(BAND)
    expect(pixelAt(out, 2, 0)).toEqual([0, 0, 0, 0])
    expect(pixelAt(out, 3, 0)).toEqual([0, 0, 0, 0])
  })

  /** Erasing by an edge's coverage is what showed the band as a fringe along the letters. */
  it('leaves the band alone over an edge that is only partly covered', () => {
    const under = label(2, 0, 2, 1, () => [0, 0, 0, 128])
    expect(joinedPixels(own, ownLetters, 'outside', [under])).toBeNull()
  })

  it('keeps its own letters where they lie over the object under it', () => {
    const under = label(0, 0, 1, 1, () => INK)
    const out = joinedPixels(own, ownLetters, 'outside', [under])!
    expect(pixelAt(out, 0, 0)).toEqual(INK)
  })

  it('keeps a centred band inside its own letters, where it belongs to them', () => {
    const centred = label(0, 0, 2, 1, () => BAND)
    const letters = label(0, 0, 2, 1, (x) => (x === 0 ? INK : [0, 0, 0, 0]))
    const under = label(0, 0, 2, 1, () => INK)
    const out = joinedPixels(centred, letters, 'center', [under])!
    expect(pixelAt(out, 0, 0)).toEqual(BAND)
    expect(pixelAt(out, 1, 0)).toEqual([255, 255, 255, 0])
  })

  it('has nothing to keep off for an inside band, which never leaves its letters', () => {
    const under = label(0, 0, 4, 1, () => INK)
    expect(joinedPixels(own, ownLetters, 'inside', [under])).toBeNull()
  })

  /** A mirrored bitmap lands the other way round, so its stored columns are read from the far side. */
  it('reads a mirrored object under it where it lands', () => {
    // Solid only in its stored column 0, which lands on page column 3.
    const under = label(2, 0, 2, 1, (x) => (x === 0 ? INK : [0, 0, 0, 0]), { x: -1, y: 1 })
    const out = joinedPixels(own, ownLetters, 'outside', [under])!
    expect(pixelAt(out, 3, 0)).toEqual([0, 0, 0, 0])
    expect(pixelAt(out, 2, 0)).toEqual(BAND)
  })

  it('writes its own band where its mirrored pixels land', () => {
    const flipped = { x: -1, y: 1 } as const
    const mirroredOwn = label(0, 0, 4, 1, (x) => (x === 0 ? INK : BAND), flipped)
    const mirroredLetters = label(0, 0, 4, 1, (x) => (x === 0 ? INK : [0, 0, 0, 0]), flipped)
    const under = label(1, 0, 1, 1, () => INK)
    const out = joinedPixels(mirroredOwn, mirroredLetters, 'outside', [under])!
    // Page column 1 is the stored column 2.
    expect(pixelAt(out, 2, 0)).toEqual([0, 0, 0, 0])
    expect(pixelAt(out, 1, 0)).toEqual(BAND)
  })

  it('draws as it is when nothing under it reaches it', () => {
    const under = label(10, 0, 2, 1, () => INK)
    expect(joinedPixels(own, ownLetters, 'outside', [under])).toBeNull()
  })
})

describe('withoutOuterBand', () => {
  const black = { kind: 'stroke', width: 4, color: '#000000', position: 'outside' } as const
  const white = { kind: 'stroke', width: 5, color: '#ffffff', position: 'center' } as const

  it('takes off only the outermost band that shows, keeping the ones on its own letters', () => {
    const clear = { ...white, color: '#ffffff00' }
    expect(withoutOuterBand([black, white, clear])).toEqual([
      black,
      { ...white, color: '#00000000', position: 'outside' },
      clear,
    ])
  })
})
