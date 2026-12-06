<template>
  <div class="flex min-h-0 flex-1 flex-col text-xs">
    <div class="flex h-7 shrink-0 items-center gap-2 border-b border-border px-2 select-none">
      <span class="font-medium">修正</span>
      <span class="text-muted-foreground">{{ edits.pending.length }} 則未審</span>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <section v-for="group in groups" :key="group.pageId">
        <p class="sticky top-0 bg-card px-2 py-1 text-[11px] text-muted-foreground">第 {{ group.pageNo }} 頁</p>
        <div
          v-for="edit in group.edits"
          :key="edit.id"
          class="eq-row"
          :class="[edit.id === edits.cursor && 'eq-row-on', edit.status !== 'pending' && 'eq-row-done']"
          @click="edits.reveal(edit)"
        >
          <div class="min-w-0 flex-1">
            <p class="text-[11px] text-muted-foreground">
              {{ edit.ref }}<span v-if="edit.reason"> · {{ edit.reason }}</span>
            </p>
            <EditDiff :base="edit.base.join('\n')" :current="edits.currentOf(edit)" :proposed="edit.proposed.join('\n')" />
          </div>
          <div v-if="edit.status === 'pending'" class="flex shrink-0 flex-col gap-px">
            <button type="button" class="eq-mini eq-yes" title="接受" @click.stop="edits.decide(edit.id, 'accepted')">✓</button>
            <button type="button" class="eq-mini eq-no" title="拒絕" @click.stop="edits.decide(edit.id, 'rejected')">✕</button>
          </div>
          <span v-else class="shrink-0 px-1">{{ edit.status === 'accepted' ? '✓' : '✕' }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ProposedEdit } from '@shared/edits/edits'
import EditDiff from '@/components/EditDiff.vue'
import { useEditStore } from '@/stores/editStore'
import { useProjectStore } from '@/stores/projectStore'

const edits = useEditStore()
const project = useProjectStore()

const groups = computed(() => {
  const out: { pageId: string; pageNo: number; edits: ProposedEdit[] }[] = []
  for (const edit of edits.ordered) {
    const last = out[out.length - 1]
    if (last?.pageId === edit.pageId) last.edits.push(edit)
    else out.push({ pageId: edit.pageId, pageNo: project.files.findIndex((f) => f.pageId === edit.pageId) + 1, edits: [edit] })
  }
  return out
})
</script>

<style scoped>
.eq-row {
  display: flex;
  gap: 0.5rem;
  padding: 0.35rem 0.5rem;
  cursor: pointer;
  border-left: 2px solid transparent;
}
.eq-row:hover {
  background: var(--secondary);
}
.eq-row-on {
  border-left-color: var(--primary);
  background: color-mix(in oklch, var(--primary) 10%, transparent);
}
.eq-row-done {
  opacity: 0.5;
}
.eq-mini {
  width: 1.5rem;
  height: 1.3rem;
  border-radius: 0.2rem;
  border: 1px solid var(--border);
  line-height: 1;
}
.eq-yes:hover {
  background: color-mix(in oklch, oklch(0.62 0.17 150) 35%, transparent);
}
.eq-no:hover {
  background: color-mix(in oklch, var(--destructive) 30%, transparent);
}
</style>
