import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { parseEdits, serializeEdits, type EditStatus, type ProposedEdit } from '@shared/edits/edits'
import type { SourceBody } from '@shared/page/types'
import { shownCodeOf } from '@shared/page/units'
import { useEditorStore } from '@/stores/editorStore'
import { useNoticeStore } from '@/stores/noticeStore'
import { useProjectStore } from '@/stores/projectStore'

/** Corrections agents have asked to make, waiting for a person's tick, and the verdicts not yet told. */
export const useEditStore = defineStore('edits', () => {
  const project = useProjectStore()
  const edits = ref<ProposedEdit[]>([])
  const cursor = ref<string | null>(null)
  let loadedFor: string | null = null

  watch(
    () => (project.isOpen ? project.shashokuDir : null),
    async (dir) => {
      loadedFor = dir
      edits.value = []
      if (dir === null) return
      const raw = await window.api.readEdits(dir)
      // Anything proposed while the file was being read arrived after it was written.
      if (loadedFor === dir) edits.value = [...parseEdits(raw), ...edits.value]
    },
    { immediate: true },
  )

  async function save() {
    const dir = loadedFor
    if (dir !== null) await window.api.writeEdits(dir, serializeEdits(edits.value))
  }

  const pageOrder = computed(() => new Map(project.files.map((f, i) => [f.pageId, i])))

  /** In the chapter's page order, then in the order they arrived. */
  const ordered = computed(() =>
    edits.value
      .map((edit, at) => ({ edit, at }))
      .sort((a, b) => (pageOrder.value.get(a.edit.pageId) ?? 1e9) - (pageOrder.value.get(b.edit.pageId) ?? 1e9) || a.at - b.at)
      .map(({ edit }) => edit),
  )
  const pending = computed(() => ordered.value.filter((e) => e.status === 'pending'))
  const decided = computed(() => ordered.value.filter((e) => e.status !== 'pending'))

  /** What the block reads as now, or null once the block is gone. */
  function currentOf(edit: ProposedEdit): string | null {
    const block = project.blockById(edit.pageId, edit.blockId)
    return block ? shownCodeOf(block) : null
  }

  /** A later proposal for the same block from the same session takes the place of the one still waiting. */
  function propose(edit: Omit<ProposedEdit, 'id' | 'status'>): boolean {
    const at = edits.value.findIndex(
      (e) => e.status === 'pending' && e.blockId === edit.blockId && e.session === edit.session,
    )
    const made: ProposedEdit = { ...edit, id: crypto.randomUUID(), status: 'pending' }
    if (at >= 0) edits.value.splice(at, 1, made)
    else edits.value.push(made)
    return at >= 0
  }

  function apply(edit: ProposedEdit): boolean {
    const editor = useEditorStore()
    const block = project.blockById(edit.pageId, edit.blockId)
    if (!block || editor.isLayerLocked(block.id)) return false
    if (block.side === 'source') {
      const before: SourceBody = { ...block.body, lines: [...block.body.lines], style: { ...block.body.style } }
      const after: SourceBody = { ...before, lines: [...edit.proposed], by: 'human' }
      return editor.pushCommand({
        label: `accept-edit ${block.id}`,
        do: () => project.setLabelSource(edit.pageId, block.id, after),
        undo: () => project.setLabelSource(edit.pageId, block.id, before),
      })
    }
    editor.cmdUpdateLabelText(edit.pageId, block.id, shownCodeOf(block), edit.proposed.join('\n'))
    return true
  }

  function decide(id: string, status: Exclude<EditStatus, 'pending'>) {
    const edit = edits.value.find((e) => e.id === id)
    if (!edit || edit.status !== 'pending') return
    if (status === 'accepted' && !apply(edit)) {
      useNoticeStore().say('這一塊改不了：方塊已經不在，或圖層鎖住了')
      return
    }
    edit.status = status
    void save()
  }

  function reveal(edit: ProposedEdit) {
    const editor = useEditorStore()
    cursor.value = edit.id
    if (editor.textSide !== edit.side) editor.setTextSide(edit.side)
    editor.revealLabel(edit.pageId, edit.blockId)
  }

  function message(): string {
    const accepted = decided.value.filter((e) => e.status === 'accepted')
    const rejected = decided.value.filter((e) => e.status === 'rejected')
    const lines = ['Shashoku：對方請你看一下現狀。']
    if (decided.value.length > 0 || pending.value.length > 0) {
      lines.push(`修正審核：接受 ${accepted.length}、拒絕 ${rejected.length}，還有 ${pending.value.length} 則未審。`)
    }
    for (const e of rejected) lines.push(`- 拒絕 ${e.ref}：「${e.base.join('⏎')}」→「${e.proposed.join('⏎')}」`)
    lines.push('接受的修正和對方自己的改動，用 get_texts changed_only 讀。')
    return lines.join('\n')
  }

  /** Wakes the agents whose proposals were decided; the verdicts told are dropped from the file. */
  async function tellAgents() {
    const told = decided.value
    const sessions = [...new Set(told.map((e) => e.session))]
    const reached = await window.api.mcpNotify(sessions, message())
    const notice = useNoticeStore()
    if (reached === 0) {
      notice.say('沒有連線中的 agent')
      return
    }
    const gone = new Set(told.map((e) => e.id))
    edits.value = edits.value.filter((e) => !gone.has(e.id))
    await save()
    notice.say(`已告訴 ${reached} 個 agent`)
  }

  return { edits, ordered, pending, decided, cursor, currentOf, propose, decide, reveal, tellAgents, save }
})
