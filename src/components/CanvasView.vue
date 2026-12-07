<template>
  <div
    ref="containerRef"
    data-region="canvas"
    class="relative h-full min-h-0 w-full touch-none overflow-hidden bg-muted select-none"
    :class="[canvasCursor, guideCursor]"
    @wheel.prevent="onWheel"
    @pointerdown="onPointerDown"
    @pointerdown.capture="onPressCapture"
    @pointermove.capture="onHoverCapture"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @lostpointercapture="onLostPointerCapture"
    @pointerleave="onPointerLeave"
    @dblclick="selectionTool.onDoubleClick()"
    @dragover="onImageDragOver"
    @drop="onImageDrop"
    @contextmenu.prevent
  >
    <template v-if="currentFile && pageReady">
      <!--
        Gone while the page is in pieces: it is one rectangle the size of the
        whole page, and left standing it would fill the gaps between the pieces
        with checker — saying there is page there when there is none.
      -->
      <div v-if="!exploded" :style="stageStyle">
        <div class="page-checker" :style="checkerStyle" />
      </div>

      <!--
        Outside the transformed stage on purpose: these carry their own pixels
        and place themselves in screen coordinates. The layer itself is
        transparent to the pointer so a drag on bare page still reaches the
        canvas gestures, and the frames go over everything drawn because they
        are what the pointer is meant to find.
      -->
      <div
        v-if="pageReady && currentFile"
        class="pointer-events-none absolute inset-0"
      >
        <PageStack
          :nodes="shownStack"
          :bitmaps="layerBitmaps"
          :container="editor.viewContainerSize"
          :view="view"
          :page="pageSize"
          :held="heldLayers"
          :joined="joined"
        />
        <!--
          "看原圖" lays the base artwork over the page rather than swapping the
          stack out: the page underneath never changes, so coming back has
          nothing to decode or redraw. Mounted only while asked for, or every
          pan would draw the base map a second time to a hidden canvas.
        -->
        <PageStack
          v-if="editor.showingOriginal"
          :nodes="shownOriginal"
          :bitmaps="layerBitmaps"
          :container="editor.viewContainerSize"
          :view="view"
          :page="pageSize"
          :held="heldLayers"
          :joined="joined"
        />
      </div>

      <!--
        Its own canvas rather than a mark on the ones the layers are drawn into:
        the ants crawl on their own clock, and the page has no reason to be
        redrawn for them.

        After the layers and never before them. Nothing on this canvas sets a
        z-index, so what is written later is painted later — and an overlay
        written above the page is an overlay drawn under the base map, which
        covers every page edge to edge. The ants would simply never be seen.
      -->
      <canvas
        ref="overlayCanvasRef"
        class="pointer-events-none absolute inset-0 h-full w-full"
      />

      <!--
        What a click of the whiteout tool would lay down where the pointer
        rests: the balloon's inside in its own ground colour, tinted so the
        reach can be seen. Gone when the page is in pieces, whose places this
        single box could not follow.
      -->
      <div v-if="whiteoutBox && !exploded" :style="stageStyle">
        <canvas ref="whiteoutCanvasRef" class="absolute" :style="whiteoutBox" />
      </div>

      <!--
        ⭐ Everything that follows the document, under one transform.

        Each of these used to multiply its own page coordinates by the view,
        build a style string and have the framework write it — so one turn of
        the wheel was that work done again for every element on screen. They are
        written in page pixels now and the stage carries the view once. It is
        also the more honest sentence: "these follow the document" is what the
        transform says, rather than every element saying it separately and
        everyone hoping they agree.
      -->
      <!--
        Faded out rather than taken down while an object is dragged: a frame
        under the hand holds the pointer, and only the artwork, the cursor and
        the guides are left to judge the placing by.
      -->
      <div :style="stageStyle" :class="bareMove && 'opacity-0'">
        <!--
          Where the reading being pointed at in the list was read. Nothing here
          is an object — it is a mark that lasts as long as the pointer rests.
        -->
        <OcrOverlay v-if="ocrPointedBox" :pointed-box="ocrPointedBox" />

        <!--
          What Ctrl+E would do, while Ctrl is held: the sentence everything goes
          into, framed, and a line from each block on this side that would move
          into it. Nothing here takes the pointer or survives letting go.
        -->
        <svg
          v-if="foretold"
          class="pointer-events-none absolute left-0 top-0 overflow-visible"
          width="1"
          height="1"
        >
          <rect
            v-if="foretold.frame"
            :x="foretold.frame.x"
            :y="foretold.frame.y"
            :width="foretold.frame.w"
            :height="foretold.frame.h"
            rx="6"
            class="foretell-frame"
          />
          <line
            v-for="(l, i) in foretold.lines"
            :key="i"
            :x1="l.x1"
            :y1="l.y1"
            :x2="l.x2"
            :y2="l.y2"
            class="foretell-line"
          />
        </svg>

        <!--
          The boxes of whichever routes are switched on. Under the pointed mark
          above so that the one being pointed at still reads as the one.
        -->
        <OcrBoxes v-if="ocrBoxes.length" :boxes="ocrBoxes" />

        <!--
          The lines, under the frames rather than over them: a frame is what says
          an object is there, and a line drawn across one would be covering the
          thing it points at. It takes no pointer of its own — which line a click
          landed on is worked out from the page point, the same way the objects
          are.
        -->
        <svg
          v-if="pageReady && connecting"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          :style="{ '--line': `${lineWidth}px` }"
        >
          <g class="reading-line reading-joint">
            <path v-for="joint in joints" :key="joint.key" :d="joint.d" />
          </g>
          <g v-for="line in drawnLines" :key="line.key" class="reading-line" :class="line.chosen && 'reading-line-chosen'">
            <path :d="line.d" :style="{ stroke: line.color }" />
            <path :d="line.head" :style="{ stroke: line.color }" />
          </g>
          <g
            v-if="previewLine"
            class="reading-line"
            :class="previewLine.refused ? 'reading-line-refused' : 'reading-line-preview'"
          >
            <path :d="previewLine.d" />
            <path v-if="!previewLine.refused" :d="previewLine.head" />
          </g>
        </svg>

        <!--
          Its own stacking context, so the frame raised above its neighbours is
          raised among the frames only and stays under the cards drawn after.
        -->
        <div v-if="pageReady" class="pointer-events-none absolute inset-0 isolate">
          <!--
            The move tool alone, which is already the only one that can pick a
            raster layer. A rectangle drawn around what cannot be grabbed says
            nothing, and under a brush it says it right where the work is — the
            layer being painted is the whole page often enough that its frame
            lands across everything being drawn.
          -->
          <template v-if="framesShow">
            <RasterFrame
              v-for="layer in rasterFrames"
              :key="layer.id"
              :frame="frameOf(layer)"
              :copies="copiesOf(layer.id)"
              :view="view"
              :selected="layer.id === editor.cursorId && !inGroup(layer.id)"
              :in-selection="editor.isSelected(layer.id) && !inGroup(layer.id)"
              :pointed="layer.id === pointedLayerId"
              :pointer="framesTakePointer ? 'handles' : 'none'"
              :place="placement.placementOf(layer.id)"
              @select="onSelectObject(layer.id, $event)"
              @scale="(ratio, pin, turn) => placement.scaleTo(layer.id, { x: ratio, y: ratio }, pin, turn)"
              @scale-axes="(ratio, pin, turn) => placement.scaleTo(layer.id, ratio, pin, turn)"
              @rotate="(radians, pivot) => placement.rotateTo(layer.id, radians, pivot)"
              @commit="onLayerCommit(layer)"
            />
          </template>
          <LabelBox
            v-for="object in objects"
            :key="object.id"
            :data-object-id="object.id"
            :pointer="framesTakePointer ? 'box' : 'none'"
            :framed="connecting"
            :handles="!connecting && groupFrame === null"
            :code="object.code"
            :text-style="object.style"
            :effects="object.effects"
            :x="object.x"
            :y="object.y"
            :rotation="object.rotation"
            :flip="object.flip"
            :accent="object.accent"
            :member="object.member"
            :tags="object.tags"
            :tags-shown="editor.tagsShown"
            :stamped="stamped.has(object.id)"
            :natural="editor.viewContentSize"
            :copies="copiesOf(object.id)"
            :view="view"
            :selected="object.id === editor.cursorId && !inGroup(object.id)"
            :in-selection="editor.isSelected(object.id) && !inGroup(object.id)"
            :held="editor.isSelected(object.id)"
            :locked="object.locked"
            :editing="object.id === textEditingId"
            :selection="object.id === textEditingId ? markup.plainRange.value : null"
            :caret-key="object.id === textEditingId ? caretKey : 0"
            @edit-at="beginCanvasTextEdit(object.id, $event)"
            @select-text="(anchor, focus) => markup.selectPlain(anchor, focus)"
            @cut="cutEditedText(object.id)"
            @wrap="markup.apply({ kind: 'wrap', attrs: $event })"
            @step="(field, dir) => markup.apply({ kind: 'step', field, dir })"
            @clear="markup.apply({ kind: 'clear' })"
            @pointerenter="pointedObjectId = object.id"
            @pointerleave="pointedObjectId = null"
            @select="onSelectObject(object.id, $event)"
            @move="(from, to) => moveLabelTo(object.id, from, to)"
            @move-end="(from, to) => commitLabelMove(object.id, from, to)"
            @scale-start="beginLabelScale(object.id)"
            @scale="(fontSizePx, at, flip) => scaleLabelTo(object.id, { fontSizePx }, at, flip)"
            @scale-axes="
              (scaleXPercent, scaleYPercent, at, flip) =>
                scaleLabelTo(object.id, { scaleXPercent, scaleYPercent }, at, flip)
            "
            @scale-end="commitLabelScale(object.id)"
            @rotate="(radians, at) => rotateLabelTo(object.id, radians, at)"
            @rotate-end="(from, to) => commitLabelRotate(object.id, from, to)"
          />
          <!--
            Several objects selected stand in one box, the way Photoshop draws
            one round several layers: its handles scale and turn the set, and a
            drag on any member moves it. Drawn last so its handles answer before
            any member's frame.
          -->
          <ObjectFrame
            v-if="groupFrame"
            :box="groupFrame"
            :copies="groupCopies"
            :view="view"
            :rotation="groupTurn"
            selected
            in-selection
            :locked="false"
            handles
            per-axis
            standing
            :pointer="framesTakePointer ? 'handles' : 'none'"
            @scale-start="beginGroup"
            @scale="scaleGroupTo"
            @scale-axes="scaleGroupAxesTo"
            @scale-end="finishGroup"
            @rotate-start="beginGroup"
            @rotate="rotateGroupTo"
            @rotate-end="finishGroup"
          />
        </div>

        <!--
          The readings still on offer, standing on the artwork. Only while the
          source is the side being worked on: they are evidence about what the
          artwork says, and there is nothing to judge from them once the work
          has moved on to what it should say instead.
        -->
        <SourceCards v-if="pageReady && editor.textSide === 'source'" />

        <!--
          The translations' own lists, off the document rather than on it: what
          a candidate is judged against is the source and the other candidates,
          none of which is anywhere on the artwork. Only while the translation
          is the side being worked on — under the source tool there is nothing
          here to choose between yet.
        -->
        <TranslationCards
          v-if="pageReady && editor.textSide === 'translation'"
          :linked="linkedObjectId"
        />

        <ThreadPins v-if="pageReady && threads.audit" />

        <!--
          A rectangle drawn on the page, so it stands on the stage with the rest
          — only its border is held to screen pixels, being a mark on the
          interface rather than something the page holds.
        -->
        <div
          v-if="objectMarquee"
          class="pointer-events-none absolute border-solid border-primary bg-primary/10"
          :style="objectMarqueeStyle"
        />
      </div>

      <!--
        The reading boxes a snapping drag comes near or holds to, with their
        middles drawn: outside the stage above so they stay while everything else
        on the stage fades for the drag, and shown whether the boxes are switched
        on or not, being what the drag can take hold of.
      -->
      <div v-if="shownReadingBoxes.length" :style="stageStyle" class="pointer-events-none">
        <OcrBoxes :boxes="shownReadingBoxes" middles />
      </div>

      <!--
        The brush, drawn in screen coordinates over everything else. Rotating
        the view cannot skew it, because a circle at the pointer has no
        orientation to lose.
      -->
      <div
        v-if="showBrushRing"
        class="brush-ring pointer-events-none absolute rounded-full"
        :style="brushRingStyle"
      />
      <template v-if="hudGesture && hudBrush">
        <div
          class="brush-ring pointer-events-none absolute rounded-full"
          :style="hudRingStyle"
        />
        <div
          class="pointer-events-none absolute rounded border border-border bg-card px-2 py-1 text-xs whitespace-nowrap"
          :style="hudLabelStyle"
        >
          直徑 {{ hudBrush.size }}px · 硬度 {{ Math.round(hudBrush.hardness * 100) }}% ·
          不透明度 {{ Math.round(hudBrush.opacity * 100) }}%
        </div>
      </template>

      <CanvasRulers ref="rulersRef" :pointer="cursorPos" :snap-lines="guideTargets" :held="snapShown" />
    </template>

    <div v-else class="flex h-full items-center justify-center select-none">
      <span v-if="currentFile" class="text-xs text-muted-foreground">
        {{ currentFile.badge === 'missing' ? `頁面資料夾不存在：${currentFile.pageId}` : '頁面資料損毀' }}
      </span>
      <span v-else class="text-sm text-muted-foreground">開啟一個資料夾開始工作</span>
    </div>

    <!--
      ⚠️ Outside the stage for the same reason the menu is: it is placed in the
      window's own coordinates, and a transformed ancestor would resolve
      `position: fixed` against the page instead.

      The canvas's own box. It holds the words the engine is setting — no tags
      — so typing here reads as typing on the page, and the markup it belongs
      to is carried by the code underneath. Sized down to a sliver on the
      insertion point, which is where the IME has to open its candidates; what
      the reader sees is the engine's drawing, not this.
    -->
    <textarea
      v-if="textEditingId !== null"
      :ref="(el) => plainEditSurface.register(el as HTMLTextAreaElement | null)"
      class="canvas-input"
      spellcheck="false"
      :style="plainInputStyle"
      :value="markup.plain.value ?? ''"
      @input="markup.writePlain(($event.target as HTMLTextAreaElement).value)"
      @keydown="onCanvasInputKey"
      @blur="onCanvasInputBlur"
    />

    <!--
      Outside the page's branch: a refusal is worth saying whether or not there
      is a page ready to draw, and last in the box so nothing drawn covers it.
    -->
    <CanvasMenu
      :at="objectMenu.openOn.value?.at ?? null"
      :items="objectMenu.items.value"
      @pick="objectMenu.pick"
      @close="objectMenu.close"
    />
    <CanvasTagPicker :at="objectMenu.tagPickerAt.value" @close="objectMenu.tagPickerAt.value = null" />

    <Notice />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import type { FacePage } from '@shared/page/units'
import { useDevicePixelRatio, useEventListener, useResizeObserver } from '@vueuse/core'
import Notice from '@/components/Notice.vue'
import CanvasMenu from '@/components/CanvasMenu.vue'
import CanvasRulers from '@/components/CanvasRulers.vue'
import CanvasTagPicker from '@/components/CanvasTagPicker.vue'
import { inkOfLabel } from '@/lib/alignToSelection'
import { linesOfBox, linesOfGuides, smartSegments, snapBox, SNAP_PX, type Segment } from '@/lib/rulers'
import { useActionColumn } from '@/composables/useActionColumn'
import { useMergeLayers } from '@/composables/useMergeLayers'
import { useObjectMenu } from '@/composables/useObjectMenu'
import LabelBox from '@/components/LabelBox.vue'
import OcrBoxes from '@/components/OcrBoxes.vue'
import OcrOverlay from '@/components/OcrOverlay.vue'
import PageStack from '@/components/PageStack.vue'
import RasterFrame from '@/components/RasterFrame.vue'
import ObjectFrame from '@/components/ObjectFrame.vue'
import { useGroupTransform } from '@/composables/useGroupTransform'
import SourceCards from '@/components/SourceCards.vue'
import TranslationCards from '@/components/TranslationCards.vue'
import ThreadPins from '@/components/ThreadPins.vue'
import { useThreadStore } from '@/stores/threadStore'
import { useBrushHud } from '@/composables/useBrushHud'
import { useCanvasTextEdit } from '@/composables/useCanvasTextEdit'
import { useMarkupSession } from '@/composables/useMarkupSession'
import { spanOf } from '@/lib/textSelection'
import { plainEditSurface } from '@/composables/useTextEditSurface'
import { useCutText } from '@/composables/useCutText'
import { provideViewportOrigin, stageStyleFor } from '@/composables/useCanvasStage'
import { previewedStyle } from '@/composables/useFontPicker'
import { useCanvasLabel } from '@/composables/useCanvasLabel'
import { joinedBelow } from '@shared/effects/stroke'
import type { RasterLayerEntry, TextLayerEntry } from '@shared/page/types'
import type { TextStyle } from '@shared/text-style/types'
import {
  originalStack,
  pageStack,
  stackedRasterNodes,
  stackedTextNodes,
  withoutText,
} from '@shared/page/stack'
import { isLocked } from '@shared/page/tree'
import { faceTree, treeOf } from '@shared/page/trees'
import type { ReadingEdge } from '@shared/page/readingGraph'
import { blocksOf, blocksOnSide, facePage, placeOfBlock, shownCodeOf, tagsOfBlock } from '@shared/page/units'
import { layersDirOf } from '@shared/ssk/constants'
import { useLayerAlpha } from '@/composables/useLayerAlpha'
import { useLayerBitmaps } from '@/composables/useLayerBitmaps'
import { useLayerBrush } from '@/composables/useLayerBrush'
import { useWhiteout } from '@/composables/useWhiteout'
import { useRemoveStrokes } from '@/composables/useRemoveStrokes'
import { useLayerPlacement } from '@/composables/useLayerPlacement'
import { useImportImage } from '@/composables/useImportImage'
import { useSelectionOverlay } from '@/composables/useSelectionOverlay'
import { useRasterTarget } from '@/composables/useRasterTarget'
import { useSelectionTool } from '@/composables/useSelectionTool'
import { ownsKeyboard } from '@/lib/typingSurface'
import {
  clamp,
  contentToScreenPx,
  screenToContentPx,
  screenToPagePx,
  travelSinceGrab,
  type Anchor,
  type Displacement,
} from '@/lib/coords'
import { drawnLabel } from '@/lib/labelRaster'
import { SOURCE_COLOR, sourceLook } from '@/lib/sourceLook'
import { framedLayers, layerAt } from '@/lib/layerHit'
import { placementTurn } from '@/lib/layerTransform'
import { flipOf, type Flip } from '@/lib/flip'
import { artworkSignature, compositeArtwork, compositeLayerAlone } from '@/lib/pageComposite'
import {
  chainsOf,
  distanceToRoute,
  launchedRoute,
  nearestAnchor,
  routeBetween,
  type FrameBox,
  type LineRoute,
} from '@/lib/readingLine'
import { marqueeRect } from '@/lib/selection/marquee'
import { obbHoldsPoint, obbIntersectsRect, obbsIntersect, type Obb } from '@/lib/selection/obb'
import { stampedBlocks } from '@/lib/tagStamps'
import { provideObjectAt } from '@/lib/canvasHit'
import { loadFontCatalog } from '@/lib/fontCatalog'
import {
  beginRotationDirection,
  resetRotationDirection,
  trackRotationDirection,
} from '@/lib/rotateDirection'
import { primaryTag, tagColor, tagsInRegistryOrder } from '@shared/tags/set'
import {
  isSelectionTool,
  maskBrushModeOf,
  useEditorStore,
  type ScaledLabel,
  type TurnedLabel,
} from '@/stores/editorStore'
import { useConnectStore } from '@/stores/connectStore'
import { useOcrStore } from '@/stores/ocrStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useProjectStore } from '@/stores/projectStore'
import { useRasterStore } from '@/stores/rasterStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { useUiStore } from '@/stores/uiStore'
import { useExplodeStore, WHOLE_PAGE } from '@/stores/explodeStore'
import type { FrameCopy } from '@/lib/explode/frames'
import type { Rect } from '@/lib/explode/partition'

const project = useProjectStore()
const editor = useEditorStore()
const threads = useThreadStore()
const selection = useSelectionStore()
const connect = useConnectStore()
const ocr = useOcrStore()
const ui = useUiStore()
const raster = useRasterStore()
const preferences = usePreferencesStore()
const explode = useExplodeStore()

const view = editor.view

const currentFile = computed(() =>
  editor.currentPageId ? (project.pageById(editor.currentPageId) ?? null) : null,
)

/**
 * What this page draws and in what order — the same answer the export reads,
 * less the text while the view is set to leave it out.
 */
/** The tree being worked in: the page's own on the source side, the face's on the translation side. */
const tree = computed(() =>
  currentFile.value ? treeOf(currentFile.value.page, editor.textSide, project.activeFace) : [],
)

const stack = computed(() => {
  if (!currentFile.value) return []
  const nodes = pageStack(tree.value, editor.textSide, project.activeFace)
  return editor.textsHidden ? withoutText(nodes) : nodes
})

const originalNodes = computed(() => (currentFile.value ? originalStack(currentFile.value.page.pageTree) : []))

/**
 * Every layer the page draws, decoded once and kept until the page turns.
 *
 * Above the stack rather than inside it: the elements the stack is cut into
 * come and go with a gesture, and pixels that came and went with them would be
 * read back from disk each time. The base artwork is asked for too, since a
 * hidden one is not in the stack and "看原圖" still has to draw it.
 */
const layerBitmaps = useLayerBitmaps(
  () => (currentFile.value ? layersDirOf(currentFile.value.pageDir) : null),
  () => [
    ...new Set(
      [...stackedRasterNodes(stack.value), ...stackedRasterNodes(originalNodes.value)]
        .filter((node) => node.entry.w > 0 && node.entry.h > 0)
        .map((node) => node.entry.file),
    ),
  ],
)

/** One object per size rather than per render, so a folder's picture is not rebuilt on every pan. */
const pageSize = computed(() => ({
  w: currentFile.value?.page.width ?? 0,
  h: currentFile.value?.page.height ?? 0,
}))

const placement = useLayerPlacement(layerBitmaps)

/**
 * What the page draws: the stack of the page whose layers are decoded. Across a
 * page turn that is still the old page until the new one's pixels are all in,
 * and then text, base map and patches change over together.
 */
const shownStack = shallowRef(stack.value)
const shownOriginal = shallowRef(originalNodes.value)
watch(
  [stack, originalNodes, layerBitmaps.heldDir],
  () => {
    const dir = currentFile.value ? layersDirOf(currentFile.value.pageDir) : null
    if (layerBitmaps.heldDir.value !== dir) return
    shownStack.value = stack.value
    shownOriginal.value = originalNodes.value
  },
  { immediate: true },
)

const canvasLabels = useCanvasLabel()
const joined = computed(() =>
  joinedBelow(
    stackedTextNodes(shownStack.value).map((node) => node.entry),
    canvasLabels.effectsOf,
  ),
)

/**
 * Every region the last trip read, drawn once.
 *
 * Once, because four readers now share one set of regions: four readings of a
 * balloon carry the same box, and drawing it four times is the same rectangle
 * four deep rather than four measurements.
 */
const ocrBoxes = computed(() => {
  const pageId = editor.currentPageId
  if (!pageId || !ocr.boxesShown) return []
  const seen = new Set<string>()
  return project
    .readingsOfPage(pageId)
    .filter((c) => {
      const at = `${c.x},${c.y},${c.w},${c.h}`
      if (seen.has(at)) return false
      seen.add(at)
      return true
    })
    .map((c) => {
      // A box never straddles a boundary, so its own middle names its piece.
      const offset = explode.offsetOf(explode.regionAtPage({ x: c.x + c.w / 2, y: c.y + c.h / 2 }))
      return { hash: c.hash, x: c.x + offset.x, y: c.y + offset.y, w: c.w, h: c.h }
    })
})

const ocrPointedBox = computed(() => {
  const hash = ocr.pointedAt
  if (!hash || hash === 'own' || !editor.currentPageId) return null
  const found = project
    .readingsOfPage(editor.currentPageId)
    .find((c) => c.hash === hash)
  if (!found) return null
  const offset = explode.offsetOf(
    explode.regionAtPage({ x: found.x + found.w / 2, y: found.y + found.h / 2 }),
  )
  return { x: found.x + offset.x, y: found.y + offset.y, width: found.w, height: found.h }
})

/**
 * Every label's frame, empty ones included: an object with no text still has a
 * frame, and the frame is what makes it findable.
 *
 * One flat layer over everything drawn, because a frame is a hit target rather
 * than part of the picture — a text object dimmed by the folder it sits in is
 * still grabbed the ordinary way. The number on each comes from the reading
 * order, while the frames themselves are listed in stacking order.
 *
 * Resolved here rather than in the template so that panning, which re-renders
 * this component on every frame, does not hand each label a new style object
 * and make it look like the text changed.
 */
const objects = computed(() => {
  const file = currentFile.value
  if (!file) return []
  // Under the connecting tool the hidden ones are here too. Compositing skips
  // what is switched off, but the reading order is this chapter's script and a
  // line of dialogue turned off for a moment has not left the script — the
  // label list has always read the page this way. Without them a line into a
  // hidden object would have nowhere to land and would go undrawn, which is the
  // one thing this tool must not do.
  const entries = connecting.value
    ? blocksOnSide(tree.value, editor.textSide, project.activeFace)
    : stackedTextNodes(stack.value).map((node) => node.entry)
  // Every source drawn the same way, over a halo — a reference treatment for
  // reading them against un-lettered artwork, and the canvas's alone.
  const reference = editor.textSide === 'source'
  const view = facePage(file.page, project.activeFace)
  return entries.map((label) => {
    const body = label.body
    const tags = tagsOfBlock(view, label.id)
    const look = reference
      ? sourceLook(previewedStyle(body.style, editor.isReached(label.id)))
      : { style: previewedStyle(body.style, editor.isReached(label.id)), effects: label.effects }
    return {
    id: label.id,
    locked: isLocked(tree.value, label.id),
    code: shownCodeOf(label),
    x: body.x,
    y: body.y,
    rotation: body.rotation,
    flip: flipOf(body),
    accent: accentOf(tags),
    member: isMember(view, label.id) ? memberColor.value : undefined,
    style: look.style,
    effects: look.effects,
    tags: tagsInRegistryOrder(tags, project.header.tags).map((name) => ({
      name,
      color: tagColor(name, project.header.tags),
    })),
    }
  })
})

/** The objects that wear a tag stamp while the tag view is on. See `stampedBlocks`. */
const stamped = computed<ReadonlySet<string>>(() => {
  const file = currentFile.value
  if (!editor.tagsShown || !file) return new Set()
  const frames = new Map(
    objects.value.map((o) => {
      const d = drawnLabel(o.code, o.style, o.effects, { x: o.x, y: o.y }, o.rotation, o.flip)
      return [o.id, { center: d.center, w: d.box.w, h: d.box.h, rotation: o.rotation }]
    }),
  )
  return stampedBlocks(
    facePage(file.page, project.activeFace).units.map((u) => u.members),
    frames,
  )
})

/**
 * Which object's translation list is joined to it by a line.
 *
 * ⭐ Pointing at one wins over having selected one: the selection is where the
 * work is, and the pointer is what the reader is asking about right now.
 */
const pointedObjectId = ref<string | null>(null)

const linkedObjectId = computed(() => pointedObjectId.value ?? editor.cursorId)

/**
 * The raster layers wearing a frame: every one that is drawn and can be taken
 * hold of, selected or not. Each draws its outline only while the pointer is
 * on it, so having one is what makes a layer reachable rather than what puts a
 * rectangle on the artwork.
 *
 * The same list the press is answered from, which is what makes the frame under
 * the pointer and the layer a press takes the same layer by construction rather
 * than by two rules kept in step.
 */
/** Where a layer's pixels are, decided in one place for everything that draws or points at one. */
const frameOf = raster.frameOf

const rasterFrames = computed(() => {
  const file = currentFile.value
  if (!file) return []
  return framedLayers(stack.value, (id) => isLocked(tree.value, id), frameOf)
})

/**
 * Which layers the stack keeps on canvases of their own, and where a gesture
 * has taken each.
 *
 * The layers actually being handled, so selecting one costs the page nothing:
 * the cut is what a gesture needs, and a page cut on selection is a page re-cut
 * every time the cursor moves down the tree.
 */
const heldLayers = computed(() => placement.held.value)

/**
 * The pixels of every layer a press could reach, kept ready.
 *
 * Only the framed ones, which is what keeps a locked full-page base map — the
 * one layer that would cost real memory — from ever being read back.
 */
const layerAlpha = useLayerAlpha(
  () => (currentFile.value ? layersDirOf(currentFile.value.pageDir) : null),
  () => rasterFrames.value,
  (entry) => {
    const live = raster.liveLayer(entry.id)
    // Keyed on what has been written rather than on what has been drawn. A
    // preview puts the same pixels on the same canvas, so a plane read before
    // one is as true as a plane read after — and building a plane reads a whole
    // canvas back, which at one per pointer event is most of a stroke's cost.
    return live === null
      ? null
      : { canvas: live.canvas, frame: live.frame, key: `${entry.id}@${raster.writesTo(entry.id)}` }
  },
  frameOf,
)

/**
 * Which layer is under a page point, decided by the pixels rather than by whose
 * rectangle is on top — the frames are drawn over the page but take no pointer,
 * so this is what answers instead.
 */
function layerHitAt(p: Anchor): string | null {
  const file = currentFile.value
  if (!file) return null
  return layerAt(stack.value, p, (id) => isLocked(tree.value, id), layerAlpha.alphaAt, frameOf)
}

/** Which layer the pointer is on, so its frame can say so before the press. */
const pointedLayerId = ref<string | null>(null)

function onLayerCommit(entry: RasterLayerEntry) {
  const landed = placement.commit(entry).catch((err: unknown) => console.error('place layer failed', err))
  altRun?.waits.push(landed)
}

// The picker enumerates on its first opening, which is too late for text that
// is on screen before anyone asks to change a font.
onMounted(() => {
  loadFontCatalog(preferences.prefs.fontFolders).catch((err: unknown) => {
    console.error('font enumeration failed', err)
  })
})

/**
 * A drag writes straight through so the page keeps up with the pointer, and
 * only the release enters the undo stack — otherwise one drag would leave a
 * frame's worth of entries to undo one at a time.
 */
function moveLabelTo(labelId: string, from: Anchor, to: Anchor) {
  if (!editor.currentPageId || editor.isLayerLocked(labelId)) return
  const landed = onSnaps(labelId, landedAnchor(from, to))
  if (groupIds.value.includes(labelId)) {
    moveGroupWith(labelId, landed)
    return
  }
  project.moveLabel(editor.currentPageId, labelId, landed.x, landed.y)
}

function commitLabelMove(labelId: string, from: Anchor, to: Anchor) {
  if (!editor.currentPageId) return
  if (groupIds.value.includes(labelId)) {
    endSnaps()
    finishGroup()
    return
  }
  const landed = onSnaps(labelId, landedAnchor(from, to))
  endSnaps()
  editor.cmdMoveLabel(editor.currentPageId, labelId, from, landed)
}

/**
 * Where everything a drag carries stands now, as one box around its ink: text
 * as the canvas draws it — so a turned object is its upright bounding box — and
 * a raster layer by its frame, carried by the move it is being held at.
 */
function inkBoxOf(ids: readonly string[]): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const id of ids) {
    const entry = project.entryById(id)
    let box: { x: number; y: number; w: number; h: number } | null = null
    if (entry?.kind === 'text') box = inkOfLabel(canvasLabels.labelOf(entry))
    else if (entry?.kind === 'raster') {
      const frame = raster.frameOf(entry)
      const held = placement.placementOf(id)
      box = { x: frame.x + held.dx, y: frame.y + held.dy, w: frame.w, h: frame.h }
    }
    if (!box) continue
    x0 = Math.min(x0, box.x)
    y0 = Math.min(y0, box.y)
    x1 = Math.max(x1, box.x + box.w)
    y1 = Math.max(y1, box.y + box.h)
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * The other text objects' ink a drag can take hold of — every drawn text not
 * being carried — read once when the drag starts, since nothing but the
 * carried objects moves while it lasts.
 */
let dragBoxes: { carried: string; boxes: { x: number; y: number; w: number; h: number }[] } | null = null

function otherInkFor(ids: readonly string[]) {
  const carried = ids.join('\n')
  if (dragBoxes?.carried === carried) return dragBoxes.boxes
  const skip = new Set(ids)
  const boxes = stackedTextNodes(stack.value).flatMap((node) => {
    if (skip.has(node.entry.id)) return []
    const ink = inkOfLabel(canvasLabels.labelOf(node.entry))
    return ink ? [ink] : []
  })
  dragBoxes = { carried, boxes }
  return boxes
}

/**
 * Whether the button is down on an object's body — from the press, as
 * Photoshop takes its frame away, rather than once the drag gets going, by
 * which time the frame has already been in the way.
 */
const holding = ref(false)

/** Everything drawn over the artwork goes while an object is dragged, unless the setting keeps it. */
const bareMove = computed(() => (holding.value || layerDrag.value !== null) && !preferences.prefs.framesWhileMoving)

/** The smart guides a drag shows while it holds to another object or to the page; a guide shows itself. */
const snapShown = ref<Segment[]>([])

type ReadingBox = { hash: string; x: number; y: number; w: number; h: number }

/** How near a dragged box has to come to a reading box for the box to show, in screen pixels. */
const READING_NEAR_PX = 24

/**
 * The original's reading boxes shown while a drag snaps, in page pixels: the
 * ones the dragged box comes near and the ones it holds to, whether the boxes
 * are switched on or not.
 */
const shownReadings = ref<ReadingBox[]>([])

const shownReadingBoxes = computed(() =>
  shownReadings.value.map((c) => {
    const offset = explode.offsetOf(explode.regionAtPage({ x: c.x + c.w / 2, y: c.y + c.h / 2 }))
    return { ...c, x: c.x + offset.x, y: c.y + offset.y }
  }),
)

function endSnaps() {
  dragBoxes = null
  snapShown.value = []
  shownReadings.value = []
}

/**
 * How much further a box carried by a drag has to go to sit on a guide, on
 * another text object's ink lines or on the page's edges and middle: its own
 * edges and middle onto the nearest line in reach on each axis. The original's
 * reading boxes offer their middle alone, and only to the box's middle. Ctrl
 * held turns snapping the other way for the drag — on when it is off, which is
 * how it ships, and off when it is on — and with it off the object goes
 * wherever it is put and no smart guide shows.
 */
function snapPull(box: { x: number; y: number; w: number; h: number } | null, ids: readonly string[]): { dx: number; dy: number } {
  const page = editor.currentPageId
  if (box === null || page === null || ctrlDown.value === preferences.prefs.snapping) {
    snapShown.value = []
    shownReadings.value = []
    return { dx: 0, dy: 0 }
  }
  const guides = linesOfGuides(project.guidesOf(page))
  const others = otherInkFor(ids)
  const readings = readingBoxesOf(page)
  const sheet = linesOfBox({ x: 0, y: 0, ...pageSize.value })
  const x = [...guides.x, ...sheet.x]
  const y = [...guides.y, ...sheet.y]
  for (const other of others) {
    const own = linesOfBox(other)
    x.push(...own.x)
    y.push(...own.y)
  }
  const middles = { x: readings.map((r) => r.x + r.w / 2), y: readings.map((r) => r.y + r.h / 2) }
  const pull = snapBox(box, { x, y }, SNAP_PX / view.scale, middles)
  const held = {
    x: pull.x !== null && !guides.x.includes(pull.x) ? pull.x : null,
    y: pull.y !== null && !guides.y.includes(pull.y) ? pull.y : null,
  }
  const moved = { ...box, x: box.x + pull.dx, y: box.y + pull.dy }
  snapShown.value = preferences.prefs.smartGuides ? smartSegments(moved, held, [...others, ...readings], pageSize.value) : []
  const near = readings.filter((r) => boxesNear(moved, r, READING_NEAR_PX / view.scale))
  shownReadings.value = [...near, ...readingsHeld(moved, held, readings).filter((r) => !near.includes(r))]
  return pull
}

/** The original's reading boxes on a page, in page pixels; one per box however many read it. */
function readingBoxesOf(page: string): ReadingBox[] {
  const seen = new Set<string>()
  return project.readingsOfPage(page).flatMap((c) => {
    const at = `${c.x},${c.y},${c.w},${c.h}`
    if (seen.has(at)) return []
    seen.add(at)
    return [{ hash: c.hash, x: c.x, y: c.y, w: c.w, h: c.h }]
  })
}

function boxesNear(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, reach: number): boolean {
  return a.x <= b.x + b.w + reach && b.x <= a.x + a.w + reach && a.y <= b.y + b.h + reach && b.y <= a.y + a.h + reach
}

/** On each axis that holds a reading box's middle, the nearest box with that middle to where the dragged box stands. */
function readingsHeld(moved: { x: number; y: number; w: number; h: number }, held: { x: number | null; y: number | null }, readings: readonly ReadingBox[]): ReadingBox[] {
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-6
  const middle = { x: moved.x + moved.w / 2, y: moved.y + moved.h / 2 }
  const nearest = (boxes: readonly ReadingBox[]) =>
    boxes.reduce<ReadingBox | null>((best, b) => {
      const d = Math.hypot(b.x + b.w / 2 - middle.x, b.y + b.h / 2 - middle.y)
      return best === null || d < Math.hypot(best.x + best.w / 2 - middle.x, best.y + best.h / 2 - middle.y) ? b : best
    }, null)
  const across = held.x === null ? null : nearest(readings.filter((r) => same(r.x + r.w / 2, held.x!)))
  const down = held.y === null ? null : nearest(readings.filter((r) => same(r.y + r.h / 2, held.y!)))
  return [across, down].filter((r, i, all): r is ReadingBox => r !== null && all.indexOf(r) === i)
}

/** A text object's next stand, pulled onto the guides and the other text with the rest of its set. */
function onSnaps(labelId: string, landed: Anchor): Anchor {
  const page = editor.currentPageId
  const body = page === null ? null : (project.blockById(page, labelId)?.body ?? null)
  if (!body) return landed
  const ids = groupIds.value.includes(labelId) ? groupIds.value : [labelId]
  const box = inkBoxOf(ids)
  const pull = snapPull(box && { ...box, x: box.x + landed.x - body.x, y: box.y + landed.y - body.y }, ids)
  return { x: landed.x + pull.dx, y: landed.y + pull.dy }
}

/**
 * Shift adds, as it does on any canvas. There is no Ctrl here: a page has no
 * order to reach a range over, so building one out of scattered objects is the
 * label list's job.
 */
const actionColumn = useActionColumn()
const merge = useMergeLayers()

/**
 * The right button means two things by where it lands. Over a text object it is
 * that object's menu — the things done to a translation as a whole; anywhere
 * else it opens the font tab, a way there from where the eye
 * already is.
 *
 * Raster layers are not asked: the base map covers the whole page, and taking
 * it as the object under the hand would leave no empty ground to press on.
 */
function onRightPress(e: PointerEvent) {
  const pointed = pointedObjectId.value
  if (pointed !== null) {
    objectMenu.open(pointed, { x: e.clientX, y: e.clientY })
    return
  }
  actionColumn.show('font')
}

const objectMenu = useObjectMenu()

function onSelectObject(id: string, additive: boolean) {
  // A press on a member of the set is the start of moving the set.
  if (!additive && groupIds.value.includes(id)) return
  if (additive) editor.toggleSelected(id)
  else editor.selectOnly(id)
}

function labelById(labelId: string): TextLayerEntry | undefined {
  return editor.currentPageId
    ? project.blockById(editor.currentPageId, labelId)
    : undefined
}

/**
 * Typing on the canvas: a double click opens the object, and the pointer goes
 * on working on the text from there.
 *
 * The canvas has a box of its own, holding the words rather than the code the
 * list's box holds. Both write to the one body — whichever has the keyboard is
 * the writer and the other follows — so the two are one edit rather than two
 * copies of the text.
 */
const {
  editingId: textEditingId,
  moved: caretKey,
  enterAt: enterTextEdit,
} = useCanvasTextEdit()

const markup = useMarkupSession()

function beginCanvasTextEdit(labelId: string, index: number) {
  const pageId = editor.currentPageId
  const label = labelById(labelId)
  if (pageId === null || label === undefined) return
  void enterTextEdit(pageId, label, index)
}

const { cutSelection } = useCutText()

function cutEditedText(labelId: string) {
  const pageId = editor.currentPageId
  if (pageId === null) return
  const { from, to } = spanOf(markup.plainRange.value)
  cutSelection(pageId, labelId, from, to)
}

/**
 * What it takes to put a native control on the insertion point and leave it
 * reachable by the IME.
 *
 * Turned about its own corner, because the position names where the run starts
 * rather than where the box's middle would go. Faintly opaque rather than
 * transparent: `visibility` and `opacity: 0` cost the IME its target in some
 * environments, and the box is one or two pixels of a colour nothing is drawn
 * in — invisible in practice without ever claiming to be hidden.
 */
const plainInputStyle = computed(() => {
  const box = plainEditSurface.pinnedBox.value
  if (box === null) return undefined
  return {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    transformOrigin: '0 0',
    transform: `rotate(${box.angle}rad)`,
    // The IME reads the control's direction, so a column of text gets a column
    // of a box and its candidates open along the same axis the reader is on.
    writingMode: box.vertical ? ('vertical-rl' as const) : ('horizontal-tb' as const),
  }
})

function onCanvasInputKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    editor.commitTextEdit()
    return
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    editor.editBy(e.shiftKey ? -1 : 1)
  }
}

/**
 * The keyboard leaving ends the visit — unless it only went to the other
 * notation of the same body, or to the bar standing over the selection.
 */
function onCanvasInputBlur(e: FocusEvent) {
  if (markup.keepsSession(e.relatedTarget)) return
  editor.commitTextEdit()
}

/**
 * The before is taken once at the start rather than reconstructed afterwards:
 * a drag writes every frame, so by the time it ends there is nothing left on
 * the object saying where it began.
 */
let scaledFrom: ScaledLabel | null = null

function scaledState(label: TextLayerEntry): ScaledLabel {
  const body = label.body
  return { style: { ...body.style }, x: body.x, y: body.y, flipX: body.flipX === true, flipY: body.flipY === true }
}

function beginLabelScale(labelId: string) {
  const label = labelById(labelId)
  scaledFrom = label ? scaledState(label) : null
}

/**
 * What the corner changed and the position are written together on every frame,
 * because the position is what holds the pinned corner still against the size
 * that just changed — writing one without the other would let the frame slip
 * for a frame.
 *
 * Laid over the style the drag started from rather than over the one on the
 * object, so a gesture that switches between the two readings mid-drag takes
 * back whichever of them it had been writing.
 */
function scaleLabelTo(labelId: string, patch: Partial<TextStyle>, at: Anchor, flip: Flip) {
  const label = labelById(labelId)
  if (!label || !editor.currentPageId || editor.isLayerLocked(labelId)) return
  const style = { ...(scaledFrom?.style ?? label.body.style), ...patch }
  project.setLabelStyle(editor.currentPageId, labelId, style)
  project.flipLabel(editor.currentPageId, labelId, flip)
  project.moveLabel(editor.currentPageId, labelId, at.x, at.y)
}

function commitLabelScale(labelId: string) {
  const label = labelById(labelId)
  if (!editor.currentPageId || !scaledFrom || !label) return
  editor.cmdScaleLabel(
    editor.currentPageId,
    labelId,
    scaledFrom,
    scaledState(label),
  )
  scaledFrom = null
}

/** Both together, for the same reason a corner drag writes both. */
function rotateLabelTo(labelId: string, radians: number, at: Anchor) {
  if (!editor.currentPageId || editor.isLayerLocked(labelId)) return
  project.rotateLabel(editor.currentPageId, labelId, radians)
  project.moveLabel(editor.currentPageId, labelId, at.x, at.y)
}

function commitLabelRotate(labelId: string, from: TurnedLabel, to: TurnedLabel) {
  if (!editor.currentPageId) return
  editor.cmdRotateLabel(editor.currentPageId, labelId, from, to)
}

/**
 * The sentences the selection belongs to, on either side. Selecting a block
 * selects nothing else, but the sentence it is in is what Ctrl+E works on, and
 * the selection survives Shift+S — so the other side shows which of its blocks
 * the selected one goes with, with no need to draw that side at all.
 */
const selectedUnits = computed(() => {
  const file = currentFile.value
  const out = new Set<string>()
  if (!file) return out
  const view = facePage(file.page, project.activeFace)
  for (const id of editor.selectedIds) {
    const unit = placeOfBlock(view, id)?.unit
    if (unit) out.add(unit.id)
  }
  return out
})

/** A block not selected itself, in a sentence the selection is in. */
function isMember(page: FacePage, id: string): boolean {
  if (editor.isSelected(id)) return false
  const unit = placeOfBlock(page, id)?.unit
  return unit !== undefined && selectedUnits.value.has(unit.id)
}

/** The other side's colour: the sources' blue over translations, and `primary` over sources. */
const memberColor = computed(() => (editor.textSide === 'source' ? 'var(--primary)' : SOURCE_COLOR))

/**
 * Ctrl held long enough to mean it. A chord like Ctrl+Z goes past in less, and
 * the foretelling would otherwise flash on every one of them.
 */
const FORETELL_DELAY_MS = 150
const ctrlHeld = ref(false)
let ctrlTimer: ReturnType<typeof setTimeout> | undefined
useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.key !== 'Control' || e.repeat) return
  clearTimeout(ctrlTimer)
  ctrlTimer = setTimeout(() => (ctrlHeld.value = true), FORETELL_DELAY_MS)
})
function letGoOfCtrl() {
  clearTimeout(ctrlTimer)
  ctrlHeld.value = false
}
useEventListener(window, 'keyup', (e: KeyboardEvent) => {
  if (e.key === 'Control') letGoOfCtrl()
})
useEventListener(window, 'blur', letGoOfCtrl)

const foretold = computed(() => {
  if (!ctrlHeld.value) return null
  const file = currentFile.value
  const plan = editor.linkPlan()
  if (!file || plan.kind === 'none') return null
  const shown = new Map(objects.value.map((o) => [o.id, o]))
  const centre = (id: string) => {
    const o = shown.get(id)
    if (!o) return null
    const d = drawnLabel(o.code, o.style, o.effects, { x: o.x, y: o.y }, o.rotation, o.flip)
    const offset = offsetOfObject(id)
    return { x: d.center.x + offset.x, y: d.center.y + offset.y, w: d.box.w, h: d.box.h }
  }
  const main = facePage(file.page, project.activeFace).units.find((u) => u.id === plan.main)
  const inMain = main ? main.members.map(centre).filter((c) => c !== null) : []
  const frame = inMain.length
    ? (() => {
        const x0 = Math.min(...inMain.map((c) => c.x - c.w / 2)) - 8
        const y0 = Math.min(...inMain.map((c) => c.y - c.h / 2)) - 8
        const x1 = Math.max(...inMain.map((c) => c.x + c.w / 2)) + 8
        const y1 = Math.max(...inMain.map((c) => c.y + c.h / 2)) + 8
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
      })()
    : null
  const to = frame ? { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 } : null
  const lines = to
    ? plan.moving
        .map(centre)
        .filter((c) => c !== null)
        .map((c) => ({ x1: c.x, y1: c.y, x2: to.x, y2: to.y }))
    : []
  return { frame, lines }
})

/** Whichever registered tag sits highest in the project's order colours the tag view. */
function accentOf(tags: readonly string[]): string | undefined {
  return primaryTag(tags, project.header.tags)?.color
}

const containerRef = useTemplateRef('containerRef')

/** Whether the page is being shown in pieces at all, which is what hides the whole one. */
const exploded = computed(() => explode.exploded)

/**
 * The stage's whole transform, and the one number the overlays on it need to
 * keep a mark screen-sized.
 */
const stageStyle = computed(() => stageStyleFor(view))

const { pixelRatio } = useDevicePixelRatio()

/**
 * One screen pixel short of the page on every side. The checker and the page
 * are drawn separately, so a page edge that falls inside a screen pixel leaves
 * both partly covering it — and the checker shows through an opaque page as a
 * grey seam. Inset, nothing of it is left under the edge; what is lost is a
 * pixel's width of checker under a page that is transparent at its very rim.
 */
const checkerStyle = computed(() => {
  const inset = 1 / (pixelRatio.value * view.scale)
  return {
    position: 'relative' as const,
    left: `${inset}px`,
    top: `${inset}px`,
    width: `${Math.max(0, editor.viewContentSize.w - 2 * inset)}px`,
    height: `${Math.max(0, editor.viewContentSize.h - 2 * inset)}px`,
  }
})

/**
 * ⚠️ The viewport's corner, not the stage's — the stage travels with the view,
 * and a gesture measuring from it would be dividing by a ruler that had already
 * moved. See `useCanvasStage`.
 */
provideViewportOrigin(() => {
  const rect = containerRef.value?.getBoundingClientRect()
  return rect ? { left: rect.left, top: rect.top } : { left: 0, top: 0 }
})
const overlayCanvasRef = useTemplateRef('overlayCanvasRef')


/** Whichever tool is up decides whether a drag on bare page builds a selection. */
const selecting = computed(() => isSelectionTool(editor.tool))

/**
 * A drag on bare page under the text move tool, in page pixels.
 *
 * Deliberately not the pixel-selection path: that one rasterizes into a mask,
 * and what this is after is a set of objects. They share `marqueeRect` and
 * nothing else.
 */
const objectMarquee = ref<{ origin: Anchor; current: Anchor; additive: boolean } | null>(null)

const objectMarqueeRect = computed(() =>
  objectMarquee.value === null
    ? null
    : marqueeRect({
        origin: objectMarquee.value.origin,
        current: objectMarquee.value.current,
        constrain: false,
        fromCenter: false,
      }),
)

const objectMarqueeStyle = computed(() => {
  const rect = objectMarqueeRect.value
  if (!rect) return {}
  const box = {
    centerX: rect.x + rect.w / 2,
    centerY: rect.y + rect.h / 2,
    width: rect.w,
    height: rect.h,
  }
  return {
    borderWidth: 'calc(1px * var(--px))',
    left: `${box.centerX + heldOffset.value.x}px`,
    top: `${box.centerY + heldOffset.value.y}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    // No turn of its own: the stage already carries the view's.
    transform: 'translate(-50%, -50%)',
  }
})

/**
 * Touch and it counts, rather than enclose and it counts. Sweeping a column of
 * dialogue means dragging down its middle, and the enclose rule would take
 * nothing at all unless the drag also reached past both ends of the widest
 * line — which is most of the page.
 *
 * The frames are measured exactly, turn included, rather than by their upright
 * bounds: a long label at 45° has bounds far bigger than the label, and a
 * marquee near one of those corners would sweep in an object it never touched.
 */
function sweepObjects() {
  const rect = objectMarqueeRect.value
  const drag = objectMarquee.value
  if (!rect || !drag || !currentFile.value) return
  const hit: string[] = []
  for (const object of objects.value) {
    if (object.locked) continue
    // Swept through one piece's window, so only what that window shows is in it.
    if (explode.exploded && !(objectRegions.value.get(object.id) ?? []).includes(heldRegion.value)) continue
    const drawn = drawnLabel(
      object.code,
      object.style,
      object.effects,
      { x: object.x, y: object.y },
      object.rotation,
      object.flip,
    )
    const box: Obb = {
      center: drawn.center,
      w: drawn.box.w,
      h: drawn.box.h,
      rotation: object.rotation,
    }
    if (obbIntersectsRect(box, rect)) hit.push(object.id)
  }
  editor.selectMany(hit, drag.additive)
}

/**
 * Drawing the reading onto the page.
 *
 * Everything below works in page pixels and converts to the screen only where
 * it draws, so nothing has to be redone when the view is panned, zoomed or
 * turned. A line holds two ids and no geometry — both ends are worked out
 * afresh from where the objects are standing — which is what makes moving an
 * object take its lines with it for free.
 */
const connecting = computed(() => editor.tool === 'connect')

/**
 * The objects on this page that move, scale and turn as one: two or more
 * selected, none locked, text and raster layers alike.
 */
const groupIds = computed<string[]>(() => {
  if (connecting.value) return []
  const ids = [
    ...rasterFrames.value.filter((layer) => editor.isSelected(layer.id)).map((layer) => layer.id),
    ...objects.value.filter((o) => editor.isSelected(o.id) && !o.locked).map((o) => o.id),
  ]
  return ids.length >= 2 ? ids : []
})

/**
 * A member of the boxed set draws no outline of its own: the box already says
 * what is selected, and four more rectangles inside it only say it again.
 * Pointing at one still outlines it, the way any object answers the pointer.
 */
function inGroup(id: string): boolean {
  return groupFrame.value !== null && groupIds.value.includes(id)
}

const {
  box: groupFrame,
  turn: groupTurn,
  begin: beginGroup,
  scaleTo: scaleGroupTo,
  rotateTo: rotateGroupTo,
  moveBy: moveGroupBy,
  moveWith: moveGroupWith,
  end: endGroup,
  scaleAxesTo: scaleGroupAxesTo,
} = useGroupTransform({
  pageId: () => editor.currentPageId,
  ids: () => groupIds.value,
  codeOf: (id) => objects.value.find((o) => o.id === id)?.code ?? null,
  rasterFrame: (id) => {
    const layer = rasterFrames.value.find((l) => l.id === id)
    return layer ? frameOf(layer) : null
  },
  placement,
})

/** The set's gesture written down, waited on by an Alt copy as a layer's own is. */
function finishGroup(): void {
  const landed = endGroup().catch((err: unknown) => console.error('place selection failed', err))
  altRun?.waits.push(landed)
}

/**
 * The box round the set is cut like any other frame — and carried whole with
 * its members while a hand has them.
 */
const groupCopies = computed<readonly FrameCopy[]>(() => {
  const box = groupFrame.value
  if (!explode.exploded || box === null) return WHOLE_PAGE_COPY
  const bounds = boundsOf({
    center: { x: box.centerX, y: box.centerY },
    w: box.width,
    h: box.height,
    rotation: groupTurn.value,
  })
  return copiesIn(explode.regionsOfBox(bounds))
})

/** Each object's frame on the page, which is where its lines begin and end. */
const objectBoxes = computed(() => {
  const out = new Map<string, FrameBox>()
  for (const object of objects.value) {
    const drawn = drawnLabel(
      object.code,
      object.style,
      object.effects,
      { x: object.x, y: object.y },
      object.rotation,
      object.flip,
    )
    out.set(object.id, {
      center: drawn.center,
      w: drawn.box.w,
      h: drawn.box.h,
      rotation: object.rotation,
    })
  }
  return out
})

/** The upright extent of a frame lying at an angle, which is what a cut is asked about. */
function boundsOf(box: FrameBox): Rect {
  const cos = Math.abs(Math.cos(box.rotation))
  const sin = Math.abs(Math.sin(box.rotation))
  const w = box.w * cos + box.h * sin
  const h = box.w * sin + box.h * cos
  return { x: box.center.x - w / 2, y: box.center.y - h / 2, w, h }
}

/**
 * Which pieces of a split page each object is drawn on — the one its middle
 * falls in first, then every other piece its frame reaches into.
 */
const objectRegions = computed(() => {
  const out = new Map<string, readonly number[]>()
  if (!explode.exploded) return out
  for (const [id, box] of objectBoxes.value) out.set(id, explode.regionsOfBox(boundsOf(box)))
  for (const layer of rasterFrames.value) {
    // What `RasterFrame` draws: the layer's own frame under the gesture in
    // progress, so the pieces a frame is cut across are the pieces it is on.
    const frame = frameOf(layer)
    const place = placement.placementOf(layer.id)
    out.set(
      layer.id,
      explode.regionsOfBox(
        boundsOf({
          center: { x: frame.x + frame.w / 2 + place.dx, y: frame.y + frame.h / 2 + place.dy },
          w: frame.w * Math.hypot(place.a, place.b),
          h: frame.h * Math.hypot(place.c, place.d),
          rotation: placementTurn(place),
        }),
      ),
    )
  }
  return out
})

/** One copy, where it stands, uncut. */
function wholeCopy(offset: Anchor): FrameCopy[] {
  return [{ key: 'whole', offset }]
}

/**
 * Each frame drawn once per piece of the page it crosses, cut to that piece's
 * shape — which is the cut its own pixels take, so frame and pixels cannot come
 * apart. A frame inside one piece is simply carried to where that piece stands.
 */
function copiesIn(regions: readonly number[]): FrameCopy[] {
  if (regions.length === 1) return wholeCopy(explode.offsetOf(regions[0]))
  return regions.map((region) => ({
    key: `r${region}`,
    offset: explode.offsetOf(region),
    clip: explode.clipOf(region),
  }))
}

const frameCopies = computed(() => {
  const out = new Map<string, readonly FrameCopy[]>()
  if (!explode.exploded) return out
  for (const [id, regions] of objectRegions.value) out.set(id, copiesIn(regions))
  return out
})

const WHOLE_PAGE_COPY: readonly FrameCopy[] = [{ key: 'whole', offset: { x: 0, y: 0 } }]

function copiesOf(id: string): readonly FrameCopy[] {
  return frameCopies.value.get(id) ?? WHOLE_PAGE_COPY
}

/** Where an object is drawn, for the lines that have to reach it. */
function offsetOfObject(id: string): Anchor {
  return copiesOf(id)[0].offset
}

/** The same frames, moved to where their region stands — where a line has to reach. */
const explodedBoxes = computed(() => {
  if (!explode.exploded) return objectBoxes.value
  const out = new Map<string, FrameBox>()
  for (const [id, box] of objectBoxes.value) {
    const offset = offsetOfObject(id)
    out.set(id, { ...box, center: { x: box.center.x + offset.x, y: box.center.y + offset.y } })
  }
  return out
})

/**
 * The piece of the page the gesture in hand is reading through, settled by the
 * press that began it and held until it ends — so a drag that crosses a gap
 * goes on measuring in the piece it started in rather than following whatever
 * is under the pointer now.
 */
const heldRegion = ref(WHOLE_PAGE)

/** The view that gesture speaks in: the canvas's, through that piece's window. */
const heldView = computed(() => explode.viewOf(heldRegion.value))

/** Where its travel has put that piece, for the marks a gesture draws on the stage. */
const heldOffset = computed(() => explode.offsetOf(heldRegion.value))

/** A point the gesture read, put where the page is showing it. */
function asDrawn(p: Anchor): Anchor {
  const at = heldOffset.value
  return at.x === 0 && at.y === 0 ? p : { x: p.x + at.x, y: p.y + at.y }
}

/**
 * Where the press that began it landed on the page, read through that piece —
 * the point a drag is carrying, and so the point a release is resolved from.
 */
let heldGrab: Anchor = { x: 0, y: 0 }

/**
 * Which piece a press has landed on, or null for the gap between two of them —
 * where there is no page, and so nothing to take hold of.
 */
function takeRegion(clientX: number, clientY: number, origin: { left: number; top: number }): boolean {
  const region = explode.regionAtScreen(clientX, clientY, origin)
  heldRegion.value = region ?? WHOLE_PAGE
  heldGrab = explode.pageAtScreen(clientX, clientY, origin, heldRegion.value)
  return region !== null
}

/**
 * A drag's travel as the page receives it, read on every frame: the grabbed
 * point stays under the pointer by belonging to whichever piece is showing it
 * there, and over a gap it lands on the nearest piece, the page having no width
 * there.
 */
function landedTravel(d: Displacement): Displacement {
  if (!explode.exploded) return d
  const at = heldOffset.value
  const landing = explode.landingAtShown({
    x: heldGrab.x + at.x + d.dx,
    y: heldGrab.y + at.y + d.dy,
  })
  return { dx: landing.point.x - heldGrab.x, dy: landing.point.y - heldGrab.y }
}

/** Where a drag of a text object puts it, clamped to the page as the drag itself is. */
function landedAnchor(from: Anchor, to: Anchor): Anchor {
  if (!explode.exploded) return to
  const d = landedTravel({ dx: to.x - from.x, dy: to.y - from.y })
  const page = editor.viewContentSize
  return { x: clamp(from.x + d.dx, 0, page.w), y: clamp(from.y + d.dy, 0, page.h) }
}

/**
 * Each translation's frame on the page, which is where its lines begin and end.
 *
 * ⭐ A unit has no place of its own, so its frame is worked out from the blocks
 * of the side being shown — one block's own frame, and the union where a sound
 * was lettered in several. Held apart from the blocks' frames because the two
 * answer different questions: a line joins two pieces of content, and a handle
 * takes hold of one piece of lettering.
 */
/**
 * Each unit's blocks, in the order they are read, where lines meet the unit: a
 * line arrives at its first block and leaves from its last. A box drawn round
 * blocks set far apart is a rectangle nobody drew, and a line ending on it ends
 * somewhere in between that belongs to neither.
 */
const unitBlocks = computed(() => {
  const out = new Map<string, FrameBox[]>()
  const page = currentFile.value?.page
  if (page === undefined) return out
  const view = facePage(page, project.activeFace)
  for (const unit of view.units) {
    const boxes = blocksOf(view, unit, editor.textSide)
      .map((block) => explodedBoxes.value.get(block.id))
      .filter((b): b is FrameBox => b !== undefined)
    if (boxes.length > 0) out.set(unit.id, boxes)
  }
  return out
})

const arrivesAt = (unit: string) => unitBlocks.value.get(unit)?.[0]
const leavesFrom = (unit: string) => unitBlocks.value.get(unit)?.at(-1)

/**
 * One sentence set in several blocks, drawn as one: each block joined to the
 * next, with no arrow — except where the two frames touch, which already reads
 * as one piece of lettering, as it does for the tag stamp.
 */
const jointLegs = computed(() => {
  const out: { key: string; from: FrameBox; to: FrameBox }[] = []
  for (const [unit, boxes] of unitBlocks.value)
    for (let at = 1; at < boxes.length; at++) {
      const from = boxes[at - 1]!
      const to = boxes[at]!
      if (!obbsIntersect(from, to)) out.push({ key: `joint/${unit}/${at}`, from, to })
    }
  return out
})

const joints = computed(() => {
  const out: { key: string; d: string }[] = []
  for (const leg of jointLegs.value) {
    const route = routes.value.byKey.get(leg.key)
    if (route) out.push({ key: leg.key, d: drawnPath(route).d })
  }
  return out
})

/**
 * Which object a page point is on — the topmost, so the one drawn over the
 * others is the one taken hold of.
 *
 * The whole object is the target rather than a marker on one corner, which is
 * what makes aiming on a crowded page easy instead of fiddly, and what removed
 * the badge's worst problem: two 24-pixel markers overlap at low zoom, two
 * frames overlapping means two objects really do.
 */
function objectAt(p: Anchor): string | null {
  for (let i = objects.value.length - 1; i >= 0; i -= 1) {
    const object = objects.value[i]
    const box = objectBoxes.value.get(object.id)
    if (box === undefined) continue
    const hit: Obb = { center: box.center, w: box.w, h: box.h, rotation: box.rotation }
    if (obbHoldsPoint(hit, p)) return object.id
  }
  return null
}
onScopeDispose(provideObjectAt(objectAt))

const heldEdges = computed<readonly ReadingEdge[]>(
  () => (currentFile.value ? project.readingEdgesOf(currentFile.value.pageId) : []),
)

function toScreen(p: Anchor): Anchor {
  return contentToScreenPx(p.x, p.y, view)
}

/**
 * Every line there is to see: the ones the page holds, and the ones the chain
 * being drawn has already laid.
 *
 * The chain's own links are here because they are lines the person drew and can
 * see no other way — that they are still tool state and land in the manifest
 * only on commit is bookkeeping, and an interface that made someone track it
 * would be asking them to hold its implementation in their head.
 *
 * Nothing is filtered out on the way. A line that exists and is not drawn can
 * be neither found nor taken back; two frames that overlap get a line running
 * the wrong way rather than no line, because that at least says out loud that
 * they are sitting on top of each other.
 */
/**
 * One colour per chain, so lines crossing one another stay told apart. Fixed
 * hues rather than theme colours: they are drawn over artwork, which has no
 * theme, under the white glow that keeps them off black ink.
 */
const CHAIN_COLORS = ['#e05a2b', '#2b7de0', '#2bb36b', '#b33fd6', '#d6a12b', '#d63f7a']

/**
 * How thick a line is drawn: a share of the page's shorter edge, in page
 * pixels. A fixed number of screen pixels came out a hairline over a whole
 * page; tied to the page, a line weighs the same against the artwork at every
 * zoom and on every size of scan.
 */
const LINE_PAGE_SHARE = 0.004
const lineWidth = computed(() => Math.max(1, Math.min(pageSize.value.w, pageSize.value.h) * LINE_PAGE_SHARE))

/** How long each side of an arrow head is, as a multiple of the line's width. */
const ARROW_PER_WIDTH = 4.5

/** A route as path data, an open arrow head at its far end. */
function drawnPath(route: LineRoute): { d: string; head: string } {
  const [first, ...rest] = route.points
  const d = `M ${first!.x} ${first!.y}` + rest.map((p) => ` L ${p.x} ${p.y}`).join('')
  const { b } = route
  const size = lineWidth.value * ARROW_PER_WIDTH
  const ux = route.arrive.x
  const uy = route.arrive.y
  const back = { x: b.x - ux * size, y: b.y - uy * size }
  const side = size * 0.55
  return {
    d,
    head: `M ${back.x - uy * side} ${back.y + ux * side} L ${b.x} ${b.y} L ${back.x + uy * side} ${back.y - ux * side}`,
  }
}

const edgeKey = (edge: ReadingEdge) => JSON.stringify([edge.from, edge.to])

/**
 * Every line there is to see: the ones the page holds, and the ones the chain
 * being drawn has already laid.
 *
 * The chain's own links are here because they are lines the person drew and can
 * see no other way — that they are still tool state and land in the manifest
 * only on commit is bookkeeping, and an interface that made someone track it
 * would be asking them to hold its implementation in their head.
 *
 * Nothing is filtered out on the way. A line that exists and is not drawn can
 * be neither found nor taken back; two frames that overlap get a line running
 * the wrong way rather than no line, because that at least says out loud that
 * they are sitting on top of each other.
 */
/**
 * Every route on the page, joints included, keyed as `drawnLines` and `joints`
 * read them. Worked out together because where one line sets out depends on
 * where the others arrive: arrivals first, then each start kept off any arrival
 * on its own block with its own arrival held where it was, so one pass of each
 * settles it.
 */
const routes = computed(() => {
  const legs: { key: string; from: FrameBox; to: FrameBox }[] = [...jointLegs.value]
  for (const edge of [...heldEdges.value, ...connect.links]) {
    const from = leavesFrom(edge.from)
    const to = arrivesAt(edge.to)
    if (from !== undefined && to !== undefined) legs.push({ key: `edge/${edgeKey(edge)}`, from, to })
  }
  const arrivals = new Map<FrameBox, Anchor[]>()
  const ends = legs.map((leg) => routeBetween(leg.from, leg.to, lineWidth.value).b)
  legs.forEach((leg, at) => arrivals.set(leg.to, [...(arrivals.get(leg.to) ?? []), ends[at]!]))
  return {
    byKey: new Map(
      legs.map((leg, at) => [
        leg.key,
        routeBetween(leg.from, leg.to, lineWidth.value, arrivals.get(leg.from), ends[at]),
      ]),
    ),
    // For the line being drawn, to keep its start off them as well.
    arrivals,
  }
})

const drawnLines = computed(() => {
  const chosen = connect.selected
  const all = [...heldEdges.value, ...connect.links]
  const chains = chainsOf(all, currentFile.value?.page.readingOrder ?? [])
  const out: { key: string; d: string; head: string; color: string; chosen: boolean }[] = []
  const draw = (edge: ReadingEdge, keyPrefix: string) => {
    const route = routes.value.byKey.get(`edge/${edgeKey(edge)}`)
    if (route === undefined) return
    out.push({
      // Both ends quoted, so no pair of ids spells another pair's key.
      key: `${keyPrefix}${edgeKey(edge)}`,
      ...drawnPath(route),
      color: CHAIN_COLORS[(chains.get(edgeKey(edge)) ?? 0) % CHAIN_COLORS.length]!,
      chosen: chosen !== null && chosen.edge.from === edge.from && chosen.edge.to === edge.to,
    })
  }
  for (const edge of heldEdges.value) draw(edge, 'held/')
  for (const edge of connect.links) draw(edge, 'laid/')
  return out
})

/** The translation the pointer is over while a chain is being drawn. */
const hoverTargetId = ref<string | null>(null)

/**
 * The loose end of the chain, following the pointer between clicks — the one
 * thing on screen saying which object the next link will come from, which is
 * what this gesture's single layer of hidden state needs to stay readable.
 *
 * Drawn as refused when the object under it cannot be reached, so a target that
 * would close a ring says so before the click rather than after it.
 */
const previewLine = computed(() => {
  const g = connect.gesture
  if (g === null) return null
  const from = leavesFrom(g.source)
  if (from === undefined) return null
  const target = hoverTargetId.value
  const to = target === null ? undefined : arrivesAt(target)
  const taken = routes.value.arrivals.get(from) ?? []
  if (to === undefined) {
    const a = nearestAnchor(from, g.at, taken, lineWidth.value * 4)
    return { ...drawnPath(launchedRoute(from, a, g.at, lineWidth.value)), refused: false }
  }
  return { ...drawnPath(routeBetween(from, to, lineWidth.value, taken)), refused: connect.refuses(target as string) }
})

/**
 * How close a click has to come to a line to have landed on it. The stroke's
 * own half-width is added, so a thicker line is not harder to hit than the
 * space beside it.
 */
const lineHitPx = computed(() => 8 + (lineWidth.value * view.scale) / 2)

/** Takes a point in the space the lines are drawn in, which is the page as shown. */
function lineAt(p: Anchor): ReadingEdge | null {
  const at = toScreen(p)
  let nearest: { edge: ReadingEdge; away: number } | null = null
  for (const edge of heldEdges.value) {
    const route = routes.value.byKey.get(`edge/${edgeKey(edge)}`)
    if (route === undefined) continue
    const away = distanceToRoute(at, route.points.map(toScreen))
    if (away > lineHitPx.value) continue
    if (nearest === null || away < nearest.away) nearest = { edge, away }
  }
  return nearest?.edge ?? null
}

/**
 * A click either carries the chain on or ends it.
 *
 * Landing on an object reaches it. Landing on bare page ends the chain and
 * banks it — the only way to leave holding something unfinished is to cancel,
 * and cancelling is meant to lose it. A refused target does nothing at all,
 * since the refusal is already drawn on the preview and saying it twice would
 * be saying it once too often.
 */
/**
 * The translation a page point is on. A line joins translations, so this is
 * what the connecting tool aims at — a press lands on a block, and the line
 * belongs to the unit the block letters.
 */
function unitAt(p: Anchor): string | null {
  const id = objectAt(p)
  const page = currentFile.value?.page
  if (id === null || page === undefined) return null
  return placeOfBlock(facePage(page, project.activeFace), id)?.unit.id ?? null
}

function onConnectDown(p: Anchor) {
  const page = editor.currentPageId
  if (page === null) return
  const hit = unitAt(p)
  if (connect.isDrawing) {
    if (hit !== null) connect.reach(hit)
    else connect.commit()
    return
  }
  if (hit !== null) {
    connect.begin(page, hit, asDrawn(p))
    return
  }
  connect.select(page, lineAt(asDrawn(p)))
}

function onConnectMove(p: Anchor) {
  hoverTargetId.value = unitAt(p)
  connect.track(asDrawn(p))
}

const selectionOverlay = useSelectionOverlay(overlayCanvasRef, () => pageReady.value)
/** The layer a pixel operation would land on, which is the one the wand reads. */
const { target: wandTarget } = useRasterTarget()
const selectionTool = useSelectionTool(
  containerRef,
  {
    wand: () => (preferences.prefs.wandSamplesAll ? artwork.value : wandLayer.value),
    colour: () => artwork.value,
  },
  () => pageReady.value,
)
const layerBrush = useLayerBrush(containerRef)
const whiteout = useWhiteout(() => selectionTool.pixelsOf('colour'))
const whiteoutCanvasRef = useTemplateRef<HTMLCanvasElement>('whiteoutCanvasRef')

const whiteoutBox = computed(() => {
  const shown = whiteout.preview.value
  if (shown === null || shown.page !== editor.currentPageId || editor.tool !== 'whiteout') return null
  const { x, y, w, h } = shown.result.bounds
  return { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` }
})

/** The tint a whiteout's reach is shown in, a quarter of the way over its own colour. */
const WHITEOUT_TINT = [59, 130, 246] as const

watch(
  [() => whiteout.preview.value, whiteoutCanvasRef],
  ([shown, cv]) => {
    if (shown === null || cv === null) return
    const { bounds, coverage, color } = shown.result
    cv.width = bounds.w
    cv.height = bounds.h
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(bounds.w, bounds.h)
    const ground = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
    const mixed = ground.map((v, c) => Math.round(v * 0.75 + WHITEOUT_TINT[c]! * 0.25))
    for (let i = 0; i < coverage.length; i++) {
      if (coverage[i] === 0) continue
      image.data.set([mixed[0]!, mixed[1]!, mixed[2]!, 255], i * 4)
    }
    ctx.putImageData(image, 0, 0)
  },
  { flush: 'post' },
)
watch(
  () => editor.tool,
  (tool) => {
    if (tool !== 'whiteout') whiteout.hover(null)
  },
)

/** Where a pointer event lands on the page, through whichever piece shows it; null in a gap. */
function pagePointOf(e: MouseEvent): { x: number; y: number } | null {
  const rect = containerRef.value?.getBoundingClientRect()
  if (!rect) return null
  const region = explode.regionAtScreen(e.clientX, e.clientY, rect)
  return region === null ? null : explode.pageAtScreen(e.clientX, e.clientY, rect, region)
}
const removal = useRemoveStrokes()
// What was painted for the model belongs to the page and the tool it was painted with.
watch([() => editor.currentPageId, () => editor.tool], () => removal.discard())

useResizeObserver(containerRef, (entries) => {
  const { width, height } = entries[0].contentRect
  // A hidden mode measures 0x0; keeping the last real size means coming back
  // to this view finds the transform it was left with.
  if (!width || !height) return
  editor.resizeViewAroundCentre({ w: width, h: height })
  fitUnfittedPage()
  // Drawn now rather than on the next frame: the overlay's bitmap is stretched to its box until it is redrawn.
  selectionOverlay.paint()
})

/**
 * The page's own grid, which the manifest holds outright. Nothing has to decode
 * for this to be known, so a page is ready to be worked on the moment it is
 * turned to — the base map is a layer that arrives with the rest of them.
 */
const pageReady = computed(() => currentFile.value?.badge === 'ok')

watch(
  () => [pageReady.value, currentFile.value?.page.width, currentFile.value?.page.height] as const,
  ([ready, w, h]) => {
    editor.viewContentSize = ready && w && h ? { w, h } : { w: 0, h: 0 }
    fitUnfittedPage()
    selectionOverlay.schedulePaint()
  },
  { immediate: true },
)

/**
 * The page's rasters composited into one page-sized picture, kept for the
 * eyedropper to read. Never drawn from here — the stack on screen draws those
 * same layers itself, and this would put them on the page twice.
 *
 * Composited rather than picked, because a colour is picked by pointing at one:
 * whatever layer it happens to live on, and whatever is stacked over it, the
 * answer has to be what the eye sees. The base map has no type of its own
 * either — it can be unlocked, reordered, dropped into a folder — so "which
 * layer is the artwork" has no answer, while "what is at this point" always
 * does.
 *
 * Typesetting is left out of it: a translation is something written onto the
 * page, not part of the page's colour. The wand reads this picture too when it
 * samples every layer, so a balloon is still one region around its text.
 */
const artwork = ref<OffscreenCanvas | null>(null)
/** Which composite the result being awaited belongs to. */
let artworkRequest = 0

/**
 * The layer being worked on, alone, on the page's own grid — what the wand
 * reads unless it samples every layer.
 *
 * One layer rather than the page because a selection is made in order to be
 * filled, erased or handed to a model, and every one of those lands on this
 * layer. A wand that followed an edge belonging to some other layer would hand
 * back a shape that cannot be acted on where it was found.
 *
 * Page-sized, so nothing downstream has to know where the layer sits. Where it
 * does not reach the canvas stays transparent, which the wand reads as a value
 * of its own — the reason it compares alpha at all.
 */
const wandLayer = ref<OffscreenCanvas | null>(null)
/** Which layer the result being awaited belongs to. */
let wandRequest = 0

/**
 * What a layer being edited is drawn from, so the wand reads the page as it is
 * rather than as it was when its pixels last reached disk — which under the
 * pixel scheduler can be half a minute ago.
 */
function liveLayer(id: string) {
  const live = raster.liveLayer(id)
  return live === null ? null : { canvas: live.canvas, frame: live.frame }
}

/**
 * What the eyedropper's picture is of, so a change that redraws the page drops
 * it.
 *
 * What has been *written*, not what has been drawn. Rebuilding this composites
 * the whole page out of every layer, and keyed on a stroke being shown it would
 * do that once per pointer event — for a picture nothing reads until a key is
 * held and a button pressed.
 */
const artworkKey = computed(() => {
  const file = currentFile.value
  if (!file) return null
  return artworkSignature(pageStack(faceTree(file.page, project.activeFace), 'translation', project.activeFace), (id) =>
    raster.holds(id) ? `${id}@${raster.writesTo(id)}` : null,
  )
})

watch(
  () => [currentFile.value?.pageDir, artworkKey.value] as const,
  async ([pageDir]) => {
    artwork.value = null
    selectionTool.dropSample('colour')
    if (preferences.prefs.wandSamplesAll) selectionTool.dropSample('wand')
    const mine = ++artworkRequest
    const file = currentFile.value
    if (!pageDir || !file) return
    try {
      const composited = await compositeArtwork({
        page: file.page,
        face: project.activeFace,
        loadLayer: (name) => window.api.readImage(layersDirOf(pageDir), name),
        liveLayer,
      })
      // Two edits close together each start one of these, and they can finish
      // in either order. Only the newest may land, or an older picture would
      // overwrite it and a colour would be picked off the page as it was.
      if (mine === artworkRequest) artwork.value = composited
    } catch (err) {
      console.error(err)
    }
  },
  { immediate: true },
)

/**
 * What the wand's picture is of, so anything that changes it drops it: another
 * layer selected, that layer painted on, or its frame moved out from under the
 * pixels already read.
 *
 * The write counter rather than the pixels themselves, for the same reason the
 * composite uses it — a stroke in progress redraws constantly and the wand
 * cannot read anything until the hand comes up.
 */
const wandKey = computed(() => {
  const entry = wandTarget.value
  if (entry === null) return null
  const { x, y, w, h } = raster.frameOf(entry)
  const written = raster.holds(entry.id) ? `live@${raster.writesTo(entry.id)}` : entry.file
  return `${entry.id}|${written}|${x},${y},${w},${h}`
})

watch(
  () => [currentFile.value?.pageDir, wandKey.value] as const,
  async ([pageDir]) => {
    wandLayer.value = null
    // Any gesture belonged to the picture being replaced, and so did the wand's
    // reading of it.
    selection.cancelGesture()
    selectionTool.dropSample('wand')
    selectionOverlay.schedulePaint()
    const mine = ++wandRequest
    const file = currentFile.value
    const entry = wandTarget.value
    if (!pageDir || !file || entry === null) return
    try {
      const drawn = await compositeLayerAlone({
        entry,
        page: { w: file.page.width, h: file.page.height },
        loadLayer: (name) => window.api.readImage(layersDirOf(pageDir), name),
        live: liveLayer(entry.id),
      })
      if (mine === wandRequest) wandLayer.value = drawn
    } catch (err) {
      console.error(err)
    }
  },
  { immediate: true },
)

// The wand's picture is another one once it is told to read one layer or all.
watch(
  () => preferences.prefs.wandSamplesAll,
  () => {
    selection.cancelGesture()
    selectionTool.dropSample('wand')
  },
)

/**
 * Fitting is per page, not per decode: turning the page starts you fitted, but
 * a page you have already framed keeps its zoom when it is redrawn.
 */
function fitUnfittedPage() {
  if (!pageReady.value || editor.viewFittedPage === editor.currentPageId) return
  if (editor.fitToView()) editor.viewFittedPage = editor.currentPageId
}

// Switching tool abandons whatever the last one had half drawn, which is what
// makes the tool rail the mode: nothing carries over between them.
watch(
  () => editor.tool,
  () => {
    selection.cancelGesture()
    connect.reset()
  },
)

// A chain belongs to one page, and so does the line being looked at: both ends
// are ids that mean nothing anywhere else.
watch(() => editor.currentPageId, () => connect.reset())

const spaceDown = ref(false)
const rDown = ref(false)
const rotating = ref(false)
const panning = ref(false)

/** Where the pointer is in this box, so the brush can be drawn where it is. */
const cursorPos = ref<{ x: number; y: number } | null>(null)
const capsLock = ref(false)
const altDown = ref(false)
/** Held while dragging, snapping is turned the other way for that drag. */
const ctrlDown = ref(false)

const {
  gesture: hudGesture,
  begin: beginBrushHud,
  trackTo: trackBrushHud,
  commit: commitBrushHud,
  cancel: cancelBrushHud,
} = useBrushHud()

/** The brush the display is editing, which is the live one rather than a copy. */
const hudBrush = computed(() =>
  hudGesture.value === null ? null : selection.brushes[hudGesture.value.mode],
)

/**
 * Below this the ring is too small to aim with, so it gives way to the
 * crosshair — which is what Photoshop does at the same end of the range.
 */
const BRUSH_RING_MIN_PX = 6

/** Zero unless a mask tool is up, which is what keeps the ring off otherwise. */
const brushRingDiameter = computed(() => {
  const mode = maskBrushModeOf(editor.tool)
  return mode === null ? 0 : selection.brushes[mode].size * view.scale
})

/**
 * The brush drawn at the size it will actually land at. It stands down for
 * anything that has taken over the pointer, and for Alt, which is the
 * eyedropper — a ring there would promise a stroke that is not coming.
 */
const showBrushRing = computed(
  () =>
    cursorPos.value !== null &&
    !capsLock.value &&
    !altDown.value &&
    hudGesture.value === null &&
    !panning.value &&
    !rotating.value &&
    !rDown.value &&
    !spaceDown.value &&
    brushRingDiameter.value >= BRUSH_RING_MIN_PX,
)

function ringStyle(x: number, y: number, diameter: number) {
  return {
    left: `${x - diameter / 2}px`,
    top: `${y - diameter / 2}px`,
    width: `${diameter}px`,
    height: `${diameter}px`,
  }
}

const brushRingStyle = computed(() =>
  cursorPos.value === null
    ? {}
    : ringStyle(cursorPos.value.x, cursorPos.value.y, brushRingDiameter.value),
)

/**
 * The display's own ring, anchored where the drag began rather than following
 * the pointer — the pointer is the control, so a ring under it would move for
 * reasons that have nothing to do with the brush.
 *
 * Its wash falls off where the brush's does, so hardness is read rather than
 * counted.
 */
const hudRingStyle = computed(() => {
  const g = hudGesture.value
  const brush = hudBrush.value
  if (g === null || brush === null) return {}
  const inner = Math.min(99.9, brush.hardness * 100)
  return {
    ...ringStyle(g.sx, g.sy, brush.size * view.scale),
    background: `radial-gradient(circle closest-side, color-mix(in srgb, var(--primary) 35%, transparent) ${inner}%, transparent 100%)`,
  }
})

/**
 * Beside the anchor, and flipped to whichever side has room. The canvas clips
 * what leaves it, so a readout that always sat above and to the right would go
 * missing exactly when the drag starts near an edge.
 */
const HUD_LABEL_GAP = 16
const HUD_LABEL_W = 150
const HUD_LABEL_H = 36

const hudLabelStyle = computed(() => {
  const g = hudGesture.value
  if (g === null) return {}
  const { w } = editor.viewContainerSize
  const right = g.sx + HUD_LABEL_GAP
  const above = g.sy - HUD_LABEL_H
  return {
    left: `${right + HUD_LABEL_W > w ? Math.max(0, g.sx - HUD_LABEL_GAP - HUD_LABEL_W) : right}px`,
    top: `${above < 0 ? g.sy + HUD_LABEL_GAP : above}px`,
  }
})
let rotatePivot = { x: 0, y: 0 }
let rotateStartAngle = 0
let rotateStartTheta = 0
let panLast = { x: 0, y: 0 }
let lastEscapeAt = 0

/** Which way the drag is currently turning, which is the cursor the R gesture shows. */
const rotateDirection = reactive(beginRotationDirection(1, 0))

// While a gesture is armed the markers let the pointer through, so a drag that
// starts on one still pans or rotates the page under it.
const gestureArmed = computed(() => spaceDown.value || rDown.value)

/**
 * Whether the objects on the page answer the pointer at all. Off for everything
 * whose drag means something else — panning, turning, drawing a selection,
 * running a line from one object to another.
 */
const framesTakePointer = computed(
  () => !gestureArmed.value && !selecting.value && !connecting.value && editor.tool !== 'whiteout',
)

/**
 * Whether a raster layer's own rectangle is drawn at all. The move tool alone,
 * which is the only one that can take hold of one — a frame around something
 * that cannot be grabbed is decoration, and over a brush it is decoration lying
 * across the work.
 */
const framesShow = computed(() => editor.tool === 'select')

/**
 * Whether a press on bare page picks a raster layer. The move tool alone: the
 * others each want the press for themselves, and a tool that places text has no
 * business selecting the patch under where the text is going.
 */
const picking = computed(() => framesTakePointer.value && editor.tool === 'select')

const rulersRef = ref<InstanceType<typeof CanvasRulers> | null>(null)

/** Which way the guide under the select tool's pointer runs, which is the way it would be dragged. */
const guideHover = ref<'horizontal' | 'vertical' | null>(null)

// The operating system's own two-lines-and-arrows cursors, upright however the
// view is turned, as Photoshop has it.
const guideCursor = computed(() => {
  const way = rulersRef.value?.dragging ?? guideHover.value
  return way === 'vertical' ? 'guide-cursor-across' : way === 'horizontal' ? 'guide-cursor-down' : ''
})

/** Read on the way down, so a frame under the pointer does not hide the guide over it. */
function onHoverCapture(e: PointerEvent): void {
  if (e.buttons !== 0 || editor.tool !== 'select' || spaceDown.value || rDown.value) {
    guideHover.value = null
    return
  }
  guideHover.value = rulersRef.value?.hitAt(e.clientX, e.clientY)?.orientation ?? null
}

/**
 * What a guide being dragged takes hold of: the page's edges and middle, and
 * the edges and middle of every drawn object's ink — text as the canvas draws
 * it, a raster layer by its frame.
 */
function guideTargets(): { x: number[]; y: number[] } {
  const { w, h } = pageSize.value
  const x = [0, w / 2, w]
  const y = [0, h / 2, h]
  const add = (box: { x: number; y: number; w: number; h: number }) => {
    x.push(box.x, box.x + box.w / 2, box.x + box.w)
    y.push(box.y, box.y + box.h / 2, box.y + box.h)
  }
  for (const node of stackedTextNodes(stack.value)) {
    const ink = inkOfLabel(canvasLabels.labelOf(node.entry))
    if (ink) add(ink)
  }
  for (const node of stackedRasterNodes(stack.value)) add(raster.frameOf(node.entry))
  return { x, y }
}

const canvasCursor = computed(() => {
  // Kept visible through the display's drag: the brush lands where the pointer
  // is when it is let go, so that has to stay in sight the whole way.
  if (hudGesture.value !== null) return 'cursor-default'
  if (panning.value) return 'cursor-grabbing'
  if (rotating.value || rDown.value) {
    return rotateDirection.sign === 1 ? 'cursor-rotate-cw' : 'cursor-rotate-ccw'
  }
  if (spaceDown.value) return 'cursor-grab'
  // The ring is the cursor while it is up; a second mark would only be one more
  // thing to aim with.
  if (showBrushRing.value) return 'cursor-none'
  if (
    editor.tool === 'text' ||
    editor.tool === 'select-text' ||
    connecting.value ||
    selecting.value ||
    editor.tool === 'whiteout'
  )
    return 'cursor-crosshair'
  // The frames gave up the pointer, so what a layer can be done with has to be
  // said from here — otherwise finding one would say nothing about grabbing it.
  if (pointedLayerId.value !== null) return layerDrag.value ? 'cursor-grabbing' : 'cursor-grab'
  return 'cursor-default'
})

function onWheel(e: WheelEvent) {
  if (!pageReady.value) return
  editor.wheelZoom(e)
}

function onPointerDown(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement
  if (!pageReady.value || !containerRef.value) return
  if (rDown.value) {
    el.setPointerCapture(e.pointerId)
    rotating.value = true
    const rect = containerRef.value.getBoundingClientRect()
    rotatePivot = { x: rect.width / 2, y: rect.height / 2 }
    rotateStartAngle = Math.atan2(
      e.clientY - rect.top - rotatePivot.y,
      e.clientX - rect.left - rotatePivot.x,
    )
    rotateStartTheta = view.rotate
    resetRotationDirection(rotateDirection, rotateStartAngle)
    return
  }
  // Alt with the right button sizes the brush, as in Photoshop. It reaches the
  // canvas because the right button does nothing else here and the context
  // menu is already refused.
  const hudMode = maskBrushModeOf(editor.tool)
  if (e.button === 2 && e.altKey && hudMode !== null) {
    el.setPointerCapture(e.pointerId)
    const rect = containerRef.value.getBoundingClientRect()
    beginBrushHud(hudMode, e.clientX - rect.left, e.clientY - rect.top)
    return
  }
  if (e.button === 2 && !e.altKey) {
    onRightPress(e)
    return
  }
  if (e.button !== 0) {
    // The pen's eraser end reaches only the brush — none of the gestures
    // below, which all stay button-0 only, and the brush decides for itself
    // whether this press is its own.
    if (e.button === 5) layerBrush.onPointerDown(e)
    return
  }
  if (spaceDown.value) {
    el.setPointerCapture(e.pointerId)
    panning.value = true
    panLast = { x: e.clientX, y: e.clientY }
    return
  }
  // Reaching here means bare page: the markers and the text stop the event on
  // their way out, so anything left started on the page itself.
  if (editor.tool === 'whiteout') {
    const at = pagePointOf(e)
    if (at !== null) void whiteout.apply(at).catch((err: unknown) => console.error('whiteout failed', err))
    return
  }
  if (selecting.value) {
    // Alt over a mask tool is the eyedropper, as in Photoshop: it takes a
    // colour off the page and deliberately starts no stroke.
    if (e.altKey && maskBrushModeOf(editor.tool) !== null) {
      const picked = selectionTool.colorAt(e)
      if (picked !== null) editor.foreground = picked
      return
    }
    // The two brushes are asked twice over: once as the layer's, once as the
    // mask's. Which of them answers is Quick Mask, and each declines what is
    // not its own rather than the canvas deciding for them.
    if (layerBrush.onPointerDown(e)) return
    if (selectionTool.onPointerDown(e)) return
  }
  // Every gesture below reads the page through the piece it was pressed on —
  // settled in `onPressCapture` — and the gap between two pieces shows no page
  // at all.
  const rect = containerRef.value.getBoundingClientRect()
  if (!pressedOnPage) {
    editor.selectOnly(null)
    return
  }
  if (editor.tool === 'text') {
    // Keeps the press from taking focus off the field the new object opens.
    e.preventDefault()
    const p = screenToPagePx(e.clientX, e.clientY, rect, heldView.value, editor.viewContentSize)
    const id = editor.addLabelAt(p.x, p.y)
    if (id !== null) beginCanvasTextEdit(id, 0)
    return
  }
  if (editor.tool === 'select-text') {
    el.setPointerCapture(e.pointerId)
    const p = screenToPagePx(e.clientX, e.clientY, rect, heldView.value, editor.viewContentSize)
    objectMarquee.value = { origin: p, current: p, additive: e.shiftKey }
    return
  }
  if (connecting.value) {
    onConnectDown(screenToPagePx(e.clientX, e.clientY, rect, heldView.value, editor.viewContentSize))
    return
  }
  // Unclamped, unlike placing text: a press out in the gutter is a press on
  // nothing, and clamping it to the page edge would take whatever lies there.
  const at = screenToContentPx(e.clientX, e.clientY, rect, heldView.value)
  const hit = layerHitAt(at)
  if (hit === null) {
    // Bare page. The one deliberate way to be holding nothing.
    editor.selectOnly(null)
    return
  }
  onSelectObject(hit, e.shiftKey)
  if (e.altKey && editor.tool === 'select') leaveCopiesOf([hit], e.pointerId)
  el.setPointerCapture(e.pointerId)
  layerDrag.value = {
    id: hit,
    from: { x: e.clientX, y: e.clientY },
    client: { x: e.clientX, y: e.clientY },
    grab: at,
    engaged: false,
  }
}

/**
 * Alt and a drag leaves a copy behind, as Photoshop's move does. The copy is
 * made where the object stands and the drag goes on moving the object pressed,
 * so the picture is the same either way and nothing has to wait for a copy's
 * pixels before the hand can move. Pressed on part of a selection, every member
 * is copied — each one block, joining its own translation.
 */
function leaveCopiesOf(pressed: readonly string[], pointerId: number): void {
  const ids = pressed.length === 1 && editor.isSelected(pressed[0]) ? [...editor.selectedIds] : pressed
  altRun ??= { mark: editor.historyMark(), pointerId, waits: [] }
  for (const id of ids) {
    altRun.waits.push(
      merge
        .duplicateLayer({ id, keepSelection: true })
        .catch((err: unknown) => console.error('duplicate failed', err)),
    )
  }
}

/**
 * ⭐ The copies and the move are one act, so they are one step: undone, the
 * copy goes and the object is back where it was. A raster copy's pixels and a
 * raster move's write both land after the release, so the fold waits for them.
 * Let go without moving and there was nothing to copy for — Photoshop makes no
 * copy for a click — so the copies are taken back.
 */
let altRun: { mark: number; pointerId: number; waits: Promise<unknown>[] } | null = null

async function settleAltRun(e: PointerEvent): Promise<void> {
  const run = altRun
  // Only the release of the press that made the copies ends the gesture.
  if (run === null || e.pointerId !== run.pointerId) return
  altRun = null
  await Promise.all(run.waits)
  await nextTick()
  editor.foldSince(run.mark, 'alt-copy', (steps) =>
    steps.some((cmd) => !cmd.label.startsWith('duplicate-layer')),
  )
}

// On the window and bubbling, so it is heard after the frame or the canvas has
// committed the move the release ends.
useEventListener(window, 'pointerup', (e: PointerEvent) => void settleAltRun(e))
useEventListener(window, 'pointercancel', (e: PointerEvent) => void settleAltRun(e))

/**
 * Text objects are pressed on their own frames, which stop the press before it
 * reaches the canvas's handler; this hears it on the way down. Only a press on
 * the body copies: Alt on a handle is that handle's own variant — scaling
 * about the reference point — and leaves nothing behind.
 */
function onAltPress(e: PointerEvent): void {
  if (!e.altKey || e.button !== 0 || editor.tool !== 'select') return
  if (!(e.target instanceof Element) || e.target.closest('[data-frame-handle], [data-markup-toolbar]')) return
  const id = e.target.closest<HTMLElement>('[data-object-id]')?.dataset.objectId
  if (id === undefined || editor.isLayerLocked(id)) return
  if (!editor.isSelected(id)) editor.selectOnly(id)
  leaveCopiesOf([id], e.pointerId)
}

/**
 * Every press on the canvas passes here on its way down, a frame's own
 * included — which is where the piece of a split page the gesture reads
 * through is settled, before anything has a chance to act on it.
 *
 * The middle button pans from anywhere, over a card or a frame as well, so it
 * is taken here before any of them can stop it.
 */
function onPressCapture(e: PointerEvent): void {
  // A ruler takes its own press, to pull a guide out of.
  if ((e.target as Element | null)?.closest('[data-ruler]')) return
  if (e.button === 1 && pageReady.value) {
    e.preventDefault()
    e.stopImmediatePropagation()
    containerRef.value?.setPointerCapture(e.pointerId)
    panning.value = true
    panLast = { x: e.clientX, y: e.clientY }
    return
  }
  // A guide under the select tool's press is taken before anything under it:
  // the left button picks it up, the right opens its menu.
  if ((e.button === 0 || e.button === 2) && editor.tool === 'select' && !spaceDown.value && !rDown.value) {
    const guide = rulersRef.value?.hitAt(e.clientX, e.clientY) ?? null
    if (guide) {
      e.preventDefault()
      e.stopImmediatePropagation()
      guideHover.value = null
      if (e.button === 0) rulersRef.value?.beginMove(e, guide)
      else rulersRef.value?.openMenu(e, guide)
      return
    }
  }
  if (e.button === 0) rulersRef.value?.clearSelection()
  // A frame's body, not its handles: scaling and turning keep the frame they work on,
  // and the text being edited keeps it while a press drags out a text selection.
  const target = e.target as Element | null
  const pressedId = target?.closest<HTMLElement>('[data-object-id]')?.dataset.objectId
  if (
    e.button === 0 &&
    target?.closest('[data-frame-box]') &&
    !target.closest('[data-frame-handle]') &&
    pressedId !== textEditingId.value
  ) {
    holding.value = true
  }
  const rect = containerRef.value?.getBoundingClientRect()
  if (rect) pressedOnPage = takeRegion(e.clientX, e.clientY, rect)
  onAltPress(e)
}

/** Whether that press found page at all, or the gap between two pieces. */
let pressedOnPage = true

/**
 * Moving a layer by its own body, which its frame no longer takes the pointer
 * for. Everything the gesture means still belongs to the placement — this is
 * only the press, the travel and the release, in the place where the press
 * already lands.
 */
const layerDrag = ref<{
  id: string
  /** The press and the pointer's latest, both in client coordinates. */
  from: Anchor
  client: Anchor
  /** The page point the press landed on, which no view change can move. */
  grab: Anchor
  engaged: boolean
} | null>(null)

/**
 * Under this the press was a click. Without a threshold a layer would creep by
 * a pixel every time it was selected, and the move would be resampled into the
 * pixels and land in the undo stack as if it had been asked for.
 */
const LAYER_DRAG_THRESHOLD_PX = 3

function reportLayerDrag(): void {
  const drag = layerDrag.value
  if (drag === null || !drag.engaged || containerRef.value === null) return
  const rect = containerRef.value.getBoundingClientRect()
  const travel = travelSinceGrab(drag.grab, drag.client.x, drag.client.y, rect, heldView.value)
  const d = landedTravel(travel)
  // The layer stands at the travel it was last given; the guides pull from where it started.
  const ids = groupIds.value.includes(drag.id) ? groupIds.value : [drag.id]
  const given = placement.placementOf(drag.id)
  const box = inkBoxOf(ids)
  const pull = snapPull(box && { ...box, x: box.x - given.dx + d.dx, y: box.y - given.dy + d.dy }, ids)
  const pulled = { dx: d.dx + pull.dx, dy: d.dy + pull.dy }
  if (groupIds.value.includes(drag.id)) moveGroupBy(pulled.dx, pulled.dy)
  else placement.moveBy(drag.id, pulled)
}

function trackLayerDrag(e: PointerEvent): void {
  const drag = layerDrag.value
  if (drag === null) return
  if (!drag.engaged) {
    const dx = e.clientX - drag.from.x
    const dy = e.clientY - drag.from.y
    if (Math.hypot(dx, dy) < LAYER_DRAG_THRESHOLD_PX) return
    drag.engaged = true
  }
  drag.client = { x: e.clientX, y: e.clientY }
  layerDragFrame ??= requestAnimationFrame(() => {
    layerDragFrame = null
    reportLayerDrag()
  })
}

/** One report a frame, as a frame's own gestures do — see `ObjectFrame`'s `nextFrame`. */
let layerDragFrame: number | null = null

// The frames answer a view change themselves; a layer is dragged by its body,
// which has no frame taking the pointer, so this is where it is answered for.
watch(
  () => [view.scale, view.tx, view.ty, view.rotate],
  () => reportLayerDrag(),
)

/**
 * A cancelled pointer arrives here too, and banks the move rather than snapping
 * the layer back — which is this canvas's standing convention for work the
 * system interrupts.
 */
function endLayerDrag(): void {
  if (layerDragFrame !== null) {
    cancelAnimationFrame(layerDragFrame)
    layerDragFrame = null
  }
  reportLayerDrag()
  endSnaps()
  const drag = layerDrag.value
  layerDrag.value = null
  if (drag === null || !drag.engaged) return
  const entry = project.entryById(drag.id)
  if (groupIds.value.includes(drag.id)) finishGroup()
  else if (entry?.kind === 'raster') onLayerCommit(entry)
}

const ROTATE_SNAP = Math.PI / 12

function onPointerMove(e: PointerEvent) {
  trackModifiers(e)
  if (containerRef.value) {
    const rect = containerRef.value.getBoundingClientRect()
    cursorPos.value = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    if (hudGesture.value !== null) {
      trackBrushHud(cursorPos.value.x, cursorPos.value.y)
      return
    }
  }
  if (rotating.value && containerRef.value) {
    const rect = containerRef.value.getBoundingClientRect()
    const angle = Math.atan2(
      e.clientY - rect.top - rotatePivot.y,
      e.clientX - rect.left - rotatePivot.x,
    )
    trackRotationDirection(rotateDirection, angle)
    let theta = rotateStartTheta + (angle - rotateStartAngle)
    if (e.shiftKey) theta = Math.round(theta / ROTATE_SNAP) * ROTATE_SNAP
    editor.rotateTo(theta, rotatePivot.x, rotatePivot.y)
    return
  }
  if (panning.value) {
    editor.panBy(e.clientX - panLast.x, e.clientY - panLast.y)
    panLast = { x: e.clientX, y: e.clientY }
    return
  }
  if (layerDrag.value !== null) {
    trackLayerDrag(e)
    return
  }
  if (objectMarquee.value !== null && containerRef.value) {
    const rect = containerRef.value.getBoundingClientRect()
    objectMarquee.value.current = screenToPagePx(
      e.clientX,
      e.clientY,
      rect,
      heldView.value,
      editor.viewContentSize,
    )
    return
  }
  if (connecting.value && containerRef.value) {
    const rect = containerRef.value.getBoundingClientRect()
    // Between two clicks there is no press to hold the gesture to one piece of
    // the page, so the loose end reads through whatever is under it.
    if (e.buttons === 0) takeRegion(e.clientX, e.clientY, rect)
    onConnectMove(screenToPagePx(e.clientX, e.clientY, rect, heldView.value, editor.viewContentSize))
    return
  }
  if (editor.tool === 'whiteout') {
    whiteout.hover(pagePointOf(e))
    return
  }
  if (layerBrush.onPointerMove(e)) return
  if (selecting.value) {
    selectionTool.onPointerMove(e)
    return
  }
  // What a press would take, worked out before there is one — the same answer
  // the press itself will get, since it is the same question.
  if (!picking.value || !containerRef.value) {
    pointedLayerId.value = null
    return
  }
  const rect = containerRef.value.getBoundingClientRect()
  const pointed = explode.regionAtScreen(e.clientX, e.clientY, rect)
  pointedLayerId.value =
    pointed === null ? null : layerHitAt(explode.pageAtScreen(e.clientX, e.clientY, rect, pointed))
}

function onPointerLeave() {
  cursorPos.value = null
  guideHover.value = null
  pointedLayerId.value = null
  whiteout.hover(null)
  // The chain's loose end stays where the pointer left it rather than snapping
  // back to its source, so stepping off the canvas for the tool rail or a panel
  // does not look like the gesture broke.
  hoverTargetId.value = null
}

function onPointerUp(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement
  if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
  if (hudGesture.value !== null) {
    commitBrushHud()
    return
  }
  if (layerDrag.value !== null) {
    endLayerDrag()
    return
  }
  // Rotating and panning take the pointer for themselves, so a selection tool
  // only hears about a release that was not one of theirs.
  if (objectMarquee.value !== null) {
    sweepObjects()
    objectMarquee.value = null
    return
  }
  if (!rotating.value && !panning.value) {
    const brushEnded =
      e.type === 'pointercancel' ? layerBrush.onPointerCancel(e) : layerBrush.onPointerUp(e)
    if (!brushEnded && selecting.value) selectionTool.onPointerUp(e)
  }
  rotating.value = false
  panning.value = false
}

function onLostPointerCapture(e: PointerEvent) {
  layerBrush.onLostPointerCapture(e)
}

const ESCAPE_DOUBLE_MS = 400

useEventListener(window, 'keydown', (e) => {
  if (ui.view !== 'editor' || ui.panelOpen) return
  if (ownsKeyboard(document.activeElement)) return
  // The display's drag is held under Alt, so its way out has to be reached
  // before the guard below turns every other key off.
  if (e.key === 'Escape' && hudGesture.value !== null) {
    cancelBrushHud()
    return
  }
  if (e.key.toLowerCase() === 'r' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
    preferences.setRulersShown(!preferences.prefs.rulersShown)
    e.preventDefault()
    return
  }
  // Zoom to fit needs a way in that a painting tool cannot take from it: with
  // one up the bare digit is an opacity, so the modified one is what is always
  // the view's. It has to be read before the guard below stands every key down.
  if (e.key === '0' && (e.ctrlKey || e.metaKey) && !e.altKey) {
    if (pageReady.value) editor.fitToView()
    e.preventDefault()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  // Turning the page and moving the cursor act on the document, and are dealt
  // with there. What is left here acts on the view.
  if (e.defaultPrevented) return

  const key = e.key.toLowerCase()
  const brushMode = maskBrushModeOf(editor.tool)

  if (brushMode !== null && e.key >= '0' && e.key <= '9') {
    // The row read left to right: 1 through 9 are tenths and 0 closes it at the
    // whole, which is where every editor with an opacity has put them.
    selection.setBrushOpacity(brushMode, e.key === '0' ? 1 : Number(e.key) / 10)
  } else if (e.key === '0') {
    if (pageReady.value) editor.fitToView()
  } else if (e.code === 'Space') {
    spaceDown.value = true
    e.preventDefault()
  } else if (key === 'r') {
    rDown.value = true
  } else if (key === 't') {
    editor.setTool('text')
  } else if (key === 'v') {
    editor.setTool(e.shiftKey ? 'select-text' : 'select')
  } else if (key === 'c') {
    editor.setTool('connect')
  } else if (key === 'm') {
    // Shift on a tool key reaches the other tool behind it, as it does in
    // Photoshop, where one slot of the rail holds a pair.
    editor.setTool(e.shiftKey ? 'marquee-ellipse' : 'marquee-rect')
  } else if (key === 'l') {
    editor.setTool(e.shiftKey ? 'lasso-polygon' : 'lasso')
  } else if (key === 'w') {
    editor.setTool('wand')
  } else if (key === 'g') {
    editor.setTool('whiteout')
  } else if (key === 'b') {
    editor.setTool('brush')
  } else if (key === 'e') {
    editor.setTool('eraser')
  } else if (key === 'j' && !e.ctrlKey && !e.metaKey) {
    editor.setTool('remove')
  } else if (key === 's' && e.shiftKey) {
    editor.setTextSide(editor.textSide === 'source' ? 'translation' : 'source')
  } else if (key === 'q') {
    selection.toggleQuickMask()
  } else if (key === 'x') {
    editor.swapColors()
  } else if (key === 'd') {
    editor.resetColors()
  } else if (e.key === '[' || e.key === ']') {
    // Sizes whichever mask tool is up, and nothing otherwise: the two keep
    // their own sizes, so with neither of them up there is no one to size.
    if (brushMode !== null) selection.nudgeBrushSize(brushMode, e.key === ']' ? 1 : -1)
  } else if (e.key === 'Enter' && removal.hasPending.value) {
    e.preventDefault()
    void removal.commit()
  } else if (e.key === 'Enter' && selection.isDrawing) {
    e.preventDefault()
    selection.commitGesture()
  } else if (e.key === 'Enter' && connect.isDrawing) {
    e.preventDefault()
    connect.commit()
  } else if (e.key === 'Escape') {
    const now = performance.now()
    const isDouble = now - lastEscapeAt < ESCAPE_DOUBLE_MS
    lastEscapeAt = isDouble ? 0 : now
    if (isDouble) {
      if (pageReady.value) editor.fitToView()
    } else if (rDown.value && containerRef.value) {
      const rect = containerRef.value.getBoundingClientRect()
      editor.rotateTo(0, rect.width / 2, rect.height / 2)
    }
  }
})

// Deliberately unguarded: a key held down while the mode changed still has to
// be able to release, or the canvas is stuck in pan or rotate.
useEventListener(window, 'keyup', (e) => {
  if (e.key.toLowerCase() === 'r') rDown.value = false
  if (e.code === 'Space') spaceDown.value = false
})

/**
 * Alt and Caps Lock are read off whatever event is to hand rather than counted,
 * and they need their own listener because the canvas's other keys stand down
 * the moment a modifier is held.
 *
 * Caps Lock especially: it can be turned over while another window has the
 * keyboard, and a tally kept here would then be inverted for the rest of the
 * session with no way for a person to work out why.
 */
function trackModifiers(e: KeyboardEvent | PointerEvent): void {
  capsLock.value = e.getModifierState('CapsLock')
  altDown.value = e.altKey
  ctrlDown.value = e.ctrlKey || e.metaKey
}

useEventListener(window, 'keydown', trackModifiers)
useEventListener(window, 'pointerup', () => (holding.value = false), { capture: true })
useEventListener(window, 'pointercancel', () => (holding.value = false), { capture: true })
useEventListener(window, 'keyup', trackModifiers)
// Alt-Tab hands the window away without ever sending the release, which would
// otherwise leave the eyedropper armed for the rest of the session.
useEventListener(window, 'blur', () => {
  altDown.value = false
  ctrlDown.value = false
  holding.value = false
})

const { importImages } = useImportImage()

function imageFilesOf(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'))
}

function onImageDragOver(e: DragEvent) {
  if (!pageReady.value || !e.dataTransfer?.types.includes('Files')) return
  e.preventDefault()
  e.dataTransfer.dropEffect = 'copy'
}

function onImageDrop(e: DragEvent) {
  const files = imageFilesOf(e.dataTransfer)
  if (!pageReady.value || files.length === 0 || !containerRef.value) return
  e.preventDefault()
  const rect = containerRef.value.getBoundingClientRect()
  const region = explode.regionAtScreen(e.clientX, e.clientY, rect)
  const at = region === null ? undefined : explode.pageAtScreen(e.clientX, e.clientY, rect, region)
  void importImages(files.map((f) => ({ blob: f, name: f.name })), at).catch((err: unknown) =>
    console.error('image import failed', err),
  )
}

useEventListener(window, 'paste', (e: ClipboardEvent) => {
  if (ui.view !== 'editor' || ui.panelOpen || !pageReady.value) return
  if (ownsKeyboard(document.activeElement)) return
  const files = imageFilesOf(e.clipboardData)
  if (files.length === 0) return
  e.preventDefault()
  void importImages(files.map((f) => ({ blob: f, name: null }))).catch((err: unknown) =>
    console.error('image import failed', err),
  )
})
</script>

<style scoped>
/* A mark on the interface over the page, so its width is held to screen pixels. */
.foretell-frame {
  fill: none;
  stroke: #e8830c;
  stroke-width: 3;
  vector-effect: non-scaling-stroke;
}
.foretell-line {
  stroke: #e8830c;
  stroke-width: 2.5;
  stroke-dasharray: 7 4;
  vector-effect: non-scaling-stroke;
}
.page-checker {
  background: repeating-conic-gradient(#ffffff 0 25%, #cccccc 0 50%) 0 0 /
    calc(var(--px) * 16px) calc(var(--px) * 16px);
}

/*
 * Pinned to the insertion point on the page: a real control, holding the real
 * words and the real caret, sized down to a sliver. What the reader sees is
 * the engine's own drawing; this is only what the platform's input needs to
 * exist and to be somewhere.
 *
 * Not hidden, faint. A control that is `visibility: hidden`, `display: none`
 * or fully transparent stops being an IME target in some environments, and
 * being one is its entire job.
 */
.canvas-input {
  position: fixed;
  z-index: 50;
  field-sizing: fixed;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  resize: none;
  overflow: hidden;
  white-space: pre;
  opacity: 0.01;
  pointer-events: none;
}
.canvas-input:focus {
  outline: none;
}

/*
 * A white glow under every stroke, so a line reads over black ink and over
 * white paper without either having to be sampled — the same trick the brush
 * ring uses, and the reason none of these can go unseen against the page.
 */
.reading-line {
  filter: drop-shadow(0 0 1px rgb(255 255 255 / 0.9))
    drop-shadow(0 0 2px rgb(255 255 255 / 0.7));
}
/* `--line` is in page pixels, set where the page's size is known. */
.reading-line path {
  fill: none;
  stroke-width: var(--line);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.reading-joint path {
  stroke: var(--muted-foreground);
}
.reading-line-chosen path {
  stroke: var(--foreground) !important;
  stroke-width: calc(var(--line) * 1.5);
}
.reading-line-preview path {
  stroke: var(--primary);
}
.reading-line-preview path:first-child {
  stroke-dasharray: calc(var(--line) * 2.7) calc(var(--line) * 1.7);
}
/* Refused before the click rather than reported after it. */
.reading-line-refused path {
  stroke: var(--destructive);
  stroke-dasharray: var(--line) calc(var(--line) * 2);
}

/*
 * A black ring under a white halo, so it reads on a white page and on the dark
 * gutter around it without either colour having to be sampled.
 */
.brush-ring {
  border: 1px solid rgb(0 0 0 / 0.9);
  box-shadow: 0 0 0 1px rgb(255 255 255 / 0.6);
}

/*
 * CSS has no rotate keyword, so these are lucide's redo and undo arcs. An arc
 * is used rather than a full circle because a ring reads the same whichever
 * way it turns, while the arc's silhouette states a direction on sight. Each
 * is stroked twice, a white halo under black, so it survives both a white page
 * and the dark gutter around it.
 */
.cursor-rotate-cw {
  cursor:
    url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'%3e%3cg stroke='white' stroke-width='5'%3e%3cpath d='M21 7v6h-6'/%3e%3cpath d='M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7'/%3e%3c/g%3e%3cg stroke='black' stroke-width='2'%3e%3cpath d='M21 7v6h-6'/%3e%3cpath d='M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7'/%3e%3c/g%3e%3c/svg%3e")
      14 14,
    grab;
}
.cursor-rotate-ccw {
  cursor:
    url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'%3e%3cg stroke='white' stroke-width='5'%3e%3cpath d='M3 7v6h6'/%3e%3cpath d='M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13'/%3e%3c/g%3e%3cg stroke='black' stroke-width='2'%3e%3cpath d='M3 7v6h6'/%3e%3cpath d='M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13'/%3e%3c/g%3e%3c/svg%3e")
      14 14,
    grab;
}
/* Over every frame under the pointer too: a guide is picked up before what lies beneath it. */
.guide-cursor-across,
.guide-cursor-across :deep(*) {
  cursor: col-resize !important;
}
.guide-cursor-down,
.guide-cursor-down :deep(*) {
  cursor: row-resize !important;
}
</style>
