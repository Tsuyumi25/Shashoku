export type Segment = { kind: 'same' | 'del' | 'ins'; text: string }

/** Character LCS; a balloon is a few dozen characters, so the table stays small. */
export function diffChars(a: string, b: string): Segment[] {
  const x = [...a]
  const y = [...b]
  const n = x.length
  const m = y.length
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const out: Segment[] = []
  const push = (kind: Segment['kind'], ch: string) => {
    const last = out[out.length - 1]
    if (last?.kind === kind) last.text += ch
    else out.push({ kind, text: ch })
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push('same', x[i])
      i++
      j++
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      push('del', x[i++])
    } else {
      push('ins', y[j++])
    }
  }
  while (i < n) push('del', x[i++])
  while (j < m) push('ins', y[j++])
  return out
}

/** The changed runs only, each with a little of what stands around it. */
export function changedRuns(segments: Segment[], context = 3): { before: string; del: string; ins: string; after: string }[] {
  const runs: { before: string; del: string; ins: string; after: string }[] = []
  for (let k = 0; k < segments.length; k++) {
    const s = segments[k]
    if (s.kind === 'same') continue
    let del = ''
    let ins = ''
    let end = k
    while (end < segments.length && segments[end].kind !== 'same') {
      if (segments[end].kind === 'del') del += segments[end].text
      else ins += segments[end].text
      end++
    }
    const prev = segments[k - 1]
    const next = segments[end]
    runs.push({
      before: prev?.kind === 'same' ? [...prev.text].slice(-context).join('') : '',
      del,
      ins,
      after: next?.kind === 'same' ? [...next.text].slice(0, context).join('') : '',
    })
    k = end - 1
  }
  return runs
}
