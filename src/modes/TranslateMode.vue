<template>
  <div class="flex h-full min-w-0">
    <div data-dock-center class="flex flex-1 flex-col" :style="{ minWidth: floorWidth(CENTER_MIN) }">
      <section class="relative min-h-0 flex-1">
        <CanvasView />
      </section>
      <CanvasBottomBar />
    </div>

    <DockColumn id="translate.list" edge="end" :default-width="400" class="border-l border-border bg-card">
      <div class="flex h-7 shrink-0 border-b border-border select-none">
        <button
          v-for="tab in ACTION_TABS"
          :key="tab.view"
          type="button"
          class="side-tab"
          :class="actionColumn.shown.value === tab.view && 'side-tab-active'"
          @click="actionColumn.show(tab.view)"
        >
          {{ tab.title }}
        </button>
      </div>
      <div v-if="actionColumn.shown.value === 'actions'" class="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <ToolBoard />
      </div>
      <!-- Kept mounted so the picker keeps its catalogue and scroll. -->
      <div v-show="actionColumn.shown.value === 'font'" class="flex min-h-0 min-w-0 flex-1 flex-col">
        <FontPickerOverlay />
      </div>
    </DockColumn>

    <DockColumn id="translate.side" edge="end" :default-width="400" class="border-l border-border bg-card">
      <SplitterGroup
        direction="vertical"
        class="min-h-0 flex-1"
        auto-save-id="translate:right:v1"
        :storage="preferences.panelStorage"
      >
        <SplitterPanel :order="1" :default-size="45" :min-size="15" class="flex min-h-0 flex-col">
          <div class="flex h-7 shrink-0 items-center px-2 text-xs font-medium text-foreground select-none">圖層</div>

          <PageNav />

          <div
            class="flex h-7 shrink-0 items-center gap-px border-b border-border px-1 select-none"
          >
            <button
              type="button"
              class="panel-action"
              title="用前景色填充選區，寫進當前圖層（Alt+Backspace）"
              :disabled="!canFill"
              @click="onFill"
            >
              <PaintBucket :size="14" />
            </button>
            <button
              type="button"
              class="panel-action"
              title="新增圖層"
              :disabled="!editor.currentPageId"
              @click="onAddLayer"
            >
              <FilePlus :size="14" />
            </button>
            <button
              type="button"
              class="panel-action"
              title="匯入圖片成新圖層（也可以拖進畫布，或 Ctrl+V 貼上）"
              :disabled="!editor.currentPageId"
              @click="imagePicker?.click()"
            >
              <ImagePlus :size="14" />
            </button>
            <input ref="imagePicker" type="file" accept="image/*" multiple hidden @change="onPickImages" />
            <button
              type="button"
              class="panel-action"
              title="複製圖層；有選區時拷貝選區內容成新圖層（Ctrl+J）"
              :disabled="!canDuplicate && !pixels.liftsSelection.value"
              @click="onDuplicate"
            >
              <Copy :size="14" />
            </button>
            <button
              type="button"
              class="panel-action"
              title="合併圖層（Ctrl+E）。只吃點陣圖層，以及整包都是點陣的資料夾"
              :disabled="!canMerge"
              @click="onMerge"
            >
              <Combine :size="14" />
            </button>
            <button
              type="button"
              class="panel-action"
              title="新增資料夾"
              :disabled="!editor.currentPageId"
              @click="onAddFolder"
            >
              <FolderPlus :size="14" />
            </button>
            <!--
              Delete used to be the only way to take a layer away, and it now
              answers to the selection's pixels first — as it does in Photoshop,
              which has this button for the same reason. Without it, deleting a
              layer would mean deselecting first.
            -->
            <button
              type="button"
              class="panel-action ml-auto"
              title="刪除圖層（Delete，沒有選區時）"
              :disabled="editor.selectedIds.size === 0"
              @click="editor.deleteSelection()"
            >
              <Trash2 :size="14" />
            </button>
          </div>

          <LayerTree class="min-h-0 flex-1" />
        </SplitterPanel>

        <ResizeHandle />

        <SplitterPanel :order="2" :default-size="55" :min-size="20" class="flex min-h-0 flex-col">
          <TranslateSidebar />
        </SplitterPanel>
      </SplitterGroup>
    </DockColumn>
  </div>
</template>

<script setup lang="ts">
import {
  Combine,
  Copy,
  FilePlus,
  FolderPlus,
  ImagePlus,
  PaintBucket,
  Trash2,
} from '@lucide/vue'
import { useTemplateRef } from 'vue'
import { SplitterGroup, SplitterPanel } from 'reka-ui'
import DockColumn from '@/components/dock/DockColumn.vue'
import { CENTER_MIN, floorWidth } from '@/components/dock/dock'
import CanvasBottomBar from '@/components/CanvasBottomBar.vue'
import CanvasView from '@/components/CanvasView.vue'
import LayerTree from '@/components/LayerTree.vue'
import PageNav from '@/components/PageNav.vue'
import ResizeHandle from '@/components/ResizeHandle.vue'
import FontPickerOverlay from '@/components/FontPickerOverlay.vue'
import { useActionColumn, type ActionColumnView } from '@/composables/useActionColumn'
import ToolBoard from '@/modes/ToolBoard.vue'
import TranslateSidebar from '@/modes/TranslateSidebar.vue'
import { useFillSelection } from '@/composables/useFillSelection'
import { useImportImage } from '@/composables/useImportImage'
import { useMergeLayers } from '@/composables/useMergeLayers'
import { useSelectionPixels } from '@/composables/useSelectionPixels'
import { useEditorStore } from '@/stores/editorStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useProjectStore } from '@/stores/projectStore'
import type { GroupLayerEntry, RasterLayerEntry } from '@shared/page/types'
import { generateId } from '@shared/page/schema'
import { everyEntry } from '@shared/page/trees'
import { nextAutoName } from '@/lib/autoName'

const ACTION_TABS: { view: ActionColumnView; title: string }[] = [
  { view: 'actions', title: '動作' },
  { view: 'font', title: '字型' },
]

const project = useProjectStore()
const editor = useEditorStore()
const preferences = usePreferencesStore()
const actionColumn = useActionColumn()
const { canFill, fillSelection } = useFillSelection()
const { canMerge, canDuplicate, mergeBySelection, duplicateLayer } = useMergeLayers()
const pixels = useSelectionPixels()
const { importImages } = useImportImage()
const imagePicker = useTemplateRef('imagePicker')

function onPickImages(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  // Cleared so picking the same file again still reports a change.
  input.value = ''
  void importImages(files.map((f) => ({ blob: f, name: f.name }))).catch((err: unknown) =>
    console.error('image import failed', err),
  )
}

function onFill() {
  void fillSelection().catch((err: unknown) => console.error('fill failed', err))
}

function onMerge() {
  void mergeBySelection().catch((err: unknown) => console.error('merge failed', err))
}

// The same fork the key takes, so the button and Ctrl+J cannot come to mean
// two different things.
function onDuplicate() {
  const copy = pixels.liftsSelection.value ? pixels.liftSelection() : duplicateLayer({})
  void copy.catch((err: unknown) => console.error('duplicate failed', err))
}

/** The names already spoken for on the open page, among one kind of entry. */
function takenNames(kind: 'group' | 'raster'): Set<string> {
  const page = editor.currentPageId
    ? project.pageById(editor.currentPageId)?.page
    : undefined
  return new Set(
    (page ? everyEntry(page) : [])
      .filter((e) => e.kind === kind)
      .map((e) => (e as GroupLayerEntry | RasterLayerEntry).name),
  )
}

function onAddFolder() {
  if (!editor.currentPageId) return
  editor.cmdAddFolder(editor.currentPageId, nextAutoName(takenNames('group'), '資料夾'))
}

/** A blank layer. It has no frame and no file behind it yet; the first write places both. */
function onAddLayer() {
  const page = editor.currentPageId
  if (!page) return
  const file = project.pageById(page)
  if (!file) return

  const id = generateId()
  const layer: RasterLayerEntry = {
    kind: 'raster',
    id,
    name: nextAutoName(takenNames('raster'), '圖層'),
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    effects: [],
    file: `${id}.png`,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    alphaLocked: false,
  }

  editor.cmdAddRasterLayers(page, [layer])
}

</script>

<style scoped>
.panel-action {
  display: flex;
  height: 1.25rem;
  width: 1.25rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 0.25rem;
  color: var(--muted-foreground);
}
.panel-action:hover:not(:disabled) {
  background: var(--secondary);
  color: var(--foreground);
}
.panel-action:disabled {
  opacity: 0.4;
}
</style>
