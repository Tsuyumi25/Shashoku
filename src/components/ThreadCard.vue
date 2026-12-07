<template>
  <div v-if="thread" ref="cardEl" class="tc text-xs" :style="place">
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="min-h-0 flex-1 overflow-y-auto">
        <div class="ap-head">
          <span class="ap-ref">第 {{ pageNo(thread) }} 頁 · {{ threads.refOf(thread) }}</span>
          <span v-if="thread.entries.length" class="ap-state" :class="open ? 'ap-state-open' : 'ap-state-done'">
            {{ open ? '未結' : '已結' }}
          </span>
        </div>

        <p class="ap-cap">這塊可以讀成</p>
        <div class="ap-reading ap-now">
          <span class="ap-tag">現在</span>
          <span class="ap-text">
            <ReadingText v-if="current !== null" :current="current" :text="current" />
            <span v-else class="text-muted-foreground">這一塊已經不在了</span>
          </span>
          <span />
        </div>
        <div
          v-for="r in readings"
          :key="r.key"
          class="ap-reading"
          :class="current !== null && r.text !== current && 'ap-takeable'"
          :title="current !== null && r.text !== current ? '套用這段文字' : undefined"
          @click="current !== null && r.text !== current && threads.take(thread, r.lines, r.answers)"
        >
          <span class="ap-tag">{{ r.tag }}</span>
          <span class="ap-text"><ReadingText :current="current ?? r.text" :text="r.text" /></span>
          <span class="ap-side">
            <span class="ap-src">{{ r.src }}</span>
            <EntryMenu v-if="r.entryId" :items="[{ label: '刪除這一版', danger: true, run: () => threads.remove(thread!, r.entryId!) }]" />
          </span>
        </div>

        <template v-if="notes.length">
          <p class="ap-cap ap-talk">留言 {{ notes.length }}</p>
          <div v-for="n in notes" :key="n.id" class="ap-note">
            <div class="ap-note-head">
              <span class="ap-who"><b :class="n.who === 'agent' && 'ap-agent'">{{ n.who === 'agent' ? 'Agent' : '你' }}</b> · {{ when(n.at) }}</span>
              <EntryMenu
                :items="[
                  { label: '編輯', run: () => startEdit(n.id, n.text) },
                  { label: '刪除', danger: true, run: () => threads.remove(thread!, n.id) },
                ]"
              />
            </div>
            <input
              v-if="editing === n.id"
              v-model="draftEdit"
              class="ap-input"
              @keydown.enter="saveEdit(n.id)"
              @keydown.esc="editing = null"
              @blur="saveEdit(n.id)"
            />
            <p v-else class="ap-note-text">{{ n.text }}</p>
          </div>
        </template>
      </div>

      <div class="ap-foot">
        <input v-model="draft" class="ap-input" placeholder="回覆…" @keydown.enter="send" />
        <button type="button" class="ap-btn" title="把這塊現在的字原樣存成一版，之後可以套用回來" :disabled="current === null" @click="threads.keep(thread)">
          <Bookmark :size="13" />存一版
        </button>
        <button v-if="open" type="button" class="ap-btn" @click="threads.resolve(thread)"><Check :size="13" />結案</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Bookmark, Check } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { isOpen, type Thread, type ThreadEntry } from '@shared/threads/threads'
import EntryMenu from '@/components/EntryMenu.vue'
import ReadingText from '@/components/ReadingText.vue'
import { useProjectStore } from '@/stores/projectStore'
import { useThreadStore } from '@/stores/threadStore'

/**
 * The selected block's thread, standing beside the button on its row that
 * opened it. One card for the whole list, placed on demand: a chapter has
 * hundreds of rows and only one thread open at a time.
 */
const threads = useThreadStore()
const project = useProjectStore()

const thread = computed(() => threads.current)
const open = computed(() => (thread.value ? isOpen(thread.value) : false))
const current = computed(() => (thread.value ? (threads.linesOf(thread.value)?.join('\n') ?? null) : null))
const notes = computed(() => (thread.value?.entries ?? []).filter((e): e is Extract<ThreadEntry, { kind: 'note' }> => e.kind === 'note'))

const ORIGIN = { write: '寫入', 'before-write': '寫入前', kept: '存' } as const

/** Every text the block could go to: each note's suggestions, then each kept version, in the order they came. */
const readings = computed(() => {
  let letter = 0
  return (thread.value?.entries ?? []).flatMap((e) => {
    const who = e.who === 'agent' ? 'Agent' : '你'
    if (e.kind === 'note') {
      return e.suggestions.map((lines, i) => ({
        key: `${e.id}:${i}`,
        tag: String.fromCharCode(97 + letter++),
        lines,
        text: lines.join('\n'),
        src: `${who}建議`,
        answers: true,
        entryId: undefined as string | undefined,
      }))
    }
    if (e.kind === 'version') {
      return [{ key: e.id, tag: '版本', lines: e.lines, text: e.lines.join('\n'), src: `${who}${ORIGIN[e.origin]} ${when(e.at)}`, answers: false, entryId: e.id }]
    }
    return []
  })
})

function when(at: number): string {
  return new Date(at).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function pageNo(t: Thread): number {
  return project.files.findIndex((f) => f.pageId === t.pageId) + 1
}

const draft = ref('')
function send() {
  if (!thread.value || draft.value.trim() === '') return
  threads.reply(thread.value, draft.value.trim())
  draft.value = ''
}

const editing = ref<string | null>(null)
const draftEdit = ref('')
function startEdit(id: string, text: string) {
  editing.value = id
  draftEdit.value = text
}
function saveEdit(id: string) {
  if (editing.value !== id || !thread.value) return
  threads.editNote(thread.value, id, draftEdit.value)
  editing.value = null
}

const GAP_PX = 8
const cardEl = ref<HTMLElement | null>(null)
const place = ref<Record<string, string>>({ visibility: 'hidden' })

function anchorOf(blockId: string): Element | null {
  return document.querySelector(`[data-audit-block="${CSS.escape(blockId)}"]`)
}

/** Beside the row's button, kept inside the window; hidden while that row is not in the list. */
function reposition() {
  const id = threads.selected
  const card = cardEl.value
  const anchor = id === null ? null : anchorOf(id)
  if (!card || !anchor) {
    place.value = { visibility: 'hidden' }
    return
  }
  const a = anchor.getBoundingClientRect()
  const w = card.offsetWidth
  const h = card.offsetHeight
  const left = a.right + GAP_PX + w <= window.innerWidth ? a.right + GAP_PX : Math.max(GAP_PX, a.left - GAP_PX - w)
  const top = Math.min(Math.max(GAP_PX, a.top - GAP_PX), window.innerHeight - h - GAP_PX)
  place.value = { left: `${left}px`, top: `${top}px` }
}

// A pin opens the text tab and scrolls to the row, so the row may only be
// arriving: it is looked for over a few frames before the card stays hidden.
watch(
  () => threads.selected,
  async (id) => {
    place.value = { visibility: 'hidden' }
    if (id === null) return
    await nextTick()
    for (let tries = 0; tries < 10 && threads.selected === id; tries++) {
      if (anchorOf(id)) return reposition()
      await new Promise(requestAnimationFrame)
    }
  },
)
watch(() => thread.value?.entries.length, () => void nextTick(reposition))
useEventListener(window, 'resize', reposition)
useEventListener(window, 'scroll', reposition, { capture: true, passive: true })

useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape' && threads.selected !== null && editing.value === null) threads.selected = null
})

/** A press anywhere else closes it — but not one in a menu it opened, which lives in a portal. */
useEventListener(
  window,
  'pointerdown',
  (e: PointerEvent) => {
    if (threads.selected === null || !(e.target instanceof Element)) return
    if (cardEl.value?.contains(e.target)) return
    if (e.target.closest('[data-audit-block], [data-reka-popper-content-wrapper], .tp-pin')) return
    threads.selected = null
  },
  { capture: true },
)
</script>

<style scoped>
.tc {
  position: fixed;
  z-index: 40;
  display: flex;
  flex-direction: column;
  width: 22rem;
  max-height: 70vh;
  border: 1px solid var(--border);
  border-radius: 0.625rem;
  background: var(--popover);
  color: var(--popover-foreground);
  box-shadow: 0 10px 30px rgb(0 0 0 / 0.25);
}
.ap-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.625rem 0.75rem 0.25rem;
}
.ap-ref {
  font-size: 0.6875rem;
  color: var(--muted-foreground);
  font-variant-numeric: tabular-nums;
}
.ap-state {
  padding: 0.0625rem 0.375rem;
  border-radius: 999px;
  font-size: 0.6875rem;
}
.ap-state-open {
  color: var(--primary);
  background: color-mix(in oklch, var(--primary) 14%, transparent);
}
.ap-state-done {
  color: var(--muted-foreground);
  background: var(--secondary);
}
.ap-cap {
  padding: 0.5rem 0.75rem 0.125rem;
  font-size: 0.6875rem;
  color: var(--muted-foreground);
}
.ap-talk {
  margin-top: 0.375rem;
  border-top: 1px solid var(--border);
}
.ap-reading {
  display: grid;
  grid-template-columns: 2rem 1fr auto;
  gap: 0.5rem;
  align-items: center;
  padding: 0.375rem 0.75rem;
}
.ap-now {
  background: color-mix(in oklch, var(--primary) 9%, transparent);
}
.ap-takeable {
  cursor: pointer;
}
.ap-takeable:hover {
  background: var(--secondary);
}
.ap-tag {
  font-size: 0.6875rem;
  color: var(--muted-foreground);
}
.ap-now .ap-tag {
  color: var(--primary);
  font-weight: 500;
}
.ap-text {
  min-width: 0;
  font-size: 0.875rem;
  line-height: 1.5;
}
.ap-side {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.ap-src {
  font-size: 0.625rem;
  color: var(--muted-foreground);
  white-space: nowrap;
}
.ap-note {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: 0.375rem 0.75rem;
}
.ap-note-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.ap-who {
  font-size: 0.6875rem;
  color: var(--muted-foreground);
}
.ap-who b {
  font-weight: 500;
  color: var(--foreground);
}
.ap-who .ap-agent {
  color: var(--primary);
}
.ap-note-text {
  line-height: 1.55;
  white-space: pre-wrap;
}
.ap-foot {
  display: flex;
  flex-shrink: 0;
  gap: 0.375rem;
  padding: 0.5rem 0.75rem 0.625rem;
  border-top: 1px solid var(--border);
}
.ap-input {
  min-width: 0;
  flex: 1;
  height: 1.625rem;
  padding: 0 0.5rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border);
  background: var(--background);
  outline: none;
}
.ap-input:focus {
  border-color: var(--primary);
}
.ap-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  height: 1.625rem;
  padding: 0 0.5rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border);
  white-space: nowrap;
}
.ap-btn:hover:not(:disabled) {
  background: var(--secondary);
}
.ap-btn:disabled {
  opacity: 0.5;
}
</style>
