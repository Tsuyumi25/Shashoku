<template>
  <canvas ref="canvasEl" class="pointer-events-none absolute inset-0 h-full w-full" />
</template>

<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from 'vue'
import { useDevicePixelRatio } from '@vueuse/core'
import { stackedRasterNodes, type StackNode } from '@shared/page/stack'
import type { LayerEffect } from '@shared/effects/types'
import type { TextLayerEntry } from '@shared/page/types'
import { useCanvasLabel } from '@/composables/useCanvasLabel'
import type { LayerBitmaps } from '@/composables/useLayerBitmaps'
import { applyViewTransform, type ViewTransform } from '@/lib/coords'
import { paintPieces } from '@/lib/explode/pieces'
import { sampleSource } from '@/lib/fontSampleCache'
import { paintLabel, paintLabelGlow } from '@/lib/labelRaster'
import type { EffectedLayer } from '@/lib/layerEffects'
import { pictureWithEffects } from '@/lib/layerEffects'
import type { LayerPlacement } from '@/lib/layerTransform'
import { context2d, drawStack } from '@/lib/pageComposite'
import { useExplodeStore } from '@/stores/explodeStore'
import { useRasterStore } from '@/stores/rasterStore'
import { useStrokeOverlayStore } from '@/stores/strokeOverlayStore'

/**
 * A run of the stack drawn as the one picture it makes: a folder whose effects
 * are grown from its contents, or everything under a node that reads the
 * pixels beneath it.
 *
 * Built by `drawStack`, the same code the export runs, so what is on screen is
 * what is in the file. What the canvas has and the export does not — a layer
 * under a gesture, a stroke still in the hand — is handed to it, so the picture
 * follows a member while it moves.
 */
const props = defineProps<{
  nodes: readonly StackNode[]
  /** Grown from the finished picture: a folder's own effects, or none. */
  effects: readonly LayerEffect[]
  bitmaps: LayerBitmaps
  container: { w: number; h: number }
  view: ViewTransform
  /** The page's own size, which the picture's buffer is. */
  page: { w: number; h: number }
  held: ReadonlyMap<string, LayerPlacement>
  /** For each text object, the ones under it its stroke stays off. See `joinedBelow`. */
  joined: ReadonlyMap<string, readonly TextLayerEntry[]>
}>()

const { pixelRatio } = useDevicePixelRatio()
const raster = useRasterStore()
const explode = useExplodeStore()
const stroke = useStrokeOverlayStore()
const labels = useCanvasLabel()

const canvasEl = useTemplateRef<HTMLCanvasElement>('canvasEl')

const members = computed(() => new Set(stackedRasterNodes(props.nodes).map((n) => n.entry.id)))

/**
 * The cache. A band costs a distance field over everything the picture covers,
 * and a repaint happens on every pan and zoom — so only what the picture is
 * made of is tracked here, and a brush on a layer outside it is not.
 */
const picture = computed<EffectedLayer>(() => {
  void props.bitmaps.revision.value
  for (const id of members.value) {
    void raster.liveLayer(id)
    void raster.writesTo(id)
  }
  const drawing = stroke.layerId !== null && members.value.has(stroke.layerId)
  if (drawing) void stroke.revision
  const held = new Map([...props.held].filter(([id]) => members.value.has(id)))

  const { w, h } = props.page
  const buffer = new OffscreenCanvas(w, h)
  drawStack(context2d(buffer), props.nodes, {
    page: props.page,
    rasters: props.bitmaps,
    liveLayer: (id) => raster.liveLayer(id),
    place: (id) => held.get(id),
    overlay: (id) => (drawing ? stroke.overlayFor(id) : null),
    drawText: (ctx, node, part) => {
      const drawn = labels.labelOf(node.entry)
      if (!drawn.sample) return
      const under = props.joined.get(node.entry.id)
      const picture = (under && labels.joinedOf(node.entry, under)) ?? sampleSource(drawn.sample)
      if (part === 'halo') paintLabelGlow(ctx, drawn, picture)
      else paintLabel(ctx, drawn, picture)
    },
  })
  return pictureWithEffects(buffer, props.effects) ?? { canvas: buffer, frame: { x: 0, y: 0, w, h } }
})

function paint() {
  const cv = canvasEl.value
  const ctx = cv?.getContext('2d')
  if (!cv || !ctx) return
  if (frame !== null) {
    cancelAnimationFrame(frame)
    frame = null
  }
  const dpr = pixelRatio.value
  const w = Math.max(1, Math.round(props.container.w * dpr))
  const h = Math.max(1, Math.round(props.container.h * dpr))
  if (cv.width !== w || cv.height !== h) {
    cv.width = w
    cv.height = h
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, cv.width, cv.height)
  const { canvas, frame: at } = picture.value
  paintPieces(ctx, props.view, pieces.value, dpr, (view) => {
    applyViewTransform(ctx, view, dpr)
    ctx.drawImage(canvas, at.x, at.y, at.w, at.h)
  })
}

const pieces = computed(() => explode.piecesOf(props.view))
watch(pieces, schedulePaint)

let frame: number | null = null
function schedulePaint() {
  if (frame !== null) return
  frame = requestAnimationFrame(() => {
    frame = null
    paint()
  })
}

watch(picture, schedulePaint)
watch(() => [props.view, pixelRatio.value] as const, schedulePaint, { deep: true })
// Painted now for the reason `StackRun` gives.
watch(() => props.container, paint, { deep: true, flush: 'post' })
onMounted(paint)
</script>
