<template>
  <div
    ref="root"
    class="relative flex min-h-0"
    :style="{
      flex: `0 1 ${width}px`,
      minWidth: floorWidth(COLUMN_MIN),
      [edge === 'start' ? 'marginRight' : 'marginLeft']: `${DOCK_GAP}px`,
    }"
  >
    <div v-bind="$attrs" class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <slot />
    </div>
    <div
      role="separator"
      aria-orientation="vertical"
      tabindex="0"
      :aria-valuenow="Math.round(width)"
      :aria-valuemin="COLUMN_MIN"
      class="dock-divider"
      :class="dragging && 'dock-divider-drag'"
      :style="{ width: `${DIVIDER_REACH}px`, [inner]: `${-(DOCK_GAP + DIVIDER_REACH) / 2}px` }"
      @pointerdown="onPointerDown"
      @keydown="onKeyDown"
    >
      <span class="dock-divider-line" :style="{ [outer]: `${(DIVIDER_REACH - DOCK_GAP) / 2 - 1}px` }" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { COLUMN_MIN, DIVIDER_REACH, DOCK_GAP, KEY_JUMP, KEY_STEP, floorWidth } from './dock'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  id: string
  edge: 'start' | 'end'
  defaultWidth: number
}>()

const preferences = usePreferencesStore()
const root = useTemplateRef('root')
const live = ref<number | null>(null)
const dragging = ref(false)
const width = computed(() => live.value ?? preferences.prefs.columnWidths[props.id] ?? props.defaultWidth)
const inner = computed(() => (props.edge === 'start' ? 'right' : 'left'))
const outer = computed(() => (props.edge === 'start' ? 'left' : 'right'))

function bounds(column: HTMLElement): [number, number] {
  const least = parseFloat(getComputedStyle(column).minWidth) || 0
  const shown = column.getBoundingClientRect().width
  const center = column.parentElement?.querySelector<HTMLElement>(':scope > [data-dock-center]')
  if (!center) return [least, Infinity]
  const spare = center.getBoundingClientRect().width - (parseFloat(getComputedStyle(center).minWidth) || 0)
  return [least, Math.max(least, shown + Math.max(0, spare))]
}

function onPointerDown(e: PointerEvent) {
  const column = root.value
  if (e.button !== 0 || !column) return
  e.preventDefault()
  const handle = e.currentTarget as HTMLElement
  const start = column.getBoundingClientRect().width
  const [least, most] = bounds(column)
  const from = e.clientX
  const toward = props.edge === 'start' ? 1 : -1
  handle.setPointerCapture(e.pointerId)
  handle.focus()
  dragging.value = true
  live.value = start
  const move = (ev: PointerEvent) => {
    live.value = Math.min(Math.max(start + toward * (ev.clientX - from), least), most)
  }
  const end = () => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', end)
    handle.removeEventListener('pointercancel', end)
    dragging.value = false
    if (live.value !== null) preferences.setColumnWidth(props.id, live.value)
    live.value = null
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', end)
  handle.addEventListener('pointercancel', end)
}

function onKeyDown(e: KeyboardEvent) {
  const column = root.value
  if (!column || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
  e.preventDefault()
  const grow = (e.key === 'ArrowRight') === (props.edge === 'start') ? 1 : -1
  const next = column.getBoundingClientRect().width + grow * (e.shiftKey ? KEY_JUMP : KEY_STEP)
  const [least, most] = bounds(column)
  preferences.setColumnWidth(props.id, Math.min(Math.max(next, least), most))
}
</script>

<style scoped>
.dock-divider {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 10;
  cursor: col-resize;
  touch-action: none;
  outline: none;
  -webkit-app-region: no-drag;
}
.dock-divider-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  transition: background-color 120ms;
}
.dock-divider:hover .dock-divider-line,
.dock-divider:focus-visible .dock-divider-line,
.dock-divider-drag .dock-divider-line {
  background: var(--primary);
}
</style>
