<template>
  <div class="flex flex-col gap-0.5">
    <div ref="trackEl" class="relative h-3 rounded-sm border border-input" :style="{ background: 'linear-gradient(to right, #000, #fff)' }" />
    <div class="relative h-2.5">
      <svg
        v-for="half in HALVES"
        :key="half.key"
        class="absolute top-0 h-2.5 w-[5px] cursor-ew-resize overflow-visible"
        viewBox="0 0 5 10"
        :style="handleStyle(half)"
        @pointerdown="(e) => grab(e, half)"
        @pointermove="drag"
        @pointerup="release"
        @pointercancel="release"
      >
        <polygon
          :points="half.side === 0 ? '5,0 5,10 0,10' : '0,0 5,10 0,10'"
          :fill="half.point === 'black' ? '#000' : '#fff'"
          stroke="var(--foreground)"
          stroke-width="0.75"
          stroke-linejoin="round"
        />
      </svg>
    </div>
    <div class="flex justify-between text-[11px] tabular-nums text-muted-foreground">
      <span>{{ pointText(shown.black) }}</span>
      <span>{{ pointText(shown.white) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import type { BlendRange } from '@shared/effects/types'
import { copyRange } from '@shared/effects/blendIf'

/**
 * One Blend If slider: a black point and a white point on a 0–255 strip.
 *
 * Each point is two halves lying on one another. Dragging a point moves both;
 * Alt on a point that is not split pulls out the half grabbed; a split point's
 * halves move alone. A point is never dragged past the other.
 */
const props = defineProps<{ range: BlendRange }>()
const emit = defineEmits<{ preview: [range: BlendRange]; commit: [range: BlendRange] }>()

type Point = 'black' | 'white'
interface Half {
  key: string
  point: Point
  /** 0 is the low half, drawn to the left; 1 the high half. */
  side: 0 | 1
}

const HALVES: readonly Half[] = [
  { key: 'black-0', point: 'black', side: 0 },
  { key: 'black-1', point: 'black', side: 1 },
  { key: 'white-0', point: 'white', side: 0 },
  { key: 'white-1', point: 'white', side: 1 },
]

const trackEl = useTemplateRef<HTMLDivElement>('trackEl')

/** The range being dragged, ahead of the effect the preview writes it into. */
const dragged = ref<BlendRange | null>(null)
const shown = computed(() => dragged.value ?? props.range)

let held: { half: Half; both: boolean; left: number; width: number } | null = null

function handleStyle(half: Half) {
  const at = (shown.value[half.point][half.side] / 255) * 100
  return { left: half.side === 0 ? `calc(${at}% - 5px)` : `${at}%` }
}

function pointText(pair: readonly [number, number]): string {
  return pair[0] === pair[1] ? String(pair[0]) : `${pair[0]}/${pair[1]}`
}

function grab(e: PointerEvent, half: Half) {
  const track = trackEl.value
  if (e.button !== 0 || !track) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  const rect = track.getBoundingClientRect()
  const pair = props.range[half.point]
  held = { half, both: pair[0] === pair[1] && !e.altKey, left: rect.left, width: rect.width }
  dragged.value = copyRange(props.range)
}

function drag(e: PointerEvent) {
  if (held === null || dragged.value === null) return
  const v = Math.round(Math.min(1, Math.max(0, (e.clientX - held.left) / held.width)) * 255)
  const next = copyRange(dragged.value)
  const { point, side } = held.half
  const pair = next[point]
  // The other point is the wall: black stays at or below white's low half,
  // white at or above black's high half.
  const floor = point === 'black' ? 0 : next.black[1]
  const ceiling = point === 'black' ? next.white[0] : 255
  if (held.both) {
    const width = pair[1] - pair[0]
    const lo = Math.min(Math.max(v - (side === 1 ? width : 0), floor), ceiling - width)
    pair[0] = lo
    pair[1] = lo + width
  } else if (side === 0) {
    pair[0] = Math.min(Math.max(v, floor), pair[1])
  } else {
    pair[1] = Math.min(Math.max(v, pair[0]), ceiling)
  }
  dragged.value = next
  emit('preview', next)
}

function release() {
  if (held === null) return
  held = null
  const done = dragged.value
  dragged.value = null
  if (done !== null) emit('commit', done)
}
</script>
