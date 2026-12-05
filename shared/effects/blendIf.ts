import type { BlendIfBand, BlendIfChannel, BlendIfEffect, BlendRange, LayerEffect } from './types'
import { BLEND_IF_CHANNELS } from './types'

export const FULL_RANGE: BlendRange = { black: [0, 0], white: [255, 255] }

/**
 * Spelled out rather than `structuredClone`, which throws on the reactive
 * proxies a node's effects are read through.
 */
export function copyRange(r: BlendRange): BlendRange {
  return { black: [r.black[0], r.black[1]], white: [r.white[0], r.white[1]] }
}

export function copyBand(b: BlendIfBand): BlendIfBand {
  return { self: copyRange(b.self), under: copyRange(b.under) }
}

export function copyBlendIf(b: BlendIfEffect): BlendIfEffect {
  return {
    kind: 'blendIf',
    bands: Object.fromEntries(BLEND_IF_CHANNELS.map((c) => [c, copyBand(b.bands[c])])) as Record<
      BlendIfChannel,
      BlendIfBand
    >,
  }
}

export function fullBlendIf(): BlendIfEffect {
  const full = { self: FULL_RANGE, under: FULL_RANGE }
  return copyBlendIf({ kind: 'blendIf', bands: { gray: full, red: full, green: full, blue: full } })
}

export function isFullRange(r: BlendRange): boolean {
  return r.black[0] === 0 && r.black[1] === 0 && r.white[0] === 255 && r.white[1] === 255
}

export function isFullBand(b: BlendIfBand): boolean {
  return isFullRange(b.self) && isFullRange(b.under)
}

export function blendIfOf(effects: readonly LayerEffect[]): BlendIfEffect | null {
  return effects.find((e): e is BlendIfEffect => e.kind === 'blendIf') ?? null
}

export function withBlendIf(effects: readonly LayerEffect[], blendIf: BlendIfEffect | null): LayerEffect[] {
  const rest = effects.filter((e) => e.kind !== 'blendIf')
  return blendIf === null ? rest : [...rest, blendIf]
}

/** The node's Blend If when some slider has moved, null when it hides nothing. */
export function activeBlendIf(effects: readonly LayerEffect[]): BlendIfEffect | null {
  const blendIf = blendIfOf(effects)
  return blendIf !== null && BLEND_IF_CHANNELS.some((c) => !isFullBand(blendIf.bands[c])) ? blendIf : null
}

/**
 * How much of a value shows through one slider, 0–1.
 *
 * A split point counts both of its ends, the way Photoshop fades one in an
 * 8-bit document: under a black point split at 10/20, 10 already shows at
 * 1/11 and 20 in full. An unsplit point is a hard cut.
 */
export function rangeWeight(r: BlendRange, v: number): number {
  const ramp = (lo: number, hi: number, x: number) =>
    hi <= lo ? (x >= lo ? 1 : 0) : Math.min(1, Math.max(0, (x - lo + 1) / (hi - lo + 1)))
  return ramp(r.black[0], r.black[1], v) * ramp(255 - r.white[1], 255 - r.white[0], 255 - v)
}

/**
 * Blend If's gray: (30 R + 59 G + 11 B) / 100 with a half rounded down, which
 * is what Photoshop measures as — pure red 66 passes a black point at 20 and 65
 * does not. Rec. 601 luma lands a level off in places.
 */
export function blendIfGray(r: number, g: number, b: number): number {
  return Math.floor((30 * r + 59 * g + 11 * b + 49) / 100)
}

/** One side's sliders answered for every level, or null for a slider at its ends. */
type SideTables = Record<BlendIfChannel, Float32Array | null>

function tablesOf(blendIf: BlendIfEffect, side: 'self' | 'under'): SideTables | null {
  const tables = {} as SideTables
  let any = false
  for (const channel of BLEND_IF_CHANNELS) {
    const range = blendIf.bands[channel][side]
    if (isFullRange(range)) {
      tables[channel] = null
      continue
    }
    const table = new Float32Array(256)
    for (let v = 0; v < 256; v++) table[v] = rangeWeight(range, v)
    tables[channel] = table
    any = true
  }
  return any ? tables : null
}

function weigh(t: SideTables, px: Uint8ClampedArray, i: number): number {
  const r = px[i]!
  const g = px[i + 1]!
  const b = px[i + 2]!
  let k = 1
  if (t.gray) k *= t.gray[blendIfGray(r, g, b)]!
  if (t.red) k *= t.red[r]!
  if (t.green) k *= t.green[g]!
  if (t.blue) k *= t.blue[b]!
  return k
}

/**
 * Takes the node back out of `out` wherever its Blend If hides it.
 *
 * `out` is the backdrop with the node drawn, `before` the backdrop without it
 * and `own` the node's content alone, all straight-alpha RGBA of one size.
 * Pulling `out` back towards `before` by the weight is the same picture as
 * drawing the node at that fraction of its alpha, because every blend mode's
 * result is linear in the source alpha. Where the node has no content of its
 * own — a halo out past it — only what is beneath is asked.
 *
 * Answers whether anything changed, so a caller can skip writing back pixels it
 * would only round-trip.
 */
export function applyBlendIf(
  out: Uint8ClampedArray,
  before: Uint8ClampedArray,
  own: Uint8ClampedArray,
  blendIf: BlendIfEffect,
): boolean {
  const self = tablesOf(blendIf, 'self')
  const under = tablesOf(blendIf, 'under')
  let changed = false
  for (let i = 0; i < out.length; i += 4) {
    let k = 1
    if (self !== null && own[i + 3]! > 0) k = weigh(self, own, i)
    if (under !== null && k > 0 && before[i + 3]! > 0) k *= weigh(under, before, i)
    if (k >= 1) continue
    changed = true
    const ba = before[i + 3]! / 255
    const pa = out[i + 3]! / 255
    const a = ba + (pa - ba) * k
    if (a <= 0) {
      out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0
      continue
    }
    out[i] = (before[i]! * ba + (out[i]! * pa - before[i]! * ba) * k) / a
    out[i + 1] = (before[i + 1]! * ba + (out[i + 1]! * pa - before[i + 1]! * ba) * k) / a
    out[i + 2] = (before[i + 2]! * ba + (out[i + 2]! * pa - before[i + 2]! * ba) * k) / a
    out[i + 3] = a * 255
  }
  return changed
}
