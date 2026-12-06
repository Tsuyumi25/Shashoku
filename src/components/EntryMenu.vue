<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger class="em-trigger" title="更多" @click.stop>
      <MoreHorizontal :size="14" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="dropdown-content" align="end" :side-offset="4">
        <DropdownMenuItem
          v-for="item in items"
          :key="item.label"
          class="dropdown-item"
          :class="item.danger && 'text-destructive'"
          @select="item.run()"
        >
          {{ item.label }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup lang="ts">
import { MoreHorizontal } from '@lucide/vue'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'

defineProps<{ items: { label: string; danger?: boolean; run: () => void }[] }>()
</script>

<style scoped>
.em-trigger {
  display: inline-grid;
  flex-shrink: 0;
  place-items: center;
  width: 1.375rem;
  height: 1.375rem;
  border-radius: 0.375rem;
  color: var(--muted-foreground);
}
.em-trigger:hover,
.em-trigger[data-state='open'] {
  color: var(--foreground);
  background: var(--secondary);
}
</style>
