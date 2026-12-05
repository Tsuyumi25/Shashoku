import { shallowRef } from 'vue'
import { useFillSelection } from '@/composables/useFillSelection'
import { useRasterTarget } from '@/composables/useRasterTarget'
import { pixelHexAt } from '@/lib/color'
import type { Point } from '@/lib/selection/rect'
import { balloonWhiteout, whiteoutHolds, type Whiteout } from '@/lib/selection/whiteout'
import { useEditorStore } from '@/stores/editorStore'
import { useNoticeStore } from '@/stores/noticeStore'

/**
 * Whiting out a balloon: its lettering painted over in the colour of its own
 * ground, onto the layer being worked on, by pointing at the ground.
 *
 * Read off the page's artwork as it is seen, retouching included, so a balloon
 * already half cleaned is found the same as a fresh one. What the pointer is
 * over is worked out as it moves, at most once a frame, and kept while it stays
 * inside that balloon — a press then lays down exactly what was shown.
 */
export function useWhiteout(
  /** The page's visible artwork as straight RGBA at page size, or null while it is being read. */
  artwork: () => Uint8ClampedArray | null,
) {
  const editor = useEditorStore()
  const notices = useNoticeStore()
  const { fillMask } = useFillSelection()
  const { target, refuse } = useRasterTarget()

  const preview = shallowRef<{ page: string; result: Whiteout } | null>(null)

  /**
   * The last answer stands while the pointer stays on the same colour inside
   * it: the colour pointed at is both where the flood starts and what is
   * painted, so another colour — a letter, a speck — is another question.
   */
  function find(at: Point): Whiteout | null {
    const page = editor.currentPageId
    const pixels = artwork()
    const { w, h } = editor.viewContentSize
    if (pixels === null || page === null) return null
    const shown = preview.value
    if (
      shown !== null &&
      shown.page === page &&
      whiteoutHolds(shown.result, at) &&
      pixelHexAt(pixels, w, h, at.x, at.y) === shown.result.color
    ) {
      return shown.result
    }
    return balloonWhiteout(pixels, w, h, at)
  }

  let pending: Point | null = null
  let frame: number | null = null

  /** Where the pointer is on the page, or null once it is off it. */
  function hover(at: Point | null): void {
    pending = at
    if (frame !== null) return
    frame = requestAnimationFrame(() => {
      frame = null
      const page = editor.currentPageId
      const result = pending === null || page === null ? null : find(pending)
      preview.value = result === null || page === null ? null : { page, result }
    })
  }

  async function apply(at: Point): Promise<void> {
    const page = editor.currentPageId
    if (page === null) return
    const result = find(at)
    if (result === null) {
      notices.say('這裡不是封閉、顏色一致的泡泡')
      return
    }
    const entry = target.value
    if (entry === null) {
      notices.say('選一個點陣圖層再塗白')
      return
    }
    if (refuse(page, entry)) return
    preview.value = null
    await fillMask(page, entry, result.coverage, result.bounds, result.color)
  }

  return { preview, hover, apply }
}
