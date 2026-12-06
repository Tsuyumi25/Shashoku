<template>
  <span class="rt">
    <template v-for="(p, i) in parts" :key="i">
      <del v-if="p.kind === 'del'"><BrokenLines :text="p.text" /></del>
      <ins v-else-if="p.kind === 'ins'"><BrokenLines :text="p.text" /></ins>
      <BrokenLines v-else :text="p.text" />
    </template>
  </span>
</template>

<script setup lang="ts">
import { computed, defineComponent, h } from 'vue'
import { diffChars } from '@/lib/charDiff'

/**
 * A text the block could read as, with what taking it would change in the
 * block's words marked on it the way a proofreader marks a page.
 */
const props = defineProps<{ current: string; text: string }>()

const parts = computed(() => (props.current === props.text ? [{ kind: 'same' as const, text: props.text }] : diffChars(props.current, props.text)))

/** Line breaks inside a block shown as ⏎, so a multi-line balloon stays one row. */
const BrokenLines = defineComponent({
  props: { text: { type: String, required: true } },
  setup: (p) => () =>
    p.text.split('\n').flatMap((line, i) => (i === 0 ? [line] : [h('span', { class: 'rt-brk' }, '⏎'), line])),
})
</script>

<style scoped>
.rt {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
del {
  color: var(--muted-foreground);
  text-decoration: line-through;
  text-decoration-color: var(--primary);
  text-decoration-thickness: 1.5px;
}
ins {
  text-decoration: none;
  font-weight: 600;
  color: var(--primary);
  background: color-mix(in oklch, var(--primary) 12%, transparent);
  border-radius: 2px;
}
.rt-brk {
  margin: 0 1px;
  font-size: 0.7em;
  color: var(--muted-foreground);
}
</style>
