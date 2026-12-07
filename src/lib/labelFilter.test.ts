import { describe, expect, it } from 'vitest'
import type { LayerEffect } from '@shared/effects/types'
import { DEFAULT_TEXT_STYLE } from '@shared/text-style/types'
import { subjectAnswers, subjectMatches, valuesAmong, type FilterCondition, type FilterSubject } from '@/lib/labelFilter'

const stroke = (color: string, width: number): LayerEffect => ({ kind: 'stroke', width, color, position: 'outside' })

function subject(tags: string[], effects: LayerEffect[] = [], audit: FilterSubject['audit'] = 'none'): FilterSubject {
  return { tags, blocks: [{ id: 'b', style: DEFAULT_TEXT_STYLE, effects }], audit, translated: true }
}

const pill = (field: FilterCondition['field'], ...keys: string[]): FilterCondition => ({
  field,
  not: false,
  values: keys.map((key) => ({ key, label: key })),
})

describe('subjectMatches', () => {
  it('narrows with every pill, so two tag pills ask for both tags', () => {
    const both = subject(['對白', '鈴々'])
    const one = subject(['對白', '愛紗'])
    const conditions = [pill('tag', '對白'), pill('tag', '鈴々')]

    expect(subjectMatches(both, conditions, [])).toBe(true)
    expect(subjectMatches(one, conditions, [])).toBe(false)
  })

  it('takes the values inside one pill as alternatives', () => {
    const conditions = [pill('tag', '鈴々', '愛紗')]

    expect(subjectMatches(subject(['愛紗']), conditions, [])).toBe(true)
    expect(subjectMatches(subject(['動作']), conditions, [])).toBe(false)
  })

  it('asks a stroke for its colour and its width apart', () => {
    const white5 = subject([], [stroke('#FFFFFF', 5)])
    const white3 = subject([], [stroke('#ffffff', 3)])

    expect(subjectMatches(white3, [pill('stroke', 'color:#ffffff')], [])).toBe(true)
    expect(subjectMatches(white3, [pill('stroke', 'color:#ffffff'), pill('stroke', 'width:5')], [])).toBe(false)
    expect(subjectMatches(white5, [pill('stroke', 'color:#ffffff'), pill('stroke', 'width:5')], [])).toBe(true)
  })

  it('turns a pill around when it says "not"', () => {
    const condition = { ...pill('audit', 'open'), not: true }

    expect(subjectMatches(subject([], [], 'open'), [condition], [])).toBe(false)
    expect(subjectMatches(subject([], [], 'resolved'), [condition], [])).toBe(true)
  })
})

describe('subjectAnswers', () => {
  it('lets a sentence through on any one line, each line asking for all its pills', () => {
    const lines = [[pill('tag', '鈴々'), pill('tag', '對白')], [pill('tag', '音效')]]

    expect(subjectAnswers(subject(['鈴々', '對白']), lines, [])).toBe(true)
    expect(subjectAnswers(subject(['音效']), lines, [])).toBe(true)
    expect(subjectAnswers(subject(['鈴々', '動作']), lines, [])).toBe(false)
  })

  it('asks nothing of a line with no pills', () => {
    expect(subjectAnswers(subject(['動作']), [[pill('tag', '音效')], []], [])).toBe(false)
    expect(subjectAnswers(subject(['動作']), [[]], [])).toBe(true)
  })
})

describe('valuesAmong', () => {
  it('lists a stroke as colours, then widths, then none, each counted', () => {
    const values = valuesAmong(
      [subject([], [stroke('#ffffff', 5)]), subject([], [stroke('#ffffff', 3)]), subject([])],
      'stroke',
      [],
    )

    expect(values.map((v) => [v.group, v.label, v.count])).toEqual([
      ['顏色', '#ffffff', 2],
      ['粗細', '3px', 1],
      ['粗細', '5px', 1],
      ['沒有', '沒有描邊', 1],
    ])
  })

  it('offers a combination only where two tags or more meet, leaving single tags to the tag field', () => {
    const values = valuesAmong([subject(['對白', '鈴々']), subject(['音效']), subject([])], 'tagSet', [])

    expect(values.map((v) => v.label)).toEqual(['對白＋鈴々'])
  })
})
