import { describe, expect, it } from 'vitest'
import { balloonWhiteout } from '@/lib/selection/whiteout'

const W = 300
const H = 300

/**
 * A white page with a black square balloon outline from 50 to 150 and a black
 * glyph inside; `cropped`, the balloon runs off the page's right edge instead
 * of closing at 150.
 */
function page(opts: { gap?: boolean; cropped?: boolean; ground?: [number, number, number] } = {}): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4).fill(255)
  const paint = (x: number, y: number, [r, g, b]: [number, number, number]) => {
    px.set([r, g, b, 255], (y * W + x) * 4)
  }
  const ground = opts.ground ?? [255, 255, 255]
  const right = opts.cropped ? W : 150
  for (let y = 51; y < 150; y++) for (let x = 51; x < right; x++) paint(x, y, ground)
  for (let i = 50; i <= 150; i++) {
    paint(50, i, [0, 0, 0])
    if (!opts.cropped && !(opts.gap && i > 95 && i < 105)) paint(150, i, [0, 0, 0])
  }
  for (let x = 50; x < Math.min(right + 1, W); x++) {
    paint(x, 50, [0, 0, 0])
    paint(x, 150, [0, 0, 0])
  }
  for (let y = 90; y < 110; y++) for (let x = 95; x < 100; x++) paint(x, y, [0, 0, 0])
  return px
}

describe('whiting out a balloon', () => {
  it('covers the lettering inside a closed balloon and leaves its outline', () => {
    const result = balloonWhiteout(page(), W, H, { x: 60, y: 60 })
    expect(result).not.toBeNull()
    const { bounds, coverage, color } = result!
    expect(bounds).toEqual({ x: 51, y: 51, w: 99, h: 99 })
    const at = (x: number, y: number) => coverage[(y - bounds.y) * bounds.w + (x - bounds.x)]
    expect(at(97, 100)).toBe(255)
    expect(at(60, 60)).toBe(255)
    expect(color).toBe('#ffffff')
  })

  it('paints in the colour pointed at', () => {
    const result = balloonWhiteout(page({ ground: [230, 220, 200] }), W, H, { x: 60, y: 60 })
    expect(result?.color).toBe('#e6dcc8')
  })

  it('refuses a balloon whose outline is open, since its ground spills out over the page', () => {
    expect(balloonWhiteout(page({ gap: true }), W, H, { x: 60, y: 60 })).toBeNull()
  })

  it('takes a balloon cut off by the page edge, the edge closing it', () => {
    const result = balloonWhiteout(page({ cropped: true }), W, H, { x: 60, y: 60 })
    expect(result?.bounds).toEqual({ x: 51, y: 51, w: W - 51, h: 99 })
    expect(result!.coverage[(100 - 51) * result!.bounds.w + (97 - 51)]).toBe(255)
  })

  it('refuses the ground outside every balloon', () => {
    expect(balloonWhiteout(page(), W, H, { x: 10, y: 10 })).toBeNull()
  })

  it('refuses a pointer resting on a letter', () => {
    expect(balloonWhiteout(page(), W, H, { x: 97, y: 100 })).toBeNull()
  })
})
