<template>
  <SplitterResizeHandle
    class="resize-handle relative h-[4px] w-full shrink-0 cursor-row-resize"
    style="-webkit-app-region: no-drag"
  />
</template>

<script setup lang="ts">
import { SplitterResizeHandle } from 'reka-ui'
</script>

<style scoped>
.resize-handle::before {
  content: '';
  position: absolute;
  inset: -2px 0;
}
.resize-handle::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  top: 50%;
  height: 1px;
  transform: translateY(-50%);
  background: var(--border);
  transition: background-color 120ms;
}
.resize-handle[data-state='hover']::after,
.resize-handle[data-state='drag']::after {
  height: 2px;
  background: var(--primary);
}
</style>
