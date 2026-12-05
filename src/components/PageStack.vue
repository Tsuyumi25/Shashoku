<template>
  <div v-for="segment in segments" :key="segment.key" class="absolute inset-0" :style="styleFor(segment)">
    <StackRun
      v-if="segment.kind === 'run'"
      :nodes="segment.nodes"
      :bitmaps="bitmaps"
      :container="container"
      :view="view"
      :place="placeFor(segment)"
      :overlay="overlayFor(segment)"
      :joined="joined"
    />
    <StackPicture
      v-else-if="segment.kind === 'picture' || segment.kind === 'backdrop'"
      :nodes="segment.kind === 'picture' ? segment.node.children : segment.nodes"
      :effects="segment.kind === 'picture' ? segment.node.entry.effects : []"
      :bitmaps="bitmaps"
      :container="container"
      :view="view"
      :page="page"
      :held="held"
      :joined="joined"
    />
    <PageStack
      v-else
      :nodes="segment.node.children"
      :bitmaps="bitmaps"
      :container="container"
      :view="view"
      :page="page"
      :held="held"
      :joined="joined"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { CSSProperties } from 'vue'
import type { TextLayerEntry } from '@shared/page/types'
import type { StackNode } from '@shared/page/stack'
import StackRun from '@/components/StackRun.vue'
import StackPicture from '@/components/StackPicture.vue'
import type { LayerBitmaps } from '@/composables/useLayerBitmaps'
import { stackSegments, type StackSegment } from '@/lib/stackSegments'
import type { ViewTransform } from '@/lib/coords'
import type { LayerPlacement } from '@/lib/layerTransform'
import { useStrokeOverlayStore, type StrokeOverlay } from '@/stores/strokeOverlayStore'

/**
 * A page's stack as elements, in the order the browser paints siblings — which
 * is the order the tree asked for. Recursive because a folder that carries
 * blending of its own has to become one picture before that blending applies,
 * and an isolated box is what the browser calls that.
 *
 * Deliberately not a compositor. The order and the blending come from
 * `pageStack`, which the export path reads too; what is here is only the
 * translation of that answer into this medium.
 */
const props = defineProps<{
  nodes: readonly StackNode[]
  /** This page's decoded layers, held above the cut so re-cutting costs nothing. */
  bitmaps: LayerBitmaps
  /** The viewport, which is what a raster canvas is sized to. */
  container: { w: number; h: number }
  view: ViewTransform
  /** The page's own size, which a folder drawn as one picture is buffered at. */
  page: { w: number; h: number }
  /**
   * The layers a gesture is on and where it has taken each. They are held out
   * of their runs so the transform reaches each alone, and go back into one the
   * moment the gesture is let go.
   */
  held: ReadonlyMap<string, LayerPlacement>
  /**
   * For each text object on the page, the ones under it its stroke stays off.
   * Worked out over the whole page, because the two need not share a folder
   * or a canvas. See `joinedBelow`.
   */
  joined: ReadonlyMap<string, readonly TextLayerEntry[]>
}>()

const stroke = useStrokeOverlayStore()

/**
 * A gesture and a stroke both want their layer on a canvas of its own. One hand
 * cannot be doing both at once, but a stroke's tail outlives the hand that drew
 * it — so both are named, and the one that has just finished keeps its canvas
 * until its write has landed.
 */
const segments = computed(() => {
  const alone = new Set<string>()
  for (const id of props.held.keys()) alone.add(id)
  if (stroke.layerId !== null) alone.add(stroke.layerId)
  return stackSegments(props.nodes, alone)
})

function placeFor(segment: StackSegment): LayerPlacement | undefined {
  if (segment.kind !== 'run' || segment.nodes.length !== 1) return undefined
  return props.held.get(segment.nodes[0].entry.id)
}

/**
 * The stroke in progress, for the run that is the layer it is being drawn on.
 *
 * Given out here rather than read where it is drawn, so that the one place
 * deciding a run is alone is also the place that moves its opacity off the
 * canvas — see `styleFor`.
 */
function overlayFor(segment: StackSegment): StrokeOverlay | undefined {
  if (segment.kind !== 'run' || segment.nodes.length !== 1) return undefined
  return stroke.overlayFor(segment.nodes[0].entry.id) ?? undefined
}

/**
 * The blend-mode allowlist is the CSS vocabulary on purpose, and `pageStack`
 * has already resolved away the one value CSS does not have.
 */
function asBlendMode(mode: string): CSSProperties['mixBlendMode'] {
  return mode as CSSProperties['mixBlendMode']
}

function styleFor(segment: StackSegment): CSSProperties {
  // Drawn by this code with every node's own blending already in it, and
  // lying at the bottom of the page: nothing is left for CSS to do.
  if (segment.kind === 'backdrop') return {}
  if (segment.kind === 'run') {
    // Every object's opacity is already drawn in, so only a blend mode is left
    // for CSS to apply — and it applies against the page, which is what a
    // shared canvas could not have given it.
    const style: CSSProperties =
      segment.blendMode === 'normal' ? {} : { mixBlendMode: asBlendMode(segment.blendMode) }
    /*
     * With one exception: a layer under a stroke has its opacity here instead.
     * The stroke is drawn onto the layer inside that canvas, and the two are
     * one picture that the opacity applies to once — drawn in separately they
     * would each be faded, and the rim where they overlap would come out
     * lighter than the release then makes it.
     */
    if (overlayFor(segment)) style.opacity = segment.nodes[0].opacity
    return style
  }
  const { opacity, blendMode } = segment.node
  const style: CSSProperties = { opacity }
  if (blendMode !== 'normal') style.mixBlendMode = asBlendMode(blendMode)
  // Isolating is what makes it a buffer: what is inside blends among itself
  // and meets the page only through this box.
  style.isolation = 'isolate'
  return style
}
</script>
