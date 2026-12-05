import type { RasterLayerEntry } from '@shared/page/types'
import { generateId } from '@shared/page/schema'
import { everyEntry } from '@shared/page/trees'
import { nextAutoName } from '@/lib/autoName'
import { clamp, screenToPagePx, smoothingQualityFor } from '@/lib/coords'
import { context2d, encodePng, huggedPatch } from '@/lib/pageComposite'
import { useEditorStore } from '@/stores/editorStore'
import { useNoticeStore } from '@/stores/noticeStore'
import { useProjectStore } from '@/stores/projectStore'

export interface ImportedImage {
  blob: Blob
  /** The file it came from, extension and all; null for one that had none, like a paste. */
  name: string | null
}

/**
 * Pictures from outside the book, each put on the open page as a raster layer
 * of its own above the cursor, shrunk to fit only when larger than the page.
 */
export function useImportImage() {
  const project = useProjectStore()
  const editor = useEditorStore()

  /**
   * One step however many come in. `at` is where each picture's middle lands,
   * in page pixels and held to the page; the middle of the view when not given.
   */
  async function importImages(images: readonly ImportedImage[], at?: { x: number; y: number }): Promise<void> {
    const page = editor.currentPageId
    if (page === null) return
    const layers: RasterLayerEntry[] = []
    for (const image of images) {
      const layer = await layerOf(page, image, layers, at)
      if (layer !== null) layers.push(layer)
    }
    editor.cmdAddRasterLayers(page, layers)
  }

  async function layerOf(
    page: string,
    image: ImportedImage,
    batch: readonly RasterLayerEntry[],
    at?: { x: number; y: number },
  ): Promise<RasterLayerEntry | null> {
    const file = project.pageById(page)
    if (!file) return null
    let bitmap: ImageBitmap
    try {
      bitmap = await createImageBitmap(image.blob)
    } catch {
      useNoticeStore().say(`讀不出這張圖片${image.name ? `：${image.name}` : ''}`)
      return null
    }

    const { width: pageW, height: pageH } = file.page
    const scale = Math.min(1, pageW / bitmap.width, pageH / bitmap.height)
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const middle = at ? { x: clamp(at.x, 0, pageW), y: clamp(at.y, 0, pageH) } : viewMiddle(pageW, pageH)
    const box = { x: Math.round(middle.x - w / 2), y: Math.round(middle.y - h / 2), w, h }

    const canvas = new OffscreenCanvas(w, h)
    const ctx = context2d(canvas)
    ctx.imageSmoothingQuality = smoothingQualityFor(scale)
    try {
      ctx.drawImage(bitmap, 0, 0, w, h)
    } finally {
      bitmap.close()
    }
    const patch = huggedPatch(canvas, ctx.getImageData(0, 0, w, h), box)
    const bytes = await encodePng(patch.canvas)

    const id = generateId()
    // Never a name a file has held before: the manifest is written after the
    // pixels it names, so a crash between the two leaves nothing dangling.
    const layerFile = `${id}.${generateId().slice(0, 8)}.png`
    await window.api.writePage(file.pageDir, { layerParts: { [layerFile]: bytes } })

    return {
      kind: 'raster',
      id,
      name: layerName(page, image.name, batch),
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      effects: [],
      file: layerFile,
      ...patch.frame,
      alphaLocked: false,
    }
  }

  function viewMiddle(pageW: number, pageH: number): { x: number; y: number } {
    const { w, h } = editor.viewContainerSize
    if (w === 0 || h === 0) return { x: pageW / 2, y: pageH / 2 }
    return screenToPagePx(w / 2, h / 2, { left: 0, top: 0 }, editor.view, { w: pageW, h: pageH })
  }

  function layerName(page: string, fileName: string | null, batch: readonly RasterLayerEntry[]): string {
    const stem = fileName?.replace(/\.[^.]*$/, '').trim()
    if (stem) return stem
    const file = project.pageById(page)
    const taken = new Set([
      ...(file ? everyEntry(file.page) : []).flatMap((e) => (e.kind === 'raster' ? [e.name] : [])),
      ...batch.map((l) => l.name),
    ])
    return nextAutoName(taken, '圖片')
  }

  return { importImages }
}
