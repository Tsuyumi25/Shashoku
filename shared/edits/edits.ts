import type { TextSide } from "../page/text";

export const EDITS_FILENAME = "edits.json";

export type EditStatus = "pending" | "accepted" | "rejected";

/**
 * A correction an agent asked to make to one block's words, waiting for a
 * person's tick. Both ends are held whole, so a block changed since the agent
 * read it can show what changed on each side.
 */
export interface ProposedEdit {
  id: string;
  /** The address as the agent wrote it, which is how the agent is told about it again. */
  ref: string;
  pageId: string;
  blockId: string;
  side: TextSide;
  base: string[];
  proposed: string[];
  reason?: string;
  /** The proposing client, from the session's clientInfo. */
  source?: string;
  /** The MCP session that proposed it, which is the one told when it is decided. */
  session: string;
  status: EditStatus;
}

interface EditsFile {
  version: 1;
  edits: readonly ProposedEdit[];
}

function isLines(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((l) => typeof l === "string");
}

function isEdit(value: unknown): value is ProposedEdit {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.ref === "string" &&
    typeof e.pageId === "string" &&
    typeof e.blockId === "string" &&
    (e.side === "source" || e.side === "translation") &&
    isLines(e.base) &&
    isLines(e.proposed) &&
    typeof e.session === "string" &&
    (e.status === "pending" || e.status === "accepted" || e.status === "rejected")
  );
}

/** TODO: experimental — an unreadable file is dropped rather than reported. */
export function parseEdits(raw: string | null): ProposedEdit[] {
  if (raw === null) return [];
  try {
    const file = JSON.parse(raw) as Partial<EditsFile>;
    return Array.isArray(file.edits) ? file.edits.filter(isEdit) : [];
  } catch {
    return [];
  }
}

export function serializeEdits(edits: readonly ProposedEdit[]): string {
  return `${JSON.stringify({ version: 1, edits } satisfies EditsFile, null, 2)}\n`;
}
