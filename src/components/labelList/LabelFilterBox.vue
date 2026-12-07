<template>
  <div ref="rootEl" class="relative shrink-0 border-b border-border px-2 py-1.5 text-xs">
    <div ref="boxEl" class="qbox" :class="open && 'qbox-open'" @mousedown="onBoxDown">
      <template v-if="open">
        <template v-for="(line, at) in lines" :key="at">
          <div v-if="at > 0" class="or-sep">或</div>
          <div class="qline" :class="at === activeLine && lines.length > 1 && 'qline-active'" @mousedown="onLineDown(at, $event)">
            <Search v-if="lines.length === 1 && line.length === 0 && pending === null" :size="13" class="shrink-0 text-muted-foreground" />
            <span
              v-for="(c, i) in line"
              :key="i"
              class="pill"
              :class="[c.not && 'pill-not', at === activeLine && pending?.edit === i && 'pill-editing']"
              title="點一下再勾一個值，就是「或」"
              @mousedown.prevent.stop="editPill(at, i)"
            >
              <b>{{ filterFieldOf(c.field).key }}:</b>
              <span v-if="c.not" class="pill-no">不是</span>
              <template v-for="(v, j) in c.values" :key="v.key">
                <span v-if="j > 0" class="text-muted-foreground"> 或 </span>
                <span>{{ v.label }}</span>
              </template>
              <button type="button" class="pill-x" title="拿掉這個條件" @mousedown.prevent.stop="removePill(at, i)">
                <X :size="11" />
              </button>
            </span>
            <span v-if="at === activeLine && pending && pending.edit === null" class="pill pill-editing">
              <b>{{ filterFieldOf(pending.field).key }}:</b>
              <span v-if="pending.not" class="pill-no">不是</span>
            </span>
            <input
              v-if="at === activeLine"
              ref="inputEl"
              v-model="text"
              spellcheck="false"
              class="min-w-16 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/50"
              :placeholder="line.length === 0 && pending === null ? (at === 0 ? '搜尋，或挑一個條件' : '這一行的條件') : ''"
              @input="onInput"
              @keydown="onKey"
            />
            <span v-else-if="line.length === 0" class="text-muted-foreground">空的一行</span>
            <button v-if="lines.length > 1" type="button" class="line-x" title="拿掉這一行" @mousedown.prevent.stop="removeLine(at)">
              <X :size="12" />
            </button>
          </div>
        </template>
        <button type="button" class="add-line" @mousedown.prevent.stop="addLine"><Plus :size="11" />或</button>
      </template>

      <div v-else class="qline">
        <template v-if="live.length === 0 && editor.labelQuery === ''">
          <Search :size="13" class="shrink-0 text-muted-foreground" />
          <span class="text-muted-foreground/50">搜尋，或挑一個條件</span>
        </template>
        <template v-for="(line, at) in live" :key="at">
          <span v-if="at > 0" class="or-word">或</span>
          <span v-for="(c, i) in line" :key="i" class="pill" :class="c.not && 'pill-not'">
            <b>{{ filterFieldOf(c.field).key }}:</b>
            <span v-if="c.not" class="pill-no">不是</span>
            {{ c.values.map((v) => v.label).join(' 或 ') }}
          </span>
        </template>
        <span v-if="editor.labelQuery !== ''" class="text-muted-foreground">「{{ editor.labelQuery }}」</span>
      </div>
    </div>

    <div v-if="editor.labelFiltering" class="mt-1 flex items-center gap-1.5 text-muted-foreground">
      <span class="tabular-nums">{{ shownCount }} 句</span>
      <button type="button" class="status-btn" @click="editor.selectShownLabels()">全選結果</button>
      <button v-if="editor.staleLabelKeys.size > 0" type="button" class="status-btn status-stale" @click="editor.refreshLabelFilter()">
        重新整理（{{ editor.staleLabelKeys.size }} 句已不符合）
      </button>
      <button type="button" class="status-btn ml-auto" @click="clearAll">清除</button>
    </div>

    <!--
      Beside the column rather than over it, so the list shrinks in view while
      values are picked. Teleported: the column clips what leaves its edge.
    -->
    <Teleport to="body">
      <div v-if="open" ref="popEl" class="qpop" :style="popStyle">
        <div class="pane-left">
          <button
            v-for="item in leftItems"
            :key="item.field"
            type="button"
            class="field-item"
            :class="[item.field === currentField && 'field-current', item.at === hl && 'field-hl']"
            @mouseenter="hover(item.field)"
            @mousedown.prevent="take(item.at)"
          >
            <component :is="FIELD_ICONS[item.field]" :size="13" class="shrink-0 text-muted-foreground" />
            {{ filterFieldOf(item.field).key }}
          </button>
          <template v-if="historyKey">
            <div class="pane-sep" />
            <button
              type="button"
              class="field-item"
              :class="[currentField === 'history' && 'field-current', historyKey.at === hl && 'field-hl']"
              @mouseenter="hover('history')"
              @mousedown.prevent="take(historyKey.at)"
            >
              <History :size="13" class="shrink-0 text-muted-foreground" />
              歷史紀錄
            </button>
          </template>
        </div>
        <div class="pane-right">
          <button v-if="searchItem" type="button" class="value-item" :class="searchItem.at === hl && 'value-hl'" @mousedown.prevent="take(searchItem.at)">
            <Search :size="13" class="shrink-0 text-muted-foreground" />
            <span class="truncate">搜尋「{{ typed }}」</span>
          </button>
          <template v-if="currentField === 'history'">
            <div class="pane-head">最近的查詢</div>
            <button
              v-for="item in pastItems"
              :key="item.i"
              type="button"
              class="value-item flex-wrap"
              :class="item.at === hl && 'value-hl'"
              @mousedown.prevent="take(item.at)"
            >
              <template v-for="(line, at) in editor.labelHistory[item.i]!.lines" :key="at">
                <span v-if="at > 0" class="or-word">或</span>
                <span v-for="(c, j) in line" :key="j" class="pill" :class="c.not && 'pill-not'">
                  <b>{{ filterFieldOf(c.field).key }}:</b>
                  <span v-if="c.not" class="pill-no">不是</span>
                  {{ c.values.map((v) => v.label).join(' 或 ') }}
                </span>
              </template>
              <span v-if="editor.labelHistory[item.i]!.query">「{{ editor.labelHistory[item.i]!.query }}」</span>
            </button>
            <div v-if="pastItems.length === 0" class="px-2 py-1.5 text-muted-foreground">還沒有歷史紀錄</div>
          </template>
          <template v-else-if="valueField">
            <div class="pane-head">
              {{ filterFieldOf(valueField).title }}
              <span v-if="pending?.not">（不是）</span>
              <span class="ml-auto font-normal">
                {{ lines.length > 1 ? `第 ${activeLine + 1} 行` : '' }}{{ pending?.edit != null ? ' · 再勾一個就是「或」' : '' }}
              </span>
            </div>
            <template v-for="item in valueItems" :key="item.value.key">
              <div v-if="item.groupStart" class="pane-group">{{ item.value.group }}</div>
              <button
                type="button"
                class="value-item"
                :class="item.at === hl && 'value-hl'"
                :title="item.mark && pending?.edit == null ? '已經在這一行的條件裡，點一下拿掉' : undefined"
                @mousedown.prevent="take(item.at)"
              >
                <span v-if="pending?.edit != null || item.mark" class="check" :class="item.mark && (item.mark === 'not' ? 'check-not' : 'check-on')" />
                <span v-if="item.value.swatch" class="swatch" :style="{ backgroundColor: item.value.swatch }" />
                <span class="truncate">{{ item.value.label }}</span>
                <span v-if="item.mark === 'not' && pending?.edit == null" class="pill-no">不是</span>
                <span class="ml-auto shrink-0 text-muted-foreground tabular-nums">{{ item.value.count }}</span>
              </button>
            </template>
            <div v-if="valueItems.length === 0" class="px-2 py-1.5 text-muted-foreground">沒有符合的值</div>
          </template>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch, type Component } from 'vue'
import { useEventListener } from '@vueuse/core'
import {
  AArrowUp,
  ArrowDownUp,
  Bold,
  CircleDashed,
  History,
  Languages,
  MessageSquare,
  Palette,
  Plus,
  Search,
  Tag,
  Tags,
  Type,
  X,
} from '@lucide/vue'
import {
  FILTER_FIELDS,
  FILTER_FIELD_BY_KEY,
  filterFieldOf,
  liveLines,
  subjectOfRow,
  valuesAmong,
  type FilterCondition,
  type FilterField,
  type FilterLines,
} from '@/lib/labelFilter'
import { useEditorStore } from '@/stores/editorStore'
import { useProjectStore } from '@/stores/projectStore'
import { useThreadStore } from '@/stores/threadStore'

/**
 * The text list's query: lines of pills, any one of which lets a sentence
 * through, and the words to search for. Closed, the lines read as one; open,
 * each line is a row of its own and the picker stands beside the column.
 */
const emit = defineEmits<{ leave: [] }>()

const editor = useEditorStore()
const project = useProjectStore()
const threads = useThreadStore()

const FIELD_ICONS: Record<FilterField, Component> = {
  tag: Tag,
  audit: MessageSquare,
  font: Type,
  stroke: CircleDashed,
  size: AArrowUp,
  weight: Bold,
  direction: ArrowDownUp,
  color: Palette,
  tagSet: Tags,
  translated: Languages,
}

const rootEl = useTemplateRef<HTMLElement>('rootEl')
const boxEl = useTemplateRef<HTMLElement>('boxEl')
const popEl = useTemplateRef<HTMLElement>('popEl')
const inputEls = useTemplateRef<HTMLInputElement[]>('inputEl')
const input = () => inputEls.value?.[0]

const text = ref(editor.labelQuery)
const open = ref(false)
const activeLine = ref(0)
/** The pill being filled: a new one waiting for its first value, or `edit`, one already in the active line. */
const pending = ref<{ field: FilterField; not: boolean; edit: number | null } | null>(null)
const hovered = ref<FilterField | 'history'>('tag')
const hl = ref(0)

/** Always at least one line, so there is somewhere to type. */
const lines = computed<FilterLines>(() => (editor.labelFilterLines.length > 0 ? editor.labelFilterLines : [[]]))
const live = computed(() => liveLines(editor.labelFilterLines))
const line = computed(() => lines.value[activeLine.value] ?? [])

function setLines(next: FilterLines) {
  editor.labelFilterLines = next
}

function setLine(next: readonly FilterCondition[]) {
  setLines(lines.value.map((l, at) => (at === activeLine.value ? next : l)))
}

const shownCount = computed(() => editor.chapterRows.filter((r) => r.kind === 'label').length)

const typed = computed(() => text.value.trim())

const leftFields = computed(() => {
  if (pending.value !== null || typed.value === '') return FILTER_FIELDS.map((f) => f.id)
  const t = typed.value.replace(/^-/, '')
  return FILTER_FIELDS.filter((f) => f.key.includes(t) || f.title.includes(t)).map((f) => f.id)
})

/** The history key is offered while no pill is being filled, and to a search for its own name. */
const showHistoryKey = computed(() => pending.value === null && (typed.value === '' || '歷史紀錄'.includes(typed.value)))

const currentField = computed<FilterField | 'history' | undefined>(() => {
  if (pending.value !== null) return pending.value.field
  if (hovered.value === 'history' && showHistoryKey.value) return 'history'
  if (hovered.value !== 'history' && leftFields.value.includes(hovered.value)) return hovered.value
  return leftFields.value[0] ?? (showHistoryKey.value ? 'history' : undefined)
})

const valueField = computed(() => (currentField.value === 'history' ? undefined : currentField.value))

/** Every value of the current field, counted over what the active line's other pills and the search let through. */
const values = computed(() => {
  const field = valueField.value
  if (!open.value || field === undefined) return []
  const editing = pending.value?.edit ?? null
  const others = line.value.filter((_, i) => i !== editing)
  const rows = editor.narrowedRows([others], editor.labelQuery).flatMap((r) => (r.kind === 'label' ? [r] : []))
  const byBlock = threads.byBlock
  const subjects = rows.map((r) => subjectOfRow(r, editor.textSide, (id) => byBlock.get(id)))
  const all = valuesAmong(subjects, field, project.header.tags)
  return pending.value?.field === field && typed.value !== '' ? all.filter((v) => v.label.includes(typed.value)) : all
})

/**
 * What the active line already says about each value of the field. A value
 * already asked for still answers itself, so it stays listed — marked, and a
 * click takes it out instead of asking for it twice.
 */
const marks = computed(() => {
  const out = new Map<string, 'on' | 'not'>()
  const field = valueField.value
  const editing = pending.value?.edit ?? null
  if (editing !== null) {
    for (const v of line.value[editing]?.values ?? []) out.set(v.key, 'on')
    return out
  }
  for (const c of line.value) if (c.field === field) for (const v of c.values) out.set(v.key, c.not ? 'not' : 'on')
  return out
})

type Item =
  | { kind: 'field'; field: FilterField; at: number }
  | { kind: 'historyKey'; at: number }
  | { kind: 'search'; at: number }
  | { kind: 'past'; i: number; at: number }
  | { kind: 'value'; value: (typeof values.value)[number]; mark: 'on' | 'not' | undefined; groupStart: boolean; at: number }

/** Everything the picker offers, in the order the arrow keys walk it. */
const items = computed<Item[]>(() => {
  const out: Item[] = []
  for (const field of leftFields.value) out.push({ kind: 'field', field, at: out.length })
  if (showHistoryKey.value) out.push({ kind: 'historyKey', at: out.length })
  if (pending.value === null && typed.value !== '') out.push({ kind: 'search', at: out.length })
  if (currentField.value === 'history') {
    editor.labelHistory.forEach((_, i) => out.push({ kind: 'past', i, at: out.length }))
    return out
  }
  let group: string | undefined
  for (const value of values.value) {
    out.push({ kind: 'value', value, mark: marks.value.get(value.key), groupStart: value.group !== undefined && value.group !== group, at: out.length })
    group = value.group
  }
  return out
})

const leftItems = computed(() => items.value.filter((i): i is Extract<Item, { kind: 'field' }> => i.kind === 'field'))
const searchItem = computed(() => items.value.find((i): i is Extract<Item, { kind: 'search' }> => i.kind === 'search'))
const historyKey = computed(() => items.value.find((i): i is Extract<Item, { kind: 'historyKey' }> => i.kind === 'historyKey'))
const pastItems = computed(() => items.value.filter((i): i is Extract<Item, { kind: 'past' }> => i.kind === 'past'))
const valueItems = computed(() => items.value.filter((i): i is Extract<Item, { kind: 'value' }> => i.kind === 'value'))

// A new set of choices starts the highlight at its first sensible entry: the
// values once a field is chosen, otherwise the top of the list.
watch([() => pending.value?.field, () => pending.value?.edit, typed, activeLine], () => {
  const firstValue = items.value.find((i) => i.kind === 'value' || i.kind === 'search')
  hl.value = pending.value !== null || leftItems.value.length === 0 ? (firstValue?.at ?? 0) : 0
})

// ── Where the picker stands ──

const popAt = ref({ left: 0, top: 0 })
const popStyle = computed(() => ({
  left: `${popAt.value.left}px`,
  top: `${popAt.value.top}px`,
  maxHeight: `calc(100vh - ${popAt.value.top + 12}px)`,
}))

/** Just past the column's right edge, level with the top of the box. */
function place() {
  const column = rootEl.value?.getBoundingClientRect()
  const box = boxEl.value?.getBoundingClientRect()
  if (!column || !box) return
  popAt.value = { left: column.right + 6, top: box.top }
}

useEventListener(window, 'resize', () => open.value && place())

// ── Acting ──

function hover(key: FilterField | 'history') {
  if (pending.value === null) hovered.value = key
}

function focusInput() {
  void nextTick(() => {
    place()
    input()?.focus()
  })
}

function openBox() {
  if (!open.value) open.value = true
  focusInput()
}

/** Closing keeps what was asked, drops the lines left empty, and offers it to the history. */
function close() {
  editor.rememberLabelFilter()
  open.value = false
  pending.value = null
  setLines(liveLines(editor.labelFilterLines))
  activeLine.value = 0
}

function commitSearch() {
  editor.labelQuery = typed.value
  close()
}

function take(at: number) {
  const item = items.value[at]
  if (item === undefined) return
  if (item.kind === 'search') {
    commitSearch()
    return
  }
  if (item.kind === 'historyKey') {
    hovered.value = 'history'
    return
  }
  if (item.kind === 'past') {
    const past = editor.labelHistory[item.i]
    if (past === undefined) return
    setLines(past.lines)
    editor.labelQuery = past.query
    text.value = past.query
    close()
    return
  }
  if (item.kind === 'field') {
    pending.value = { field: item.field, not: typed.value.startsWith('-'), edit: null }
    hovered.value = item.field
    text.value = ''
    return
  }
  const field = valueField.value
  if (field === undefined) return
  const value = { key: item.value.key, label: item.value.label }
  const editing = pending.value?.edit ?? null
  if (editing !== null) {
    const next = line.value.flatMap((c, i) => {
      if (i !== editing) return [c]
      const values = item.mark ? c.values.filter((v) => v.key !== value.key) : [...c.values, value]
      return values.length > 0 ? [{ ...c, values }] : []
    })
    if (next.length < line.value.length) pending.value = null
    setLine(next)
  } else if (item.mark) {
    setLine(
      line.value.flatMap((c) => {
        if (c.field !== field) return [c]
        const values = c.values.filter((v) => v.key !== value.key)
        return values.length > 0 ? [{ ...c, values }] : []
      }),
    )
    pending.value = null
  } else {
    setLine([...line.value, { field, not: pending.value?.not ?? false, values: [value] }])
    pending.value = null
  }
  text.value = ''
}

function editPill(at: number, i: number) {
  const c = lines.value[at]?.[i]
  if (c === undefined) return
  activeLine.value = at
  pending.value = { field: c.field, not: c.not, edit: i }
  text.value = ''
  openBox()
}

function removePill(at: number, i: number) {
  setLines(lines.value.map((l, j) => (j === at ? l.filter((_, k) => k !== i) : l)))
  pending.value = null
}

function addLine() {
  setLines([...lines.value, []])
  activeLine.value = lines.value.length - 1
  pending.value = null
  text.value = ''
  focusInput()
}

function removeLine(at: number) {
  setLines(lines.value.filter((_, j) => j !== at))
  activeLine.value = Math.max(0, Math.min(activeLine.value, lines.value.length - 1))
  pending.value = null
  focusInput()
}

function clearAll() {
  setLines([])
  editor.labelQuery = ''
  text.value = ''
  open.value = false
  pending.value = null
  activeLine.value = 0
}

function onBoxDown(e: MouseEvent) {
  if (e.target instanceof HTMLInputElement) return
  e.preventDefault()
  openBox()
}

function onLineDown(at: number, e: MouseEvent) {
  if (e.target instanceof HTMLInputElement) return
  e.preventDefault()
  e.stopPropagation()
  if (at !== activeLine.value) {
    activeLine.value = at
    pending.value = null
    text.value = ''
  }
  openBox()
}

/** Typing a field's name and a colon starts that pill, as picking it would. */
function onInput() {
  const m = text.value.match(/^(-?)([^:：\s]+)[:：]$/)
  const field = m ? FILTER_FIELD_BY_KEY[m[2]!] : undefined
  if (pending.value === null && field !== undefined) {
    pending.value = { field, not: m![1] === '-', edit: null }
    hovered.value = field
    text.value = ''
  }
}

/** Moving onto a key shows its values, as the pointer does. */
function follow() {
  const item = items.value[hl.value]
  if (item?.kind === 'field') hover(item.field)
  else if (item?.kind === 'historyKey') hover('history')
}

function onKey(e: KeyboardEvent) {
  const n = items.value.length
  if (e.key === 'ArrowDown' && n > 0) {
    e.preventDefault()
    hl.value = (hl.value + 1) % n
    follow()
  } else if (e.key === 'ArrowUp' && n > 0) {
    e.preventDefault()
    hl.value = (hl.value - 1 + n) % n
    follow()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const item = items.value[hl.value]
    const picking = pending.value !== null || typed.value !== '' || item?.kind === 'past'
    if (item && picking) take(hl.value)
    else commitSearch()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    if (pending.value !== null) pending.value = null
    else {
      close()
      emit('leave')
    }
  } else if (e.key === 'Backspace' && text.value === '') {
    e.preventDefault()
    if (pending.value !== null) pending.value = null
    else if (line.value.length > 0) setLine(line.value.slice(0, -1))
    else if (lines.value.length > 1) removeLine(activeLine.value)
  }
}

useEventListener(
  window,
  'pointerdown',
  (e: PointerEvent) => {
    if (!open.value || !(e.target instanceof Node)) return
    if (rootEl.value?.contains(e.target) || popEl.value?.contains(e.target)) return
    close()
  },
  { capture: true },
)

// The store clears the narrowing when another project opens; the box follows.
watch(
  () => editor.labelQuery,
  (query) => {
    if (query === '' && !open.value) text.value = ''
  },
)

defineExpose({ focus: openBox })
</script>

<style scoped>
.qbox {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 1.75rem;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 0.5rem;
  background: var(--background);
  cursor: text;
}
.qbox-open {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px color-mix(in oklch, var(--primary) 18%, transparent);
}
.qline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  min-height: 1.5rem;
  padding: 1px 4px;
  border-radius: 0.375rem;
}
.qline-active {
  background: color-mix(in oklch, var(--primary) 7%, transparent);
}
.or-sep {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 6px;
  font-size: 10px;
  font-weight: 600;
  color: var(--primary);
}
.or-sep::before,
.or-sep::after {
  content: '';
  flex: 1;
  height: 1px;
  background: color-mix(in oklch, var(--primary) 30%, transparent);
}
.or-word {
  font-size: 10px;
  font-weight: 600;
  color: var(--primary);
}
.line-x {
  display: inline-grid;
  place-items: center;
  width: 1.125rem;
  height: 1.125rem;
  margin-left: auto;
  border-radius: 0.25rem;
  color: var(--muted-foreground);
}
.line-x:hover {
  background: var(--secondary);
}
.add-line {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  gap: 3px;
  height: 1.25rem;
  margin: 1px 4px 2px;
  padding: 0 0.5rem;
  border-radius: 0.375rem;
  border: 1px dashed var(--input);
  color: var(--muted-foreground);
}
.add-line:hover {
  border-color: var(--primary);
  color: var(--foreground);
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 1.375rem;
  max-width: 100%;
  padding: 0 3px 0 6px;
  border-radius: 0.375rem;
  background: var(--secondary);
  white-space: nowrap;
  cursor: pointer;
}
.pill b {
  font-weight: 600;
}
.pill-not {
  background: color-mix(in oklch, var(--destructive) 14%, var(--secondary));
}
.pill-no {
  color: var(--destructive);
  font-weight: 500;
}
.pill-editing {
  background: color-mix(in oklch, var(--primary) 18%, var(--secondary));
}
.pill-x {
  display: inline-grid;
  place-items: center;
  width: 1rem;
  height: 1rem;
  border-radius: 0.25rem;
  color: var(--muted-foreground);
}
.pill-x:hover {
  background: color-mix(in oklch, var(--foreground) 10%, transparent);
}
.status-btn {
  padding: 0 0.375rem;
  border-radius: 0.25rem;
  border: 1px solid var(--border);
  color: var(--foreground);
}
.status-btn:hover {
  background: var(--secondary);
}
.status-stale {
  border-color: var(--primary);
  color: var(--primary);
}
.qpop {
  position: fixed;
  z-index: 50;
  display: grid;
  grid-template-columns: 7rem 1fr;
  width: 26rem;
  border: 1px solid var(--border);
  border-radius: 0.625rem;
  background: var(--popover);
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.2);
  overflow: hidden;
  font-size: 0.75rem;
  color: var(--foreground);
}
.pane-left {
  overflow-y: auto;
  padding: 4px;
  border-right: 1px solid var(--border);
}
.pane-right {
  overflow-y: auto;
  padding: 4px;
  min-width: 0;
}
.pane-sep {
  height: 1px;
  margin: 4px 2px;
  background: var(--border);
}
.field-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 5px 8px;
  border-radius: 0.375rem;
  text-align: left;
}
.field-current {
  background: var(--secondary);
  font-weight: 500;
}
.field-hl {
  box-shadow: inset 0 0 0 1.5px var(--primary);
}
.pane-head {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px 3px;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted-foreground);
}
.pane-group {
  padding: 6px 8px 2px;
  font-size: 10px;
  color: var(--muted-foreground);
}
.value-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 5px 8px;
  border-radius: 0.375rem;
  text-align: left;
}
.value-item:hover,
.value-hl {
  background: var(--secondary);
}
.swatch {
  width: 10px;
  height: 10px;
  flex-shrink: 0;
  border-radius: 3px;
  border: 1px solid var(--border);
}
.check {
  width: 11px;
  height: 11px;
  flex-shrink: 0;
  border-radius: 3px;
  border: 1.5px solid var(--input);
}
.check-on {
  background: var(--primary);
  border-color: var(--primary);
}
.check-not {
  background: var(--destructive);
  border-color: var(--destructive);
}
</style>
