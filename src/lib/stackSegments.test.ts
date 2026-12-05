import { describe, expect, it } from 'vitest'
import type { GroupLayerEntry, RasterLayerEntry, TextLayerEntry } from '@shared/page/types'
import type { StackNode } from '@shared/page/stack'
import type { LayerEffect } from '@shared/effects/types'
import { fullBlendIf } from '@shared/effects/blendIf'
import { stackSegments } from '@/lib/stackSegments'
import { DEFAULT_TEXT_STYLE } from '@shared/text-style/types'
import { blankTranslationBlock } from '@shared/page/schema'

function raster(id: string, blendMode = 'normal', opacity = 1): StackNode {
  const entry: RasterLayerEntry = {
    kind: 'raster',
    id,
    name: id,
    visible: true,
    locked: false,
    opacity,
    blendMode,
    effects: [],
    file: `${id}.png`,
    x: 0,
    y: 0,
    w: 4,
    h: 4,
    alphaLocked: false,
  }
  return { kind: 'raster', entry, opacity, blendMode }
}

function text(id: string, blendMode = 'normal', opacity = 1): StackNode {
  const entry: TextLayerEntry = blankTranslationBlock(id, 'f', DEFAULT_TEXT_STYLE)
  entry.opacity = opacity
  entry.blendMode = blendMode
  entry.body.lines = [id]
  return { kind: 'text', entry, opacity, blendMode }
}

function buffer(id: string, children: StackNode[], over: Partial<GroupLayerEntry> = {}): StackNode {
  const entry: GroupLayerEntry = {
    kind: 'group',
    id,
    name: id,
    visible: true,
    locked: false,
    opacity: 0.5,
    blendMode: 'normal',
    effects: [],
    children: [],
    ...over,
  }
  return { kind: 'buffer', entry, children, opacity: entry.opacity, blendMode: 'normal' }
}

describe('stackSegments', () => {
  it('has nothing to draw for an empty stack', () => {
    expect(stackSegments([])).toEqual([])
  })

  /**
   * The reason this function exists: a screen-sized canvas is tens of megabytes,
   * and a page of erase patches would otherwise want one each.
   */
  it('gathers neighbouring plain rasters onto one canvas', () => {
    const segments = stackSegments([raster('a'), raster('b'), raster('c')])
    expect(segments).toHaveLength(1)
    expect(segments[0].kind === 'run' && segments[0].nodes.map((n) => n.entry.id)).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('keeps a fading raster in the run, since its opacity is drawn in', () => {
    const segments = stackSegments([raster('a'), raster('b', 'normal', 0.5)])
    expect(segments).toHaveLength(1)
  })

  /**
   * A blend mode reads the backdrop, and a shared canvas has none — the page
   * under it is not in that canvas. So one that blends is drawn on its own,
   * where CSS can blend it against what is really behind it.
   */
  it('gives a raster that blends a canvas of its own', () => {
    const segments = stackSegments([raster('a'), raster('b', 'multiply'), raster('c')])
    expect(segments.map((s) => s.kind)).toEqual(['run', 'run', 'run'])
    expect(segments.map((s) => s.blendMode)).toEqual(['normal', 'multiply', 'normal'])
    expect(segments[1].kind === 'run' && segments[1].nodes).toHaveLength(1)
  })

  it('does not gather two rasters that blend the same way', () => {
    const segments = stackSegments([raster('a', 'multiply'), raster('b', 'multiply')])
    expect(segments).toHaveLength(2)
  })

  /**
   * What drives the element count is the blend mode, not what kind of object
   * it is: a shared canvas has no page in it, so only something that reads the
   * backdrop needs an element CSS can blend. Text has no such need, and giving
   * it one anyway cost a viewport-sized canvas per label.
   */
  it('gathers text into the run alongside the rasters around it', () => {
    const segments = stackSegments([raster('a'), text('t'), raster('b')])
    expect(segments).toHaveLength(1)
    expect(segments[0].kind === 'run' && segments[0].nodes.map((n) => n.entry.id)).toEqual([
      'a',
      't',
      'b',
    ])
  })

  it('gives text that blends an element of its own, exactly as a raster gets one', () => {
    const segments = stackSegments([raster('a'), text('t', 'multiply'), raster('b')])
    expect(segments.map((s) => s.kind)).toEqual(['run', 'run', 'run'])
    expect(segments.map((s) => s.blendMode)).toEqual(['normal', 'multiply', 'normal'])
  })

  it('keeps a fading text object in the run, since its opacity is drawn in', () => {
    const segments = stackSegments([raster('a'), text('t', 'normal', 0.5)])
    expect(segments).toHaveLength(1)
  })

  it('gathers text with text', () => {
    const segments = stackSegments([text('s'), text('t')])
    expect(segments).toHaveLength(1)
  })

  it('names each segment by its first entry, so the panel can key on it', () => {
    const segments = stackSegments([raster('a'), raster('b'), text('t', 'multiply')])
    expect(segments.map((s) => s.key)).toEqual(['a', 't'])
  })

  it('leaves a folder that only fades or blends to the browser to isolate', () => {
    const segments = stackSegments([buffer('g', [raster('a')])])
    expect(segments.map((s) => s.kind)).toEqual(['buffer'])
  })

  it('draws a folder with a stroke as one picture, since its outline is grown from pixels', () => {
    const stroke = { kind: 'stroke', width: 3, color: '#ffffff', position: 'outside' } as const
    const segments = stackSegments([raster('a'), buffer('g', [raster('b')], { effects: [stroke] }), raster('c')])
    expect(segments.map((s) => s.kind)).toEqual(['run', 'picture', 'run'])
  })

  describe('a node that reads what is under it', () => {
    const blendIf = (): LayerEffect => {
      const b = fullBlendIf()
      b.bands.gray.under = { black: [40, 40], white: [255, 255] }
      return b
    }
    const reading = (id: string): StackNode => {
      const node = raster(id)
      node.entry.effects = [blendIf()]
      return node
    }

    /** Blend If needs the backdrop's pixels, which an element the browser composites never hands out. */
    it('draws everything up to it as one picture, and what is above as before', () => {
      const segments = stackSegments([raster('a'), reading('b'), raster('c'), raster('d')])
      expect(segments.map((s) => s.kind)).toEqual(['backdrop', 'run'])
      expect(segments[0].kind === 'backdrop' && segments[0].nodes.map((n) => n.entry.id)).toEqual(['a', 'b'])
    })

    it('swallows the folder that holds one', () => {
      const segments = stackSegments([raster('a'), buffer('g', [reading('b')]), raster('c')])
      expect(segments.map((s) => s.kind)).toEqual(['backdrop', 'run'])
    })

    it('leaves the page alone while every slider is at its end', () => {
      const node = raster('b')
      node.entry.effects = [fullBlendIf()]
      expect(stackSegments([raster('a'), node]).map((s) => s.kind)).toEqual(['run'])
    })
  })

  describe('with layers held aside', () => {
    /**
     * A dragged layer is offset by a transform on its element, so it has to be
     * the only thing that element draws — otherwise its neighbours travel with
     * it.
     */
    it('gives the held layer an element of its own', () => {
      const segments = stackSegments([raster('a'), raster('b'), raster('c')], new Set(['b']))
      expect(segments.map((s) => s.kind)).toEqual(['run', 'run', 'run'])
      expect(segments.map((s) => s.key)).toEqual(['a', 'b', 'c'])
      expect(segments[1].kind === 'run' && segments[1].nodes).toHaveLength(1)
    })

    it("closes the run behind it, so what follows does not join the held layer", () => {
      const segments = stackSegments([raster('a'), raster('b')], new Set(['a']))
      expect(segments).toHaveLength(2)
      expect(segments[0].kind === 'run' && segments[0].nodes).toHaveLength(1)
    })

    it('leaves the rest of the page gathered as it was', () => {
      const segments = stackSegments([raster('a'), raster('b'), raster('c'), raster('d')], new Set(['a']))
      expect(segments).toHaveLength(2)
      expect(segments[1].kind === 'run' && segments[1].nodes.map((n) => n.entry.id)).toEqual([
        'b',
        'c',
        'd',
      ])
    })

    it('holds nothing aside for an id that is not on this page', () => {
      expect(stackSegments([raster('a'), raster('b')], new Set(['gone']))).toHaveLength(1)
    })

    it('holds nothing aside when nothing is being held', () => {
      expect(stackSegments([raster('a'), raster('b')], new Set())).toHaveLength(1)
    })

    /**
     * A stroke's write waits on a handover, so the layer it was drawn on keeps
     * its canvas past the release — long enough for a hand to have grabbed
     * another one. Both are held aside or the paint comes off screen.
     */
    it('gives each of two held layers an element of its own', () => {
      const segments = stackSegments(
        [raster('a'), raster('b'), raster('c'), raster('d')],
        new Set(['b', 'd']),
      )
      expect(segments.map((s) => s.key)).toEqual(['a', 'b', 'c', 'd'])
      expect(segments.every((s) => s.kind === 'run' && s.nodes.length === 1)).toBe(true)
    })
  })
})
