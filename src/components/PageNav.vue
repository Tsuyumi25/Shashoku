<template>
  <div class="flex items-center gap-1">
    <button class="page-step" title="上一頁" :disabled="!project.isOpen" @click="editor.pageBy(-1)">
      <ChevronLeft :size="15" />
    </button>
    <input
      class="page-no"
      inputmode="numeric"
      spellcheck="false"
      :disabled="current === null"
      :title="current?.file.page.name"
      :value="focused ? draft : (current?.number ?? '')"
      @focus="onFocus"
      @blur="focused = false"
      @input="draft = ($event.target as HTMLInputElement).value"
      @keydown.enter.prevent="go"
      @keydown.esc.prevent="($event.target as HTMLInputElement).blur()"
      @wheel.prevent="onWheel"
    />
    <span class="shrink-0 text-xs text-muted-foreground tabular-nums">/ {{ project.files.length }}</span>
    <button class="page-step" title="所有頁面" :disabled="!project.isOpen" @click="ui.pageManagerOpen = true">
      <LayoutGrid :size="13" />
    </button>
    <button class="page-step" title="下一頁" :disabled="!project.isOpen" @click="editor.pageBy(1)">
      <ChevronRight :size="15" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight, LayoutGrid } from '@lucide/vue'
import { useEditorStore } from '@/stores/editorStore'
import { useProjectStore } from '@/stores/projectStore'
import { useUiStore } from '@/stores/uiStore'

const project = useProjectStore()
const editor = useEditorStore()
const ui = useUiStore()

const current = computed(() => {
  const index = project.files.findIndex((f) => f.pageId === editor.currentPageId)
  return index === -1 ? null : { file: project.files[index]!, number: index + 1 }
})

const focused = ref(false)
const draft = ref('')

function onFocus(e: FocusEvent) {
  draft.value = String(current.value?.number ?? '')
  focused.value = true
  ;(e.target as HTMLInputElement).select()
}

/**
 * One page per wheel event once enough has rolled: a mouse notch is one event
 * well past the threshold, a touchpad sends a stream of small ones.
 */
const WHEEL_THRESHOLD_PX = 40
let wheelRolled = 0

function onWheel(e: WheelEvent) {
  const px = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * WHEEL_THRESHOLD_PX
  if (Math.sign(px) !== Math.sign(wheelRolled)) wheelRolled = 0
  wheelRolled += px
  if (Math.abs(wheelRolled) < WHEEL_THRESHOLD_PX) return
  editor.pageBy(Math.sign(wheelRolled))
  wheelRolled = 0
  if (focused.value) draft.value = String(current.value?.number ?? '')
}

/** A number outside the book is left alone rather than clamped: the page shown would not be the one typed. */
function go(e: KeyboardEvent) {
  const n = Number(draft.value.trim())
  const file = Number.isInteger(n) ? project.files[n - 1] : undefined
  if (file) editor.showPage(file.pageId)
  ;(e.target as HTMLInputElement).blur()
}
</script>

<style scoped>
.page-step {
  display: flex;
  height: 1.625rem;
  width: 1.625rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 0.375rem;
  color: var(--muted-foreground);
}
.page-step:hover:not(:disabled) {
  background: var(--secondary);
  color: var(--foreground);
}
.page-step:disabled {
  opacity: 0.5;
}
.page-no {
  width: 3.2em;
  height: 1.375rem;
  border-radius: 0.25rem;
  border: 1px solid var(--border);
  background: var(--background);
  text-align: center;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  outline: none;
}
.page-no:focus {
  border-color: var(--primary);
}
.page-no:disabled {
  opacity: 0.5;
}
</style>
