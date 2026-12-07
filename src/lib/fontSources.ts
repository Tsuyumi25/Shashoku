import type { FontEntry } from '@shared/fonts/types'

/** Where a family came from: the platform's own directories, or a folder the user added. */
export type FontSource = { kind: 'system' } | { kind: 'folder'; path: string }

/** Within the folder itself, not merely a neighbour whose name begins the same way. */
export function isInside(path: string, folder: string): boolean {
  const root = folder.replace(/[\\/]+$/, '')
  return path.startsWith(`${root}/`) || path.startsWith(`${root}\\`)
}

/** A face reachable from two folders belongs to the first one listed. */
export function folderOf(entry: FontEntry, folders: readonly string[]): string | undefined {
  if (entry.origin.kind !== 'imported') return undefined
  return folders.find((folder) => isInside(entry.origin.path, folder))
}

export function inSource(entry: FontEntry, source: FontSource, folders: readonly string[]): boolean {
  if (source.kind === 'system') return entry.origin.kind === 'system'
  return folderOf(entry, folders) === source.path
}

/** The families each source brought in. Every listed folder has an entry, an empty one included. */
export function familiesBySource(
  entries: readonly FontEntry[],
  folders: readonly string[],
): { system: Set<string>; folders: Map<string, Set<string>> } {
  const system = new Set<string>()
  const byFolder = new Map(folders.map((folder) => [folder, new Set<string>()]))
  for (const entry of entries) {
    if (entry.origin.kind === 'system') system.add(entry.family)
    else {
      const folder = folderOf(entry, folders)
      if (folder !== undefined) byFolder.get(folder)!.add(entry.family)
    }
  }
  return { system, folders: byFolder }
}

export function folderName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '')
  return trimmed.slice(Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1) || trimmed
}
