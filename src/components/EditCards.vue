<template>
  <template v-for="p in placed" :key="p.edit.id">
    <div class="ed-outline" :class="[`ed-${p.edit.status}`, p.edit.id === edits.cursor && 'ed-outline-on']" :style="boxStyle(p.frame)" />

    <button
      type="button"
      class="ed-badge"
      :class="`ed-badge-${p.edit.status}`"
      :title="p.edit.reason ?? 'agent 的修正'"
      :style="{ left: `${p.frame.x + p.frame.w}px`, top: `${p.frame.y}px`, fontSize: `${basePx}px` }"
      @pointerdown.stop
      @click="toggle(p.edit)"
    >
      {{ p.edit.status === 'accepted' ? '✓' : p.edit.status === 'rejected' ? '✕' : '✎' }}
    </button>

    <div
      v-if="(p.edit.status === 'pending') !== toggled.has(p.edit.id)"
      class="ed-card"
      :class="[`ed-${p.edit.status}`, p.edit.id === edits.cursor && 'ed-card-on']"
      :style="{ left: `${p.frame.x + p.frame.w + basePx * 0.9}px`, top: `${p.frame.y}px`, width: `${basePx * 13}px`, fontSize: `${basePx}px` }"
      @pointerdown.stop="edits.cursor = p.edit.id"
    >
      <p v-if="p.edit.reason" class="ed-reason">{{ p.edit.reason }}</p>
      <EditDiff :base="p.edit.base.join('\n')" :current="edits.currentOf(p.edit)" :proposed="p.edit.proposed.join('\n')" />
      <div v-if="p.edit.status === 'pending'" class="ed-actions">
        <button type="button" class="ed-yes" title="接受，換成提案的字" @click="edits.decide(p.edit.id, 'accepted')">✓</button>
        <button type="button" class="ed-no" title="拒絕" @click="edits.decide(p.edit.id, 'rejected')">✕</button>
      </div>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Box } from '@shared/ocr/places'
import type { ProposedEdit } from '@shared/edits/edits'
import type { TextLayerEntry } from '@shared/page/types'
import { shownCodeOf } from '@shared/page/units'
import EditDiff from '@/components/EditDiff.vue'
import { flipOf } from '@/lib/flip'
import { drawnLabel } from '@/lib/labelRaster'
import { typeSizeFor } from '@/lib/sourceCards'
import { useEditStore } from '@/stores/editStore'
import { useEditorStore } from '@/stores/editorStore'
import { useProjectStore } from '@/stores/projectStore'

const editor = useEditorStore()
const project = useProjectStore()
const edits = useEditStore()

const page = computed(() => (editor.currentPageId === null ? undefined : project.pageById(editor.currentPageId)?.page))
const basePx = computed(() => (page.value ? typeSizeFor(page.value) : 12))

/** Cards whose open state the person flipped: waiting ones start open, decided ones closed. */
const toggled = ref(new Set<string>())

function frameOf(entry: TextLayerEntry): Box {
  const body = entry.body
  const drawn = drawnLabel(shownCodeOf(entry), body.style, entry.effects, { x: body.x, y: body.y }, body.rotation, flipOf(body))
  return { x: drawn.center.x - drawn.box.w / 2, y: drawn.center.y - drawn.box.h / 2, w: drawn.box.w, h: drawn.box.h }
}

const placed = computed(() =>
  edits.ordered
    .filter((e) => e.pageId === editor.currentPageId)
    .flatMap((edit) => {
      const block = project.blockById(edit.pageId, edit.blockId)
      return block ? [{ edit, frame: frameOf(block) }] : []
    }),
)

function toggle(edit: ProposedEdit) {
  edits.cursor = edit.id
  const next = new Set(toggled.value)
  if (!next.delete(edit.id)) next.add(edit.id)
  toggled.value = next
}

function boxStyle(b: Box) {
  return { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` }
}
</script>

<style scoped>
/* The page's own pixels throughout, as the other cards on the stage are; hairlines stay one screen pixel through `--px`. */
.ed-outline {
  position: absolute;
  border: calc(2px * var(--px)) dashed oklch(0.75 0.16 70);
  border-radius: 0.2em;
  pointer-events: none;
}
.ed-outline-on {
  border-color: var(--primary);
  border-style: solid;
}
.ed-outline.ed-accepted {
  border-color: oklch(0.62 0.17 150);
}
.ed-outline.ed-rejected {
  border-color: color-mix(in oklch, var(--muted-foreground) 50%, transparent);
}

.ed-badge {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 1.5em;
  height: 1.5em;
  border-radius: 999px;
  background: oklch(0.75 0.16 70);
  color: black;
  font-size: 1em;
  line-height: 1.5em;
  text-align: center;
  pointer-events: auto;
  box-shadow: 0 calc(1px * var(--px)) calc(3px * var(--px)) rgb(0 0 0 / 0.3);
}
.ed-badge-accepted {
  background: oklch(0.62 0.17 150);
}
.ed-badge-rejected {
  background: var(--muted);
  color: var(--muted-foreground);
}

.ed-card {
  position: absolute;
  display: flex;
  flex-direction: column;
  gap: 0.3em;
  padding: 0.35em 0.45em;
  border-radius: 0.35em;
  border: calc(1px * var(--px)) solid oklch(0.75 0.16 70);
  background: var(--card);
  color: var(--foreground);
  box-shadow: 0 calc(1px * var(--px)) calc(4px * var(--px)) rgb(0 0 0 / 0.25);
  pointer-events: auto;
  user-select: none;
}
.ed-card-on {
  border-color: var(--primary);
  border-width: calc(2px * var(--px));
}
.ed-card.ed-accepted,
.ed-card.ed-rejected {
  opacity: 0.6;
}
.ed-reason {
  font-size: 0.62em;
  color: var(--muted-foreground);
}
.ed-actions {
  display: flex;
  gap: 0.3em;
}
.ed-actions button {
  flex: 1;
  border-radius: 0.25em;
  border: calc(1px * var(--px)) solid var(--border);
  line-height: 1.6;
}
.ed-yes:hover {
  background: color-mix(in oklch, oklch(0.62 0.17 150) 30%, transparent);
}
.ed-no:hover {
  background: color-mix(in oklch, var(--destructive) 25%, transparent);
}
</style>
