export const DOCK_GAP = 4
export const DIVIDER_REACH = 8
export const COLUMN_MIN = 220
export const CENTER_MIN = 200
export const TOOL_RAIL = 36
export const KEY_STEP = 4
export const KEY_JUMP = 24

const FIXED = TOOL_RAIL + 3 * DOCK_GAP
const FLOORS = CENTER_MIN + 3 * COLUMN_MIN
export const LAYOUT_MIN = FIXED + FLOORS

/** `px`, or the same share of the dock row as every other floor once the editor's least layout outgrows it. */
export function floorWidth(px: number): string {
  return `min(${px}px, calc((100cqw - ${FIXED}px) * ${px / FLOORS}))`
}

/** The least width of a center that has `columns` dock columns of its own beside it. */
export function centerMinWith(columns: number): string {
  return `calc(${columns * DOCK_GAP}px + ${floorWidth(CENTER_MIN + columns * COLUMN_MIN)})`
}
