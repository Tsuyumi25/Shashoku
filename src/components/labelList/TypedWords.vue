<template>
  <canvas
    ref="canvasEl"
    class="typed"
    :width="cw"
    :height="ch"
    :style="{ width: `${w}px`, aspectRatio: `${w} / ${h}` }"
    @contextrestored="paint"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import type { TextLayerEntry } from '@shared/page/types'
import { shownCodeOf } from '@shared/page/units'
import { sampleSource } from '@/lib/fontSampleCache'
import { drawnLabel, drawnLabelSize, type DrawnLabel } from '@/lib/labelRaster'
import { textProjection } from '@/lib/textProjection'
import { whenSeen } from '@/lib/whenSeen'

/**
 * A row's words as the typesetter draws them — the object's face, colour and
 * strokes — but set in rows whatever way the object runs, so a list of them
 * keeps one reading direction and an even height.
 *
 * Drawn at the object's own size and shown smaller, as the shelf's pieces are:
 * the strokes then shrink with the glyphs instead of having to be scaled apart.
 *
 * Painted straight into a canvas, as the page is. Measured in Electron 43 over
 * a 418-row chapter: an encoded `<img>` cost 1.2 ms a row and arrived frames
 * later, PNG being encoded in idle time; scrolling the same rows as canvases
 * cost no more per frame than as images.
 */
const props = withDefaults(defineProps<{ entry: TextLayerEntry; em?: number }>(), { em: 18 })

const canvasEl = useTemplateRef<HTMLCanvasElement>('canvasEl')
const dpr = window.devicePixelRatio || 1
const seen = ref(false)

const code = computed(() => shownCodeOf(props.entry))
const style = computed(() => ({ ...props.entry.body.style, direction: 'horizontal' as const }))
const effects = computed(() => props.entry.effects ?? [])
const size = computed(() => drawnLabelSize(code.value, style.value, effects.value) ?? { width: 40, height: 20 })
const scale = computed(() => props.em / Math.max(1, style.value.fontSizePx))
const w = computed(() => Math.max(8, size.value.width * scale.value))
const h = computed(() => Math.max(8, size.value.height * scale.value))
const cw = computed(() => Math.ceil(w.value * dpr))
const ch = computed(() => Math.ceil(h.value * dpr))

let drawn: DrawnLabel | null = null

function paint() {
  const el = canvasEl.value
  if (!seen.value || !el) return
  const ctx = el.getContext('2d')
  if (!ctx) return
  drawn = drawnLabel(code.value, style.value, effects.value, { x: 0, y: 0 })
  ctx.clearRect(0, 0, el.width, el.height)
  if (!drawn.sample) return
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(sampleSource(drawn.sample), 0, 0, el.width, el.height)
}

let stopWatching: (() => void) | null = null
onMounted(() => {
  stopWatching = whenSeen(canvasEl.value!, () => {
    seen.value = true
  })
})
onBeforeUnmount(() => stopWatching?.())
// After the patch: a new width or height clears the canvas, so the paint follows it.
watch([seen, code, style, effects, cw, ch], paint, { flush: 'post' })

/** Which character a client point is nearest to the near side of, in the plain words. */
function indexAt(clientX: number, clientY: number): number | null {
  const sample = drawn?.sample
  const rect = canvasEl.value?.getBoundingClientRect()
  if (!drawn || !sample || !rect || rect.width === 0 || rect.height === 0) return null
  const projection = textProjection({
    text: drawn.plain,
    clusters: sample.clusters,
    vertical: false,
    padding: sample.padding,
    crossExtent: sample.image.height,
  })
  return projection.indexAt(
    ((clientX - rect.left) * sample.image.width) / rect.width,
    ((clientY - rect.top) * sample.image.height) / rect.height,
  )
}

defineExpose({ indexAt })
</script>

<style scoped>
/* Laid out at its measured size from the start, so rows do not jump when the drawing lands. */
.typed {
  display: block;
  max-width: 100%;
}
</style>
