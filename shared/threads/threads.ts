import type { TextSide } from "../page/text";

export const THREADS_FILENAME = "threads.json";

export type ThreadAuthor = "agent" | "human";

/** Why a version was kept: an agent's write, the words that write replaced, or a person pressing for it. */
export type VersionOrigin = "write" | "before-write" | "kept";

interface EntryBase {
  id: string;
  who: ThreadAuthor;
  /** The writing client, from the MCP session's clientInfo; agents only. */
  source?: string;
  /** The MCP session that wrote it, which is the one woken when a person answers. */
  session?: string;
  at: number;
}

export type ThreadEntry =
  | (EntryBase & { kind: "note"; text: string; suggestions: string[][] })
  | (EntryBase & { kind: "version"; origin: VersionOrigin; lines: string[] })
  | (EntryBase & { kind: "resolve" });

/**
 * Everything said and kept about one block's words, keyed by the block id:
 * regrouping sentences moves a block between them without changing its id.
 */
export interface Thread {
  blockId: string;
  pageId: string;
  side: TextSide;
  entries: ThreadEntry[];
}

export interface ThreadsFile {
  version: 1;
  /** When agents were last told what changed; entries after it are what the next wake-up reports. */
  told: number;
  threads: Thread[];
}

/** A thread is open while a note has come after its last resolve. */
export function isOpen(thread: Thread): boolean {
  for (let i = thread.entries.length - 1; i >= 0; i--) {
    const kind = thread.entries[i].kind;
    if (kind === "note") return true;
    if (kind === "resolve") return false;
  }
  return false;
}

function isLines(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((l) => typeof l === "string");
}

function isEntry(value: unknown): value is ThreadEntry {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  if (typeof e.id !== "string" || (e.who !== "agent" && e.who !== "human") || typeof e.at !== "number") return false;
  if (e.kind === "note") return typeof e.text === "string" && Array.isArray(e.suggestions) && e.suggestions.every(isLines);
  if (e.kind === "version") return isLines(e.lines) && (e.origin === "write" || e.origin === "before-write" || e.origin === "kept");
  return e.kind === "resolve";
}

function isThread(value: unknown): value is Thread {
  if (typeof value !== "object" || value === null) return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.blockId === "string" &&
    typeof t.pageId === "string" &&
    (t.side === "source" || t.side === "translation") &&
    Array.isArray(t.entries)
  );
}

/** TODO: experimental — an unreadable file or entry is dropped rather than reported. */
export function parseThreads(raw: string | null): ThreadsFile {
  const empty: ThreadsFile = { version: 1, told: 0, threads: [] };
  if (raw === null) return empty;
  try {
    const file = JSON.parse(raw) as Partial<ThreadsFile>;
    const threads = Array.isArray(file.threads)
      ? file.threads.filter(isThread).map((t) => ({ ...t, entries: t.entries.filter(isEntry) }))
      : [];
    return { version: 1, told: typeof file.told === "number" ? file.told : 0, threads };
  } catch {
    return empty;
  }
}

export function serializeThreads(file: ThreadsFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}
