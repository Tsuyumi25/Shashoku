import type { StrokePosition } from "../effects/types";
import type { TextAlign } from "../text-style/types";

/**
 * The renderer-facing shape of the native engine. It is not an IPC surface:
 * preload requires the addon and hands it over through contextBridge, so every
 * call is synchronous and lands in the same process as the renderer.
 *
 * Byte arrays are declared as Uint8Array rather than Buffer on purpose — the
 * addon hands back a Buffer, but contextBridge structured-clones it and the
 * renderer only ever sees a plain Uint8Array.
 *
 * Every argument has to be a plain value for the same reason. A reactive object
 * or array from a Vue store is a Proxy, which structured clone refuses, and the
 * only thing said about it is "An object could not be cloned" — no argument
 * name, no type. Copy at the call site.
 */

export interface EngineFontSource {
  /**
   * Font file on disk. The engine maps it instead of reading it, so the bytes
   * never enter the JS heap. Preferred whenever a path exists.
   */
  path?: string;
  /**
   * Raw SFNT bytes, for faces whose only handle is the Local Font Access API
   * and which therefore expose no path we can open.
   */
  bytes?: Uint8Array;
  /** Face within a .ttc / .otc collection. Defaults to 0. */
  faceIndex?: number;
  /**
   * Picks the face out of a collection by name, overriding faceIndex when it
   * matches. Required for system faces: asking one for its bytes yields the
   * whole .ttc it lives in, whose face 0 is rarely the face requested.
   */
  postscriptName?: string;
}

/**
 * No join or cap. The band is grown from the filled shape rather than swept
 * along its outline, so every corner it turns is round by construction — the
 * same reason a Photoshop layer-style stroke offers neither.
 */
export interface EngineStrokeSpec {
  /** Total stroke thickness in pixels, following the Photoshop convention. */
  width: number;
  /** "#RRGGBB" or "#RRGGBBAA". */
  color: string;
  /** Defaults to "outside". */
  position?: StrokePosition;
}

/**
 * One stretch of a text object set differently from the object's own style.
 *
 * `start` / `end` are UTF-8 byte offsets into the whole text, newlines
 * included, so a span may cross a line break — the engine cuts it at the
 * break. Sorted and non-overlapping. Everything no span covers keeps the
 * call's own size, fill and weight, and a call that passes none renders
 * exactly as it did before spans existed.
 *
 * Bytes rather than UTF-16 units because that is what the shaper keys its
 * clusters by, and the cluster rects a render reports are already in them —
 * converting here would leave the two halves of the same answer in different
 * units.
 */
export interface EngineSpan {
  start: number;
  end: number;
  sizePx: number;
  /** "#RRGGBB" or "#RRGGBBAA". */
  color: string;
  /** Moves the fill's own edge, in pixels, positive outward. */
  weightPx: number;
  /** 縱中橫. Vertical text only; horizontal text ignores it. */
  upright: boolean;
}

/**
 * Where one cluster of the input string landed, in the unrotated space the
 * text was laid out in.
 *
 * Not bitmap coordinates once an object carries an angle: layout accumulates
 * these before the outline is turned, so they describe the run standing
 * upright however the bitmap around them ended up. That is the useful frame —
 * they answer where a caret goes and which character a click hit, both of
 * which are questions in the object's own axes — and the caller that supplied
 * the angle is the one that can turn an answer back.
 */
export interface EngineClusterRect {
  /** Byte offset of the cluster's first character in the input string. */
  cluster: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The frame a render call would come back in, without the pixels. Costs
 * shaping and outlining only — a fraction of a percent of rendering — so a
 * caller sizing a frame need not paint a bitmap it will never draw.
 */
export interface EngineMeasure {
  width: number;
  height: number;
  /**
   * Horizontal: distance from the top edge to the baseline.
   * Vertical:   distance from the left edge to the column center X.
   */
  baseline: number;
  /** Position of every cluster, as the render call would report it. */
  clusters: EngineClusterRect[];
}

export interface EngineBitmap {
  width: number;
  height: number;
  /**
   * Horizontal: distance from the top edge to the baseline.
   * Vertical:   distance from the left edge to the column center X.
   */
  baseline: number;
  /** RGBA bytes, length = width * height * 4. */
  rgba: Uint8Array;
  /**
   * Position of every cluster. Shaping breaks the one-to-one match between
   * characters and glyphs, so these are keyed by byte offset rather than by
   * index — which is also what makes them line up with uncoveredClusters().
   */
  clusters: EngineClusterRect[];
  /**
   * The fill's own share of every pixel, laid out like `rgba`, when the call
   * passed `withFill`. The whole bitmap less this one, in premultiplied terms,
   * is the strokes alone.
   */
  fill?: Uint8Array | null;
}

/** One face of one font file, as found on disk. */
export interface EngineFaceInfo {
  /**
   * Locale-independent family name. This is the identity a project file
   * stores, so it must not follow whoever happens to be reading.
   */
  family: string;
  /** Same family in the reader's language when the font carries one. */
  displayName: string;
  style: string;
  postscriptName: string;
  path: string;
  faceIndex: number;
  /** usWeightClass, nominally 1–1000 with 400 as regular. */
  weight: number;
  /** Width as a percentage of normal, 100 being normal. */
  width: number;
  /** Degrees away from upright; 0 is upright, italic and oblique are not. */
  slant: number;
}

export interface EngineEncodeInput {
  /** Bit depth is folded in: "png" | "png-8" | "jpeg" | "webp". */
  format: string;
  /** "color" | "grayscale" | "bilevel". Bilevel is PNG only. */
  colorMode: string;
  /**
   * Ceiling in bytes. Honoured only by the formats with something to turn
   * towards it — JPEG's quality, PNG-8's palette size. Nothing throws when the
   * ceiling cannot be met: the smallest attempt comes back and the caller,
   * which knows which page this was, decides what that means.
   */
  maxBytes?: number;
  /** Where a JPEG quality search starts, 1..=100. Defaults to 90. */
  quality?: number;
}

/** A rectangle in page pixels. */
export interface EngineLayerFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A layer's pixels over part of itself, and where its frame stands.
 *
 * What a write hands back, minus the way to take it back. Split out because
 * putting these pixels onto the renderer's copy of a layer is a different job
 * from filing the record that undoes them, and only one of those needs a
 * journal to name — the narrower type is what says so.
 */
export interface EngineLayerPixels {
  /**
   * The layer's frame. A write reaching past an edge moves it, and the manifest
   * has to be told.
   */
  frame: EngineLayerFrame;
  /**
   * The part of the page `rgba` describes. Equal to `frame` whenever the frame
   * moved, because a picture of the old size has nowhere to put a patch of the
   * new one — which is what keeps the caller to one paste path.
   */
  changed: EngineLayerFrame;
  /** Straight RGBA of `changed`, row-major. */
  rgba: Uint8Array;
}

/** What a write to a held layer left behind. */
export interface EngineLayerPatch extends EngineLayerPixels {
  /**
   * What to name when asking for this write to be taken back. Empty on a patch
   * that came from applying a record, since applying it again is what puts it
   * back and the caller already knows which record it asked for.
   */
  journal: string;
}

/**
 * Which page the selection is on, how big that page is, and where its edges
 * are.
 *
 * One shape rather than three calls, because a caller that has any of them
 * wants all of them: they change together, and asking separately is three
 * chances to act on a half-updated answer.
 */
export interface EngineMaskState {
  /**
   * Absent when nothing is selected anywhere.
   *
   * Optional rather than nullable because that is what the addon really
   * answers: napi leaves a `None` field off the object rather than setting it
   * to null, and saying otherwise here would be a contract nothing keeps.
   */
  page?: string;
  width: number;
  height: number;
  /** The tight box of everything selected. Absent when nothing is selected. */
  bounds?: EngineLayerFrame;
}

export interface ShashokuEngineApi {
  version(): string;
  /**
   * Every face under `dirs`, or under the platform's font directories when
   * omitted. `locales` orders the languages a display name is preferred in.
   *
   * The one asynchronous call on this surface: opening a thousand font files
   * belongs off the JavaScript thread.
   */
  listFonts(dirs?: string[], locales?: string[]): Promise<EngineFaceInfo[]>;
  /**
   * Byte offsets of the characters this face has no glyph for; empty means it
   * can draw the whole string. cmap lookups only — no shaping, no raster.
   */
  uncoveredClusters(font: EngineFontSource, text: string): number[];
  /**
   * `phaseX` / `phaseY` move the run inside its bitmap, in bitmap pixels,
   * before any coverage is computed. Hand over the fraction of the position
   * being drawn at and blit at its floor: the fraction then arrives as ink
   * rather than as a resample by whatever filter the surface happens to use.
   *
   * Real numbers, not steps. Rounding them to keep a bitmap cache finite is the
   * caller's constant to choose, and rounding both to zero is a rendering
   * strategy — the crisp horizontals a snapped baseline buys — rather than the
   * absence of one.
   *
   * The bitmap's size does not follow, so a phase past the blank margin around
   * the run is clipped. Anything under a pixel always fits.
   *
   * `rotation` turns the outline before any coverage is computed, in radians,
   * clockwise as the page's own axes run. Turning a finished bitmap instead
   * would resample antialiasing that is already baked in, which softens every
   * stem and cannot be filtered back; done here there is nothing to undo. The
   * bitmap grows to the rectangle that encloses the turned layout box, so an
   * angle changes the size that comes back — measure at zero to learn what the
   * object's own size is.
   *
   * `align` places a line short of the longest one inside the block, along the
   * direction the text runs. It cannot change the size that comes back: the
   * block is as wide as its longest line and that line has no slack to spend.
   *
   * `strokes` apply in order, each measured off what the ones before it left
   * showing — the way a stroke on a folder is measured off what it holds — and
   * the first off the glyph itself, whatever the fill's alpha. So an outside
   * stroke around a hollow letter's stroke runs along both of its sides. Every
   * coat replaces what it lands on: one with less than full alpha shows the
   * page through, and an inside or centre one with none takes that much away.
   *
   * `spans` set stretches of the text differently from the call's own style.
   * A line is as tall as the tallest thing set in it and a column as wide as
   * the widest, so a span can change the size that comes back.
   *
   * `scaleX` / `scaleY` multiply every glyph's outline about its own origin,
   * as fractions of the nominal size — the Character panel's horizontal and
   * vertical scale. Advances follow the glyphs they belong to, so a scaled run
   * is still a run of text with its own frame and its own carets rather than a
   * squashed picture of one. Absent is one, which changes nothing.
   *
   * `leading` is how far apart lines sit, baseline to baseline, or columns
   * sit, centre to centre, as a multiple of the largest size in the line —
   * Photoshop's leading. Absent is 1.2.
   *
   * `withFill` also hands back the fill's own share of each pixel as `fill`,
   * from the same pass, the strokes still measured as though it were there.
   */
  renderText(
    font: EngineFontSource,
    text: string,
    sizePx: number,
    padding?: number,
    rotation?: number,
    fillColor?: string,
    strokes?: EngineStrokeSpec[],
    phaseX?: number,
    phaseY?: number,
    align?: TextAlign,
    weightPx?: number,
    spans?: EngineSpan[],
    scaleX?: number,
    scaleY?: number,
    leading?: number,
    withFill?: boolean,
  ): EngineBitmap;
  renderVertical(
    font: EngineFontSource,
    text: string,
    sizePx: number,
    padding?: number,
    rotation?: number,
    fillColor?: string,
    strokes?: EngineStrokeSpec[],
    phaseX?: number,
    phaseY?: number,
    align?: TextAlign,
    weightPx?: number,
    spans?: EngineSpan[],
    scaleX?: number,
    scaleY?: number,
    leading?: number,
    withFill?: boolean,
  ): EngineBitmap;
  /**
   * The render call stopped where painting would start. Takes only the
   * arguments that shape the frame — colours, stroke and weight cannot move
   * it, though the padding sized for them can, and that stays the caller's to
   * pass. Spans are not a colour: they carry sizes, so they shape the frame
   * and belong here.
   */
  measureText(
    font: EngineFontSource,
    text: string,
    sizePx: number,
    padding?: number,
    rotation?: number,
    phaseX?: number,
    phaseY?: number,
    align?: TextAlign,
    spans?: EngineSpan[],
    scaleX?: number,
    scaleY?: number,
    leading?: number,
  ): EngineMeasure;
  measureVertical(
    font: EngineFontSource,
    text: string,
    sizePx: number,
    padding?: number,
    rotation?: number,
    phaseX?: number,
    phaseY?: number,
    align?: TextAlign,
    spans?: EngineSpan[],
    scaleX?: number,
    scaleY?: number,
    leading?: number,
  ): EngineMeasure;
  /**
   * One box with an X through it per character — what there is to draw when
   * the family a text object names is not on this machine.
   *
   * Takes no font because there is none to take. It is the same shape OpenType
   * recommends for a face's own .notdef, which is deliberate: the two are the
   * same admission at different scopes, and a reader who knows one reads the
   * other.
   *
   * Takes the text, though, because the characters and the line breaks are
   * still known — breaks are stored, not measured — and they are what the grid
   * is shaped by. The grid is square and uniform on the em: every advance
   * would be a guess without a face, so this says how much text is here and
   * not how it will set.
   *
   * Distinct from a face that lacks a character. That case still renders
   * through `renderText`, marking the offsets `uncoveredClusters` reports, and
   * is a property of a chosen font rather than of the machine (see ADR 0001).
   */
  renderNotdef(
    text: string,
    sizePx: number,
    padding?: number,
    vertical?: boolean,
    rotation?: number,
    fillColor?: string,
    strokes?: EngineStrokeSpec[],
    phaseX?: number,
    phaseY?: number,
    align?: TextAlign,
    weightPx?: number,
    withFill?: boolean,
  ): EngineBitmap;
  measureNotdef(
    text: string,
    sizePx: number,
    padding?: number,
    vertical?: boolean,
    rotation?: number,
    phaseX?: number,
    phaseY?: number,
    align?: TextAlign,
  ): EngineMeasure;
  /**
   * A composited page as file bytes. Takes straight RGBA because the
   * compositing happens on a canvas in the renderer — what this writes is what
   * the application just drew, so it has nothing to decode.
   */
  encodeImage(
    rgba: Uint8Array,
    width: number,
    height: number,
    input: EngineEncodeInput,
  ): Uint8Array;

  /**
   * A picture with a node's effects composed onto it, straight RGBA in and out.
   *
   * Takes the pixels rather than a layer id: what a node looks like with its
   * effects on is a question about a picture, not about anything the engine is
   * holding. A text object's stroke comes back through `renderText` for the same
   * reason — both are one band read off one distance field, so a layer's stroke
   * and a letter's are the same effect rather than two that happen to agree.
   *
   * Applied in list order, each grown from what the ones before it left.
   *
   * ⚠️ The caller sizes the region, and a band reaches past the content it grew
   * from — a region no wider than the content clips its own stroke. Leave a
   * margin of the widest stroke plus a pixel for its own soft edge.
   */
  strokeLayer(
    rgba: Uint8Array,
    width: number,
    height: number,
    strokes: readonly EngineStrokeSpec[],
  ): Uint8Array;

  /**
   * Hands a layer's whole pixels over, once, on its first edit.
   *
   * Whole rather than lazily and once rather than per region: the crossing is
   * about 40 ms for a full-page layer against three orders of magnitude of
   * headroom, and it buys the guarantee that the engine and the renderer never
   * hold two answers to what a layer contains. Whether the engine has taken a
   * layer over is then a moment, not something to be inferred from what
   * happened earlier.
   */
  rasterTake(id: string, rgba: Uint8Array, frame: EngineLayerFrame): void;
  rasterHolds(id: string): boolean;
  /**
   * Lets a layer go, along with every journal that speaks for it — a record
   * of pixels nobody holds any more cannot be applied to anything. Names what
   * it dropped, so the caller can cut its own undo stack at the same point,
   * the way {@link rasterTrimHistory} already does.
   */
  rasterRelease(id: string): string[];
  /** Lets go of every held layer. Turning the page. Names what it dropped. */
  rasterReleaseAll(): string[];
  /**
   * Fills the covered part of `mask` with `color` on a held layer, in one
   * transaction against its tiles.
   *
   * `mask` is A8 coverage over `maskFrame` in page pixels; `color` is
   * "#RRGGBB" or "#RRGGBBAA". Null when the coverage is empty or the colour
   * fully transparent — a write that changes nothing is not a step worth being
   * able to take back.
   *
   * `alphaLocked` is the layer's own switch: paint lands only where there is
   * already coverage, and the alpha it lands on is left where it was.
   */
  rasterFill(
    id: string,
    mask: Uint8Array,
    maskFrame: EngineLayerFrame,
    color: string,
    alphaLocked: boolean,
  ): EngineLayerPatch | null;
  /**
   * Lays ready-made pixels onto the covered part of `mask` on a held layer, in
   * one transaction against its tiles.
   *
   * `rgba` is straight RGBA over `maskFrame`, row by row — the same rectangle
   * the mask describes, so a pixel and its coverage are found the same way.
   * What a fill does with one colour this does with a picture, and the mask
   * still decides the shape: handing over a whole tile of model output writes
   * only the part that was selected, and a feathered edge arrives as alpha
   * rather than as a darker colour. Null when the coverage is empty.
   */
  rasterPaste(
    id: string,
    rgba: Uint8Array,
    mask: Uint8Array,
    maskFrame: EngineLayerFrame,
    alphaLocked: boolean,
  ): EngineLayerPatch | null;
  /**
   * Takes the covered part of `mask` out of a held layer, in one transaction
   * against its tiles.
   *
   * The same machinery as a fill with one operator swapped, and always all the
   * way through: an eraser that stopped at the layer below would be a second
   * kind of transparency, and there is only one. Null when the coverage is
   * empty.
   */
  rasterErase(
    id: string,
    mask: Uint8Array,
    maskFrame: EngineLayerFrame,
  ): EngineLayerPatch | null;
  /**
   * A held layer's own pixels over a rectangle of the page, straight RGBA, row
   * by row. Ground the layer does not cover reads as transparent, so a
   * rectangle reaching past its frame is answered rather than refused. A
   * rectangle no machine could hold is refused.
   *
   * The renderer keeps its own copy of every held layer and draws from that, so
   * nothing in the app reaches for this — what it is for is asking the engine
   * what it actually holds, which is what the tests assert against. A store
   * that can be written to and not read from is a store nothing can check.
   */
  rasterRead(id: string, region: EngineLayerFrame): Uint8Array;
  /**
   * Swaps a record against its layer. Undo and redo are this same call, because
   * swapping is its own inverse. Null when the record or its layer has been let
   * go.
   */
  rasterApplyJournal(journal: string): EngineLayerPatch | null;
  /** Forgets a record — what history falling off the bottom means. */
  rasterDropJournal(journal: string): void;
  /**
   * What pixel history is holding in memory right now.
   *
   * Asked here rather than worked out from the undo stack: a block shared
   * between records looks like two from outside and is one from inside, and only
   * inside can count it right. A select-all mask is tens of thousands of
   * coordinates pointing at one block, and a caller adding up its own commands
   * would report hundreds of megabytes for four kilobytes.
   */
  rasterHistoryBytes(): number;
  /**
   * Drops the oldest records until history is under `ceiling` bytes, keeping at
   * least `floor` of them whatever they weigh, and names what it dropped.
   *
   * Call before a write, never after — building the new record first and
   * pruning afterwards is how a stack peaks at its ceiling plus a whole canvas.
   * Everything named is gone, so an undo stack has to drop those steps and
   * everything under them: history is linear, and a step whose pixels are gone
   * cannot be reached past.
   */
  rasterTrimHistory(floor: number, ceiling: number): string[];

  /**
   * The selection, held on the same grid the pixels are — one byte a pixel
   * instead of four, and the same growth, origin and copy-on-write.
   *
   * Its identity is unchanged by that: it is editor state, it dies with the
   * project, it is not in the manifest and it is not on the layer tree. What
   * changes is the bill. A full-page mask at the largest page is 139 MB, and
   * selecting all or inverting has the whole page as its changed region, so two
   * of those in history is 278 MB for one command; as tiles it is tens of
   * thousands of pointers at a single four-kilobyte block.
   *
   * Every mutation hands back the name of a record that puts the selection
   * back — page, size, edges and coverage together — so undoing across a page
   * change is the same step as undoing a marquee.
   */
  maskState(): EngineMaskState;
  /**
   * The selection's own bytes over a rectangle, row by row, one per pixel. Zero
   * where nothing is selected, and zero outside the page.
   */
  maskRead(region: EngineLayerFrame): Uint8Array;
  /** Starts an empty selection for a page, putting away whatever was held. */
  maskHold(page: string, width: number, height: number): string;
  maskDeselect(): string;
  /**
   * Writes coverage over a region and works out where the edges are now.
   * `bytes` is one per pixel of `region`, row by row; the part of the region
   * outside the page is dropped.
   */
  maskWrite(region: EngineLayerFrame, bytes: Uint8Array): string;
  maskSelectAll(): string;
  maskInvert(): string;
  /**
   * The selection grown outward by `pixels`, on the same distance field a
   * layer-style stroke is built on — the offset is a real distance, so a corner
   * comes out round rather than notched at 45° the way Photoshop's own Expand
   * leaves it, and a feathered rim grows out of where its coverage says it is.
   *
   * Null when nothing is selected. Throws for an offset that is not a positive
   * finite number.
   */
  maskGrow(pixels: number): string | null;
  /** Swaps a record against the selection. Undo and redo are this same call. */
  maskApplyJournal(journal: string): void;
  maskDropJournal(journal: string): void;
  /**
   * Folds a later record into an earlier one and forgets the later.
   *
   * A brush stroke is one step however many segments it is made of, so its
   * segments write one after another and their records collapse into the
   * first — without which a stroke of two hundred segments would hold two
   * hundred copies of every tile it crossed.
   */
  maskAbsorbJournal(into: string, later: string): void;
  /** What the selection and its records hold, counting a shared block once. */
  maskBytesHeld(): number;
  /** Everything forgotten — a selection belongs to the project that made it. */
  maskReset(): void;
}
