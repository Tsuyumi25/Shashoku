<template>
  <!--
    Every region the last trip read, drawn over the artwork.

    Apart from `OcrOverlay`, which marks the one reading a pointer rests on:
    that mark is momentary and belongs to the list's ordering, these are a
    layer somebody switched on and left on. The two would fight over one
    component's props if they shared it.

    Nothing here is an object and nothing takes a pointer — a box is a
    measurement, and letting one be clicked would make it look like something
    the page holds.
  -->
  <svg class="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
    <polygon v-for="box in drawn" :key="box.key" :points="box.points" class="ocr-box" />
    <template v-if="middles">
      <template v-for="box in drawn" :key="`${box.key}-middle`">
        <polyline :points="box.across" class="ocr-middle" />
        <polyline :points="box.down" class="ocr-middle" />
      </template>
    </template>
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'


const props = defineProps<{
  /** In page pixels; the stage carries the view. */
  boxes: readonly { hash: string; x: number; y: number; w: number; h: number }[]
  /** Draw each box's two middle lines as well, edge to edge. */
  middles?: boolean
}>()

const points = (corners: number[][]) => corners.map(([x, y]) => `${x},${y}`).join(' ')

const drawn = computed(() =>
  props.boxes.map((box) => {
    const mx = box.x + box.w / 2
    const my = box.y + box.h / 2
    return {
      key: box.hash,
      // A polygon rather than a rect, for the same reason `OcrOverlay` uses one:
      // the stage may be turned.
      points: points([
        [box.x, box.y],
        [box.x + box.w, box.y],
        [box.x + box.w, box.y + box.h],
        [box.x, box.y + box.h],
      ]),
      across: points([
        [box.x, my],
        [box.x + box.w, my],
      ]),
      down: points([
        [mx, box.y],
        [mx, box.y + box.h],
      ]),
    }
  }),
)
</script>

<style scoped>
/* Stroked and not filled: a page has these over most of its balloons, and
   filled ones would stack into a wash that hides the artwork underneath — which
   is the thing being judged. */
.ocr-box {
  fill: none;
  stroke: oklch(0.65 0.19 285);
  stroke-width: 1.5;
  /* Screen pixels, whatever the stage is scaled to. */
  vector-effect: non-scaling-stroke;
}

.ocr-middle {
  fill: none;
  stroke: oklch(0.65 0.19 285);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  vector-effect: non-scaling-stroke;
}
</style>
