<template>
  <!-- Over the canvas rather than under it, so the page keeps the whole height. -->
  <div class="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 grid grid-cols-[1fr_auto_1fr] items-end gap-2 select-none">
    <div class="controls col-start-2">
      <PageNav />
    </div>
    <div class="controls justify-self-end">
      <button class="control" title="縮小" :disabled="!project.isOpen" @click="editor.zoomBy(1 / 1.25)">
        <ZoomOut :size="14" />
      </button>
      <button class="control" title="放大" :disabled="!project.isOpen" @click="editor.zoomBy(1.25)">
        <ZoomIn :size="14" />
      </button>
      <span class="px-1 text-xs text-muted-foreground tabular-nums">{{ scalePercent }}</span>
      <button class="control" title="適應視窗" :disabled="!project.isOpen" @click="editor.fitToView()">
        <Maximize :size="13" />
      </button>
      <button
        class="control"
        :class="editor.tagsShown && 'control-on'"
        :aria-pressed="editor.tagsShown"
        title="在畫布上用底色和字章看每個文字物件的標籤"
        :disabled="!project.isOpen"
        @click="editor.tagsShown = !editor.tagsShown"
      >
        <Tag :size="13" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Maximize, Tag, ZoomIn, ZoomOut } from '@lucide/vue'
import PageNav from '@/components/PageNav.vue'
import { useEditorStore } from '@/stores/editorStore'
import { useProjectStore } from '@/stores/projectStore'

const project = useProjectStore()
const editor = useEditorStore()

const percentFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 0,
})
const scalePercent = computed(() => percentFormat.format(editor.view.scale))
</script>

<style scoped>
.controls {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px 5px;
  border-radius: 0.625rem;
  border: 1px solid var(--border);
  background: color-mix(in oklch, var(--card) 94%, transparent);
  box-shadow: 0 4px 16px rgb(0 0 0 / 0.22);
}
.control {
  display: flex;
  height: 1.625rem;
  width: 1.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.375rem;
  color: var(--muted-foreground);
}
.control:hover:not(:disabled) {
  background: var(--secondary);
  color: var(--foreground);
}
.control:disabled {
  opacity: 0.5;
}
.control-on {
  background: var(--secondary);
  color: var(--primary);
}
</style>
