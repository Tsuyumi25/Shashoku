<template>
  <template v-for="p in placed" :key="p.thread.blockId">
    <div
      v-if="p.thread.blockId === threads.selected"
      class="tp-outline"
      :style="{ left: `${p.frame.x}px`, top: `${p.frame.y}px`, width: `${p.frame.w}px`, height: `${p.frame.h}px` }"
    />
    <button
      type="button"
      class="tp-pin"
      :class="!isOpen(p.thread) && 'tp-pin-done'"
      :title="isOpen(p.thread) ? '這一塊有未結的串' : '這一塊的串已結'"
      :style="{ left: `${p.frame.x + p.frame.w}px`, top: `${p.frame.y}px`, fontSize: `${basePx * 0.55}px` }"
      @pointerdown.stop
      @click="open(p.thread)"
    >
      {{ p.thread.entries.filter((e) => e.kind === 'note').length || '' }}
    </button>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Box } from '@shared/ocr/places'
import type { TextLayerEntry } from '@shared/page/types'
import { shownCodeOf } from '@shared/page/units'
import { isOpen, type Thread } from '@shared/threads/threads'
import { useLeftColumn } from '@/composables/useLeftColumn'
import { flipOf } from '@/lib/flip'
import { drawnLabel } from '@/lib/labelRaster'
import { typeSizeFor } from '@/lib/sourceCards'
import { useEditorStore } from '@/stores/editorStore'
import { useProjectStore } from '@/stores/projectStore'
import { useThreadStore } from '@/stores/threadStore'

const editor = useEditorStore()
const project = useProjectStore()
const threads = useThreadStore()
const column = useLeftColumn()

const page = computed(() => (editor.currentPageId === null ? undefined : project.pageById(editor.currentPageId)?.page))
const basePx = computed(() => (page.value ? typeSizeFor(page.value) : 12))

/** Measured from what the block reads as, slot resolved, as the translation cards measure it. */
function frameOf(entry: TextLayerEntry): Box {
  const body = entry.body
  const drawn = drawnLabel(shownCodeOf(entry), body.style, entry.effects, { x: body.x, y: body.y }, body.rotation, flipOf(body))
  return { x: drawn.center.x - drawn.box.w / 2, y: drawn.center.y - drawn.box.h / 2, w: drawn.box.w, h: drawn.box.h }
}

const placed = computed(() =>
  threads.ordered
    .filter((t) => t.pageId === editor.currentPageId)
    .flatMap((thread) => {
      const block = threads.blockOf(thread)
      return block ? [{ thread, frame: frameOf(block) }] : []
    }),
)

function open(thread: Thread) {
  column.show('text')
  if (editor.textSide !== thread.side) editor.setTextSide(thread.side)
  editor.revealLabel(thread.pageId, thread.blockId)
  threads.selected = thread.blockId
}
</script>

<style scoped>
/* The page's own pixels, as everything on the stage; hairlines stay one screen pixel through `--px`. */
.tp-outline {
  position: absolute;
  border: calc(2px * var(--px)) solid var(--primary);
  border-radius: 0.2em;
  pointer-events: none;
}
.tp-pin {
  position: absolute;
  display: grid;
  place-items: center;
  width: 2.2em;
  height: 2.2em;
  transform: translate(-0.2em, -100%);
  border-radius: 50% 50% 50% 0.15em;
  background: var(--primary);
  color: var(--primary-foreground);
  font-weight: 600;
  pointer-events: auto;
  box-shadow: 0 calc(1px * var(--px)) calc(4px * var(--px)) rgb(0 0 0 / 0.3);
}
.tp-pin-done {
  background: var(--popover);
  color: var(--muted-foreground);
  border: calc(1.5px * var(--px)) solid var(--muted-foreground);
}
</style>
