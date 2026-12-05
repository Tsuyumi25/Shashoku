import { rgbToHex } from '@/lib/color'
import type { Point, Rect } from '@/lib/selection/rect'

/** What whiting out a balloon would lay down: its inside, and the colour pointed at. */
export interface Whiteout {
  bounds: Rect
  /** 255 over the balloon's ground and everything it encloses, one byte a pixel of `bounds`. */
  coverage: Uint8Array
  color: string
}

/** How far a pixel may stray from the one pointed at and still be ground: JPEG noise, not ink. */
const TOLERANCE = 24

/** Smaller than this and it is a gap between letters, not a balloon. */
const MIN_AREA = 900

/** Larger than this share of the page and it is a panel or the page itself. */
const MAX_SHARE = 0.3

/**
 * The closed balloon whose ground is under `seed`, with the lettering inside it
 * filled in, in `pixels` (straight RGBA, `w` × `h`), to be painted in the
 * seed's own colour.
 *
 * The ground is one colour reachable from the seed. It counts as a balloon only
 * if it is opaque, big enough, and small enough — a gutter or an open balloon
 * spills out over the page. The page edge closes it as an outline does, since a
 * balloon cut off by the trim is still a balloon. What it encloses is whatever
 * the outside of its box cannot reach without crossing it: the letters, which
 * are covered, and never the outline, which the outside touches.
 */
export function balloonWhiteout(pixels: Uint8ClampedArray, w: number, h: number, seed: Point): Whiteout | null {
  const sx = Math.floor(seed.x)
  const sy = Math.floor(seed.y)
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null
  const at = (sy * w + sx) * 4
  if (pixels[at + 3] !== 255) return null
  const r0 = pixels[at]!
  const g0 = pixels[at + 1]!
  const b0 = pixels[at + 2]!
  const ground = (x: number, y: number): boolean => {
    const i = (y * w + x) * 4
    return (
      pixels[i + 3] === 255 &&
      Math.abs(pixels[i]! - r0) <= TOLERANCE &&
      Math.abs(pixels[i + 1]! - g0) <= TOLERANCE &&
      Math.abs(pixels[i + 2]! - b0) <= TOLERANCE
    )
  }

  const filled = new Uint8Array(w * h)
  const maxArea = w * h * MAX_SHARE
  let area = 0
  let minX = sx
  let maxX = sx
  let minY = sy
  let maxY = sy
  // A scanline flood, as the wand's, that gives up the moment it can no longer
  // be a balloon — the pointer passes over gutters constantly.
  const stack: number[] = [sx, sy]
  while (stack.length > 0) {
    const y = stack.pop()!
    const x = stack.pop()!
    const row = y * w
    if (filled[row + x]) continue
    let left = x
    while (left > 0 && !filled[row + left - 1] && ground(left - 1, y)) left--
    let right = x
    while (right < w - 1 && !filled[row + right + 1] && ground(right + 1, y)) right++
    filled.fill(1, row + left, row + right + 1)
    area += right - left + 1
    if (area > maxArea) return null
    if (left < minX) minX = left
    if (right > maxX) maxX = right
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    for (const ny of [y - 1, y + 1]) {
      const nrow = ny * w
      let i = left
      while (i <= right) {
        if (filled[nrow + i] || !ground(i, ny)) {
          i++
          continue
        }
        stack.push(i, ny)
        while (i <= right && !filled[nrow + i] && ground(i, ny)) i++
      }
    }
  }
  if (area < MIN_AREA) return null

  // The box with a ring of one round it, so its border is outside throughout
  // and one flood from a corner reaches everything the balloon does not enclose.
  const bw = maxX - minX + 3
  const bh = maxY - minY + 3
  const groundAt = (px: number, py: number) => {
    const x = px + minX - 1
    const y = py + minY - 1
    return x >= minX && x <= maxX && y >= minY && y <= maxY && filled[y * w + x] === 1
  }
  const outside = new Uint8Array(bw * bh)
  const open: number[] = [0]
  outside[0] = 1
  while (open.length > 0) {
    const cell = open.pop()!
    const px = cell % bw
    const py = (cell - px) / bw
    for (const [nx, ny] of [
      [px - 1, py],
      [px + 1, py],
      [px, py - 1],
      [px, py + 1],
    ] as const) {
      if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue
      const next = ny * bw + nx
      if (outside[next] || groundAt(nx, ny)) continue
      outside[next] = 1
      open.push(next)
    }
  }

  const bounds = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
  const coverage = new Uint8Array(bounds.w * bounds.h)
  for (let y = 0; y < bounds.h; y++) {
    for (let x = 0; x < bounds.w; x++) {
      if (filled[(y + minY) * w + x + minX] || !outside[(y + 1) * bw + x + 1]) coverage[y * bounds.w + x] = 255
    }
  }
  return { bounds, coverage, color: rgbToHex(r0, g0, b0) }
}

export function whiteoutHolds(result: Whiteout, at: Point): boolean {
  const x = Math.floor(at.x) - result.bounds.x
  const y = Math.floor(at.y) - result.bounds.y
  return x >= 0 && y >= 0 && x < result.bounds.w && y < result.bounds.h && result.coverage[y * result.bounds.w + x] === 255
}
