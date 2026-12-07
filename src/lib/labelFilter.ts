import type { LayerEffect } from '@shared/effects/types'
import { strokesOf } from '@shared/effects/stroke'
import { tagsInRegistryOrder } from '@shared/tags/set'
import type { TagRegistry } from '@shared/tags/types'
import type { TextStyle } from '@shared/text-style/types'
import { valueOf, type ShelfObject } from '@/lib/shelfAttributes'
import type { LabelRow } from '@/lib/labelRows'
import type { TextSide } from '@shared/page/text'
import { isOpen, type Thread } from '@shared/threads/threads'

/** One thing a condition can ask of a sentence. */
export type FilterField =
  | 'tag'
  | 'audit'
  | 'font'
  | 'stroke'
  | 'size'
  | 'weight'
  | 'direction'
  | 'color'
  | 'tagSet'
  | 'translated'

/**
 * How a field is offered: `key` is what is typed before the colon and what a
 * pill reads, `title` and `hint` are the two lines in the picker.
 */
export const FILTER_FIELDS: readonly { id: FilterField; key: string; title: string; hint: string }[] = [
  { id: 'tag', key: '標籤', title: '有特定標籤', hint: '對白、音效、角色…' },
  { id: 'audit', key: '串', title: '有審計串', hint: '未結、已結、沒有串' },
  { id: 'font', key: '字型', title: '用特定字型', hint: '字型名稱' },
  { id: 'stroke', key: '描邊', title: '特定描邊', hint: '顏色、粗細，可以只挑一邊' },
  { id: 'size', key: '字級', title: '特定字級', hint: 'px' },
  { id: 'weight', key: '字粗', title: '特定字粗', hint: '標準、加粗、變細' },
  { id: 'direction', key: '方向', title: '直排或橫排', hint: '直排、橫排' },
  { id: 'color', key: '顏色', title: '特定文字色', hint: '色碼' },
  { id: 'tagSet', key: '組合', title: '特定標籤組合', hint: '兩個以上的標籤一起出現' },
  { id: 'translated', key: '翻譯', title: '翻譯狀態', hint: '已翻譯、未翻譯' },
]

export const FILTER_FIELD_BY_KEY: Readonly<Record<string, FilterField>> = Object.fromEntries(FILTER_FIELDS.map((f) => [f.key, f.id]))

export function filterFieldOf(id: FilterField) {
  return FILTER_FIELDS.find((f) => f.id === id)!
}

export interface FilterValue {
  key: string
  label: string
  swatch?: string
  /** A field whose values come in kinds — a stroke's colour and its width — says which. */
  group?: string
  order?: number
}

/**
 * One pill: every value in it is an alternative, and every pill narrows the
 * result further. A sentence carries several tags, so two tag pills asking for
 * both is the reading that matters; "either" is one pill with two values.
 */
export interface FilterCondition {
  field: FilterField
  not: boolean
  values: readonly { key: string; label: string }[]
}

export type AuditState = 'open' | 'resolved' | 'none'

/** What a sentence offers to be filtered on, gathered from the side being shown. */
export interface FilterSubject {
  tags: readonly string[]
  blocks: readonly { id: string; style: TextStyle; effects: readonly LayerEffect[] }[]
  audit: AuditState
  translated: boolean
}

export const STROKE_GROUPS = ['顏色', '粗細', '沒有'] as const

const AUDIT: Record<AuditState, FilterValue> = {
  open: { key: 'open', label: '未結', order: 0 },
  resolved: { key: 'resolved', label: '已結', order: 1 },
  none: { key: 'none', label: '沒有串', order: 2 },
}

function strokeValues(effects: readonly LayerEffect[]): FilterValue[] {
  const strokes = strokesOf(effects).filter((stroke) => stroke.width > 0)
  if (strokes.length === 0) return [{ key: 'none', label: '沒有描邊', group: '沒有' }]
  return strokes.flatMap((stroke) => {
    const color = stroke.color.toLowerCase()
    return [
      { key: `color:${color}`, label: color, swatch: color, group: '顏色' },
      { key: `width:${stroke.width}`, label: `${stroke.width}px`, group: '粗細', order: stroke.width },
    ]
  })
}

function styleValue(block: FilterSubject['blocks'][number], field: FilterField): FilterValue[] {
  const object: ShelfObject = { id: block.id, style: block.style, effects: block.effects, tags: [] }
  switch (field) {
    case 'font':
      return [valueOf(object, 'font')]
    case 'size':
      return [valueOf(object, 'size')]
    case 'direction':
      return [valueOf(object, 'direction')]
    case 'color':
      return [valueOf(object, 'color')]
    case 'weight': {
      const w = block.style.weightPx
      return [{ key: String(w), label: w === 0 ? '標準' : w > 0 ? `+${w}` : String(w), order: w }]
    }
    case 'stroke':
      return strokeValues(block.effects)
    default:
      return []
  }
}

/**
 * The values a sentence holds for a field; a sentence set in several blocks holds each block's.
 * A combination is two tags or more: one tag alone, or none, is the tag field's to answer.
 */
export function subjectValues(subject: FilterSubject, field: FilterField, registry: TagRegistry): FilterValue[] {
  if (field === 'tagSet') {
    if (subject.tags.length < 2) return []
    const tags = tagsInRegistryOrder(subject.tags, registry)
    return [{ key: [...tags].sort().join('\n'), label: tags.join('＋') }]
  }
  if (field === 'tag') {
    if (subject.tags.length === 0) return [{ key: '', label: '沒有標籤' }]
    return tagsInRegistryOrder(subject.tags, registry).map((tag) => ({ key: tag, label: tag, swatch: registry.find((entry) => entry.name === tag)?.color }))
  }
  if (field === 'audit') return [AUDIT[subject.audit]]
  if (field === 'translated') return [subject.translated ? { key: 'yes', label: '已翻譯' } : { key: 'no', label: '未翻譯' }]
  const seen = new Map<string, FilterValue>()
  for (const block of subject.blocks) for (const value of styleValue(block, field)) seen.set(value.key, value)
  return [...seen.values()]
}

export function subjectMatches(subject: FilterSubject, conditions: readonly FilterCondition[], registry: TagRegistry): boolean {
  return conditions.every((condition) => {
    const wanted = new Set(condition.values.map((v) => v.key))
    const has = subjectValues(subject, condition.field, registry).some((v) => wanted.has(v.key))
    return condition.not ? !has : has
  })
}

/**
 * The whole query: a sentence passes by answering any one line, and a line by
 * answering every pill in it. A line with no pills yet asks nothing.
 */
export type FilterLines = readonly (readonly FilterCondition[])[]

export function liveLines(lines: FilterLines): FilterLines {
  return lines.filter((line) => line.length > 0)
}

export function subjectAnswers(subject: FilterSubject, lines: FilterLines, registry: TagRegistry): boolean {
  const live = liveLines(lines)
  return live.length === 0 || live.some((line) => subjectMatches(subject, line, registry))
}

const ORDERED: Partial<Record<FilterField, true>> = { size: true, weight: true, audit: true }

/** The values a field takes among `subjects`, with how many hold each: kinds first, then amounts in order or the biggest first. */
export function valuesAmong(
  subjects: readonly FilterSubject[],
  field: FilterField,
  registry: TagRegistry,
): (FilterValue & { count: number })[] {
  const byKey = new Map<string, FilterValue & { count: number }>()
  for (const subject of subjects) {
    for (const value of subjectValues(subject, field, registry)) {
      const held = byKey.get(value.key)
      if (held) held.count += 1
      else byKey.set(value.key, { ...value, count: 1 })
    }
  }
  const group = (v: FilterValue) => (v.group === undefined ? 0 : STROKE_GROUPS.indexOf(v.group as (typeof STROKE_GROUPS)[number]))
  return [...byKey.values()].sort((a, b) => {
    const byGroup = group(a) - group(b)
    if (byGroup !== 0) return byGroup
    if (ORDERED[field] || a.group === '粗細') return (a.order ?? 0) - (b.order ?? 0)
    return b.count - a.count
  })
}

/** A row of the list as the filter reads it: its blocks on the side shown, and its threads by block. */
export function subjectOfRow(row: LabelRow, side: TextSide, threadOf: (blockId: string) => Thread | undefined): FilterSubject {
  const threads = row.blocks.flatMap((block) => threadOf(block.id) ?? []).filter((t) => t.entries.length > 0)
  return {
    tags: row.tags,
    blocks: row.blocks.map((block) => ({ id: block.id, style: block.body.style, effects: block.effects ?? [] })),
    audit: threads.some(isOpen) ? 'open' : threads.length > 0 ? 'resolved' : 'none',
    translated: (side === 'translation' ? row.main : row.opposite).trim() !== '',
  }
}
