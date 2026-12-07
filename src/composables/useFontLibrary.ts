import { ref } from 'vue'
import type { FontSource } from '@/lib/fontSources'

/** Where the font library's sidebar stands: a built-in list, one of the user's groups, or one source. */
export type FontLibrarySection =
  | { kind: 'all' }
  | { kind: 'fav' }
  | { kind: 'used' }
  | { kind: 'group'; id: string }
  | { kind: 'source'; source: FontSource }

/** Module-level so the sidebar and the list, mounted in different panels, read one place. */
const section = ref<FontLibrarySection>({ kind: 'all' })

export function sameSection(a: FontLibrarySection, b: FontLibrarySection): boolean {
  if (a.kind === 'group' && b.kind === 'group') return a.id === b.id
  if (a.kind === 'source' && b.kind === 'source') {
    return a.source.kind === b.source.kind && (a.source.kind === 'system' || (b.source.kind === 'folder' && a.source.path === b.source.path))
  }
  return a.kind === b.kind
}

export function useFontLibrary() {
  return { section }
}
