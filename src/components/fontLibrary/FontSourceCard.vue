<template>
  <div class="source-card" :class="empty && 'source-card-empty'">
    <component :is="source.kind === 'system' ? Monitor : Folder" :size="22" class="shrink-0 text-muted-foreground" />
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="truncate text-[15px] font-semibold">{{ name }}</span>
      <span v-if="source.kind === 'folder'" class="truncate font-mono text-[11px] text-muted-foreground" :title="source.path">{{ source.path }}</span>
      <span class="text-xs text-muted-foreground">{{ count }}</span>
    </div>
    <template v-if="source.kind === 'folder'">
      <button type="button" class="card-btn" @click="reveal(source.path)">
        <FolderOpen :size="13" />
        <span>在檔案管理員打開</span>
      </button>
      <button type="button" class="card-btn" :disabled="scanning" @click="rescan(true)">
        <RefreshCw :size="13" />
        <span>重新掃描</span>
      </button>
      <button type="button" class="card-btn card-btn-danger" :disabled="scanning" @click="removeThis(source.path)">
        <FolderX :size="13" />
        <span>移除</span>
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Folder, FolderOpen, FolderX, Monitor, RefreshCw } from '@lucide/vue'
import { catalogLoaded } from '@/lib/fontCatalog'
import { folderName, type FontSource } from '@/lib/fontSources'
import { useFontFolders } from '@/composables/useFontFolders'
import { useFontLibrary } from '@/composables/useFontLibrary'

const props = defineProps<{ source: FontSource }>()

const { section } = useFontLibrary()
const { scanning, bySource, rescan, remove, reveal } = useFontFolders()

const name = computed(() => (props.source.kind === 'system' ? '系統字體' : folderName(props.source.path)))

const families = computed(() =>
  props.source.kind === 'system' ? bySource.value.system.size : (bySource.value.folders.get(props.source.path)?.size ?? 0),
)

const empty = computed(() => !scanning.value && catalogLoaded.value && families.value === 0)

const count = computed(() => {
  if (scanning.value || !catalogLoaded.value) return '掃描中'
  return families.value === 0 ? '沒有字型' : `${families.value} 套字型`
})

async function removeThis(path: string) {
  section.value = { kind: 'all' }
  await remove(path)
}
</script>

<style scoped>
.source-card {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 0.875rem;
  margin: 0.75rem 1rem 0.25rem;
  padding: 0.875rem 1rem;
  border-radius: 0.625rem;
  border: 1px solid var(--border);
  background: var(--card);
}
.source-card-empty {
  border-style: dashed;
}
.card-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 0.3125rem;
  height: 1.625rem;
  padding: 0 0.5625rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border);
  font-size: 0.75rem;
}
.card-btn:hover:not(:disabled) {
  background: var(--secondary);
}
.card-btn:disabled {
  opacity: 0.5;
}
.card-btn-danger {
  color: var(--destructive);
}
</style>
