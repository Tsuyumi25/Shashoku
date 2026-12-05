import type {
  GroupLayerEntry,
  LayerEntry,
  RasterLayerEntry,
  TextLayerEntry,
} from './types'
import { PASS_THROUGH } from './types'
import type { TextSide } from './text'
import { isOnView } from './units'
import { engineStrokesFor } from '../effects/stroke'
import { glowOf, glowReach } from '../effects/glow'
import { toneOf } from '../effects/tone'
import { activeBlendIf } from '../effects/blendIf'

/**
 * How a page stacks, answered once.
 *
 * The canvas, the export compositor and the thumbnails all draw the same page
 * and have to agree about what goes over what — but none of them draws it the
 * same way: the canvas places screen-scale elements, the compositor writes into
 * a full-resolution buffer. What they can share is this, the order and the
 * blending, so the thing that could drift is computed in one place and the
 * drawing is left to each of them.
 */

interface StackNodeBase {
  /** Already resolved: never `PASS_THROUGH`, which is a containment rule rather than a way to draw. */
  blendMode: string
  opacity: number
}

export interface RasterStackNode extends StackNodeBase {
  kind: 'raster'
  entry: RasterLayerEntry
}

export interface TextStackNode extends StackNodeBase {
  kind: 'text'
  entry: TextLayerEntry
}

/**
 * A folder whose contents have to become one picture before its own blending
 * can apply — an offscreen buffer, in whatever form the consumer's medium takes.
 */
export interface BufferStackNode extends StackNodeBase {
  kind: 'buffer'
  entry: GroupLayerEntry
  children: StackNode[]
}

/**
 * A raster's or a text object's halo, as a node of its own right under it. Its
 * blend mode is the halo's, and blending reads what is under it — so it has to
 * be somewhere every medium can put it against the page, which is what a node
 * is. Carries its owner's entry, so a gesture holding the owner holds it too.
 */
export interface GlowStackNode extends StackNodeBase {
  kind: 'glow'
  entry: RasterLayerEntry | TextLayerEntry
}

export type StackNode = RasterStackNode | TextStackNode | BufferStackNode | GlowStackNode

/** The halo node an object needs under it, or null when it carries none that draws. */
function glowNodeOf(entry: RasterLayerEntry | TextLayerEntry): GlowStackNode | null {
  const glow = glowOf(entry.effects)
  if (glow === null || glowReach(glow) === 0) return null
  return { kind: 'glow', entry, opacity: entry.opacity, blendMode: glow.blendMode }
}

/**
 * Whether a folder costs a buffer. Pass-through at full opacity with nothing
 * grown from its edge is the one case that does not, which is why it is the
 * default a new folder gets: an ordinary folder is pure containment and should
 * cost nothing to draw. A stroke, a halo or a screentone is made from the
 * contents as one picture, so it needs that picture as much as an opacity does.
 */
function needsBuffer(folder: GroupLayerEntry): boolean {
  return (
    folder.blendMode !== PASS_THROUGH ||
    folder.opacity !== 1 ||
    engineStrokesFor(folder.effects).length > 0 ||
    glowReach(glowOf(folder.effects)) > 0 ||
    toneOf(folder.effects) !== null ||
    activeBlendIf(folder.effects) !== null
  )
}

/**
 * The page as it is drawn, bottom first.
 *
 * Hiding is inherited: a folder that is off takes everything under it with it,
 * whatever those objects say about themselves. A folder that needs no buffer
 * disappears into whatever holds it, so the common page comes back flat.
 *
 * ⭐ Only one side's blocks, and of the translation only one face's. What a
 * page exports as is always one face, and the artwork's own words are a second
 * page laid over the same drawing — two in one stack would draw both at once.
 * Asked for rather than assumed, so a caller that means the translation
 * whatever the interface is showing has to say so.
 */
export function pageStack(layers: readonly LayerEntry[], side: TextSide, face: string): StackNode[] {
  const out: StackNode[] = []
  for (const entry of layers) {
    if (!entry.visible) continue
    if (entry.kind === 'raster') {
      const glow = glowNodeOf(entry)
      if (glow) out.push(glow)
      out.push({ kind: 'raster', entry, opacity: entry.opacity, blendMode: entry.blendMode })
      continue
    }
    if (entry.kind === 'text') {
      if (!isOnView(entry, side, face)) continue
      const glow = glowNodeOf(entry)
      if (glow) out.push(glow)
      out.push({ kind: 'text', entry, opacity: entry.opacity, blendMode: entry.blendMode })
      continue
    }
    const children = pageStack(entry.children, side, face)
    if (!needsBuffer(entry)) {
      out.push(...children)
      continue
    }
    // A buffer with nothing in it draws nothing, and every consumer would
    // otherwise have to allocate one to find that out.
    if (children.length === 0) continue
    out.push({
      kind: 'buffer',
      entry,
      children,
      opacity: entry.opacity,
      blendMode: entry.blendMode === PASS_THROUGH ? 'normal' : entry.blendMode,
    })
  }
  return out
}

/**
 * The stack with every text object taken out, buffers walked into. A view of
 * the page, not a change to it: nothing an object says about its own
 * visibility is read or written, so putting the text back puts back exactly
 * what was showing.
 */
export function withoutText(nodes: readonly StackNode[]): StackNode[] {
  const out: StackNode[] = []
  for (const node of nodes) {
    if (node.kind === 'text' || (node.kind === 'glow' && node.entry.kind === 'text')) continue
    out.push(node.kind === 'buffer' ? { ...node, children: withoutText(node.children) } : node)
  }
  return out
}

/**
 * The artwork as it arrived: the bottom raster, folders walked into. A new page
 * puts its base map there, locked and byte for byte the source file, so this is
 * the original unless someone has unlocked it and painted on it or slid another
 * layer under it — and OCR reads the same layer, so both go wrong together.
 */
export function bottomRaster(layers: readonly LayerEntry[]): RasterLayerEntry | null {
  for (const entry of layers) {
    if (entry.kind === 'raster') return entry
    if (entry.kind === 'group') {
      const found = bottomRaster(entry.children)
      if (found) return found
    }
  }
  return null
}

/**
 * The page as only its original, for looking at what the artwork said before
 * anything was done to it. Drawn plainly whatever its own flags say: hiding or
 * dimming the base map is a choice about the work, not about the original.
 */
export function originalStack(layers: readonly LayerEntry[]): StackNode[] {
  const base = bottomRaster(layers)
  return base === null ? [] : [{ kind: 'raster', entry: base, blendMode: 'normal', opacity: 1 }]
}

/** Every text object that will be drawn, in drawing order, buffers walked into. */
export function stackedTextNodes(nodes: readonly StackNode[]): TextStackNode[] {
  const out: TextStackNode[] = []
  for (const node of nodes) {
    if (node.kind === 'text') out.push(node)
    else if (node.kind === 'buffer') out.push(...stackedTextNodes(node.children))
  }
  return out
}

/**
 * Every raster layer that will be drawn, in drawing order, buffers walked into.
 *
 * Read from the stack rather than the tree because that is what makes hiding
 * inherited here too: a layer inside a folder that is off is not on the page,
 * and a frame around it would be a handle on nothing.
 */
export function stackedRasterNodes(nodes: readonly StackNode[]): RasterStackNode[] {
  const out: RasterStackNode[] = []
  for (const node of nodes) {
    if (node.kind === 'raster') out.push(node)
    else if (node.kind === 'buffer') out.push(...stackedRasterNodes(node.children))
  }
  return out
}
