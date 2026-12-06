<template>
  <div class="ed-diff">
    <template v-for="pair in pairs" :key="pair.tag">
      <p v-if="pairs.length > 1" class="ed-tag">{{ pair.tag }}</p>
      <p class="ed-line">
        <span v-for="(r, i) in pair.runs" :key="i" class="ed-run">
          <span class="ed-ctx">…{{ r.before }}</span><span class="ed-del">{{ r.del }}</span><span class="ed-arrow">→</span><span class="ed-ins">{{ r.ins }}</span><span class="ed-ctx">{{ r.after }}…</span>
        </span>
      </p>
    </template>
    <p v-if="current === null" class="ed-tag">這一塊已經不在了</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { changedRuns, diffChars } from '@/lib/charDiff'

const props = defineProps<{ base: string; current: string | null; proposed: string }>()

/**
 * Only the changed characters and a little around them: a long balloon shown
 * whole, with a card per block, would cover the page it is about.
 */
const pairs = computed(() => {
  const agent = { tag: 'agent 的提案', runs: changedRuns(diffChars(props.base, props.proposed)) }
  if (props.current === null || props.current === props.base) return [agent]
  return [{ tag: '讀過之後被改了', runs: changedRuns(diffChars(props.base, props.current)) }, agent]
})
</script>

<style scoped>
.ed-diff {
  display: flex;
  flex-direction: column;
  gap: 0.15em;
}
.ed-tag {
  font-size: 0.62em;
  color: var(--muted-foreground);
}
.ed-line {
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ed-run {
  margin-right: 0.6em;
}
.ed-ctx,
.ed-arrow {
  color: var(--muted-foreground);
}
.ed-arrow {
  margin: 0 0.15em;
}
.ed-del {
  color: var(--destructive);
  background: color-mix(in oklch, var(--destructive) 16%, transparent);
  text-decoration: line-through;
}
.ed-ins {
  color: oklch(0.62 0.17 150);
  background: color-mix(in oklch, oklch(0.62 0.17 150) 18%, transparent);
}
</style>
