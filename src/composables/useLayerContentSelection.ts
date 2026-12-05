import type { RasterLayerEntry } from '@shared/page/types'
import { layersDirOf } from '@shared/ssk/constants'
import { context2d } from '@/lib/pageComposite'
import { opOfModifiers } from '@/lib/selection/mask'
import type { ShapeRaster } from '@/lib/selection/raster'
import { clampToPage, isEmptyRect } from '@/lib/selection/rect'
import { useEditorStore } from '@/stores/editorStore'
import { useNoticeStore } from '@/stores/noticeStore'
import { useProjectStore } from '@/stores/projectStore'
import { useRasterStore } from '@/stores/rasterStore'
import { useSelectionStore } from '@/stores/selectionStore'

/**
 * Ctrl on a layer's thumbnail: its pixels' own transparency as the selection,
 * the modifiers combining it with what is already selected as a marquee's do.
 */
export function useLayerContentSelection() {
  const project = useProjectStore()
  const editor = useEditorStore()
  const raster = useRasterStore()
  const selection = useSelectionStore()

  async function selectContentOf(
    entry: RasterLayerEntry,
    mods: { shiftKey: boolean; altKey: boolean },
  ): Promise<void> {
    const target = editor.maskTarget
    const file = target === null ? undefined : project.pageById(target.page)
    if (target === null || !file || project.pageOfEntry(entry.id) !== target.page) return
    const coverage = await coverageOf(entry, file.pageDir, target)
    if (coverage === null) {
      useNoticeStore().say('這個圖層沒有內容可以選取')
      return
    }
    selection.applyShape(target, coverage, opOfModifiers(mods), 'select-layer-content')
  }

  /** The layer's alpha over the part of the page its frame covers, or null where it has none. */
  async function coverageOf(
    entry: RasterLayerEntry,
    pageDir: string,
    page: { w: number; h: number },
  ): Promise<ShapeRaster | null> {
    const live = raster.liveLayer(entry.id)
    const frame = live?.frame ?? entry
    const box = clampToPage(frame, page.w, page.h)
    if (isEmptyRect(box)) return null

    const canvas = new OffscreenCanvas(box.w, box.h)
    const ctx = context2d(canvas)
    if (live !== null) {
      ctx.drawImage(live.canvas, frame.x - box.x, frame.y - box.y)
    } else {
      const bytes = await window.api.readImage(layersDirOf(pageDir), entry.file)
      const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]))
      try {
        ctx.drawImage(bitmap, frame.x - box.x, frame.y - box.y, frame.w, frame.h)
      } finally {
        bitmap.close()
      }
    }

    const rgba = ctx.getImageData(0, 0, box.w, box.h).data
    const coverage = new Uint8ClampedArray(box.w * box.h)
    let any = false
    for (let i = 0; i < coverage.length; i++) {
      const a = rgba[i * 4 + 3]!
      coverage[i] = a
      if (a !== 0) any = true
    }
    return any ? { bounds: box, coverage } : null
  }

  return { selectContentOf }
}
