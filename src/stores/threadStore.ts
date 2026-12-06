import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { SourceBody, TextLayerEntry } from '@shared/page/types'
import { shownCodeOf } from '@shared/page/units'
import {
  isOpen,
  parseThreads,
  serializeThreads,
  type Thread,
  type ThreadEntry,
  type ThreadsFile,
  type VersionOrigin,
} from '@shared/threads/threads'
import { addressOf } from '@/mcp/collect'
import { useEditorStore } from '@/stores/editorStore'
import { useNoticeStore } from '@/stores/noticeStore'
import { useProjectStore } from '@/stores/projectStore'

/** Who an agent's entry came from, stamped by the MCP server. */
export interface AgentWriter {
  source?: string
  session: string
}

/** Every block's audit thread: what agents and people said about its words, and the versions kept. */
export const useThreadStore = defineStore('threads', () => {
  const project = useProjectStore()
  const file = ref<ThreadsFile>({ version: 1, told: 0, threads: [] })
  /** Session state, as the OCR boxes' switch is: whether the canvas pins threads to their blocks. */
  const audit = ref(false)
  /** The block whose thread the audit tab shows, or null for the list of every thread. */
  const selected = ref<string | null>(null)
  let loadedFor: string | null = null
  /** The open project's read of threads.json; nothing is written for it until this settles. */
  let loaded: Promise<void> = Promise.resolve()
  /** Writes run one at a time, in the order they were asked for. */
  let writing: Promise<unknown> = Promise.resolve()

  watch(
    () => (project.isOpen ? project.shashokuDir : null),
    (dir) => {
      loadedFor = dir
      selected.value = null
      file.value = { version: 1, told: 0, threads: [] }
      if (dir === null) return
      loaded = window.api.readThreads(dir).then((raw) => {
        const read = parseThreads(raw)
        // Anything written while the file was being read arrived after it was written.
        if (loadedFor === dir) file.value = { ...read, threads: [...read.threads, ...file.value.threads] }
      })
    },
    { immediate: true },
  )

  /**
   * Waits out the project's read, or a write made while it was in flight
   * would put down a file holding only what arrived since. A write whose
   * project has been closed by its turn is dropped: what it held went with it.
   */
  function save(): Promise<void> {
    const dir = loadedFor
    if (dir === null) return Promise.resolve()
    const after = loaded
    const run = writing.then(async () => {
      await after
      if (loadedFor === dir) await window.api.writeThreads(dir, serializeThreads(file.value))
    })
    writing = run.catch(() => {})
    return run
  }

  const byBlock = computed(() => new Map(file.value.threads.map((t) => [t.blockId, t])))
  const pageOrder = computed(() => new Map(project.files.map((f, i) => [f.pageId, i])))
  const ordered = computed(() =>
    file.value.threads
      .filter((t) => t.entries.length > 0)
      .map((t, at) => ({ t, at }))
      .sort((a, b) => (pageOrder.value.get(a.t.pageId) ?? 1e9) - (pageOrder.value.get(b.t.pageId) ?? 1e9) || a.at - b.at)
      .map(({ t }) => t),
  )
  const openCount = computed(() => ordered.value.filter(isOpen).length)
  /** Threads a person has added to since agents were last told. */
  const untold = computed(() => ordered.value.filter((t) => t.entries.some((e) => e.who === 'human' && e.at > file.value.told)))

  function threadFor(pageId: string, block: TextLayerEntry): Thread {
    const held = byBlock.value.get(block.id)
    if (held) return held
    const made: Thread = { blockId: block.id, pageId, side: block.side, entries: [] }
    file.value.threads.push(made)
    return file.value.threads[file.value.threads.length - 1]
  }

  function blockOf(t: Thread): TextLayerEntry | undefined {
    return project.blockById(t.pageId, t.blockId)
  }

  /** What the block reads as now, line by line; null once the block is gone. */
  function linesOf(t: Thread): string[] | null {
    const block = blockOf(t)
    return block ? shownCodeOf(block).split('\n') : null
  }

  /** The block's address for people and agents alike: `p7/s3` for the artwork's words. */
  function refOf(t: Thread): string {
    const block = blockOf(t)
    if (t.side === 'source') return `${t.pageId}/s${block?.no ?? '?'}`
    return addressOf(project.files, project.faces, t.blockId)?.ref ?? t.pageId
  }

  const stamp = (who: AgentWriter | null) =>
    who === null
      ? { id: crypto.randomUUID(), who: 'human' as const, at: Date.now() }
      : { id: crypto.randomUUID(), who: 'agent' as const, at: Date.now(), ...(who.source ? { source: who.source } : {}), session: who.session }

  function version(t: Thread, origin: VersionOrigin, lines: readonly string[], who: AgentWriter | null) {
    t.entries.push({ ...stamp(who), kind: 'version', origin, lines: [...lines] })
  }

  /** An agent's write: the words it replaced and the words it wrote both stay in the thread. */
  function agentWrite(pageId: string, block: TextLayerEntry, lines: readonly string[], who: AgentWriter) {
    const t = threadFor(pageId, block)
    version(t, 'before-write', shownCodeOf(block).split('\n'), who)
    project.writeShownLines(pageId, block.id, lines)
    version(t, 'write', lines, who)
  }

  function agentComment(pageId: string, block: TextLayerEntry, text: string, suggestions: readonly string[][], who: AgentWriter) {
    threadFor(pageId, block).entries.push({ ...stamp(who), kind: 'note', text, suggestions: suggestions.map((s) => [...s]) })
  }

  function agentResolve(t: Thread, who: AgentWriter) {
    t.entries.push({ ...stamp(who), kind: 'resolve' })
  }

  /** The thread the audit tab shows: the selected block's, made on the spot when it has none yet. */
  const current = computed(() => {
    if (selected.value === null) return null
    const held = byBlock.value.get(selected.value)
    if (held) return held
    for (const f of project.files) {
      const block = project.blockById(f.pageId, selected.value)
      if (block) return { blockId: block.id, pageId: f.pageId, side: block.side, entries: [] } satisfies Thread
    }
    return null
  })

  /** The thread a person is acting on, kept in the file from the first act. */
  function held(t: Thread): Thread {
    const block = blockOf(t)
    return byBlock.value.get(t.blockId) ?? (block ? threadFor(t.pageId, block) : t)
  }

  function reply(t: Thread, text: string) {
    held(t).entries.push({ ...stamp(null), kind: 'note', text, suggestions: [] })
    void save()
  }

  function keep(t: Thread) {
    const lines = linesOf(t)
    if (!lines) return
    version(held(t), 'kept', lines, null)
    void save()
  }

  function resolve(t: Thread) {
    held(t).entries.push({ ...stamp(null), kind: 'resolve' })
    void save()
  }

  /**
   * A person taking one of the texts on offer, as one undoable step. Taking a
   * note's suggestion answers the note, so the thread is resolved with it.
   */
  function take(t: Thread, lines: readonly string[], answers: boolean) {
    const editor = useEditorStore()
    const block = blockOf(t)
    if (!block || editor.isLayerLocked(block.id)) {
      useNoticeStore().say('這一塊改不了：方塊已經不在，或圖層鎖住了')
      return
    }
    if (block.side === 'source') {
      const before: SourceBody = { ...block.body, lines: [...block.body.lines], style: { ...block.body.style } }
      const after: SourceBody = { ...before, lines: [...lines], by: 'human' }
      editor.pushCommand({
        label: `take-reading ${block.id}`,
        do: () => project.setLabelSource(t.pageId, block.id, after),
        undo: () => project.setLabelSource(t.pageId, block.id, before),
      })
    } else {
      editor.cmdUpdateLabelText(t.pageId, block.id, shownCodeOf(block), lines.join('\n'))
    }
    if (answers && isOpen(held(t))) resolve(t)
  }

  /** Anyone may rewrite or remove anyone's entry: the people on a book are its collaborators. */
  function editNote(t: Thread, entryId: string, text: string) {
    const e = t.entries.find((x) => x.id === entryId)
    if (e?.kind !== 'note') return
    e.text = text
    void save()
  }

  function remove(t: Thread, entryId: string) {
    t.entries = t.entries.filter((x) => x.id !== entryId)
    void save()
  }

  function message(): string {
    const lines = ['Shashoku：對方請你看一下現狀。']
    for (const t of untold.value) {
      const fresh = t.entries.filter((e) => e.who === 'human' && e.at > file.value.told)
      const said = fresh.map((e: ThreadEntry) => (e.kind === 'note' ? '留言' : e.kind === 'resolve' ? '結案' : '存了一版'))
      lines.push(`- ${refOf(t)}：${[...new Set(said)].join('、')}${isOpen(t) ? '' : '（已結）'}`)
    }
    lines.push('串掛在 get_texts 的句子底下；用 get_texts changed_only 讀取變動。')
    return lines.join('\n')
  }

  /** Wakes the agents whose threads a person answered, or the most recent one when none is waiting. */
  async function tellAgents() {
    const sessions = [...new Set(untold.value.flatMap((t) => t.entries.flatMap((e) => (e.session ? [e.session] : []))))]
    const reached = await window.api.mcpNotify(sessions, message())
    const notice = useNoticeStore()
    if (reached === 0) {
      notice.say('沒有連線中的 agent')
      return
    }
    file.value.told = Date.now()
    await save()
    notice.say(`已告訴 ${reached} 個 agent`)
  }

  return {
    audit,
    selected,
    byBlock,
    ordered,
    openCount,
    untold,
    current,
    linesOf,
    refOf,
    blockOf,
    agentWrite,
    agentComment,
    agentResolve,
    reply,
    keep,
    resolve,
    take,
    editNote,
    remove,
    save,
    tellAgents,
  }
})
