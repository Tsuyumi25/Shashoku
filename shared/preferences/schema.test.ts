import { describe, expect, it } from "vitest";
import { DEFAULT_STROKE } from "../effects/types";
import { DEFAULT_TEXT_STYLE } from "../text-style/types";
import { parsePreferences, serializePreferences } from "./schema";
import {
  MIN_UNDO_PIXEL_BYTES,
  MIN_UNDO_PIXEL_STEPS,
  defaultPreferences,
} from "./types";

describe("the family a style that names none is drawn in", () => {
  it("comes back with what was written", () => {
    const prefs = defaultPreferences();
    prefs.defaultFontFamily = "Noto Sans CJK JP";
    expect(parsePreferences(serializePreferences(prefs)).defaultFontFamily).toBe(
      "Noto Sans CJK JP",
    );
  });

  it("takes nothing from a file that says nothing about it", () => {
    expect(parsePreferences("{}").defaultFontFamily).toBe("");
  });

  /**
   * ⭐ Including one this machine has never heard of. The catalogue picks for
   * itself when it cannot find the name, and a name that means nothing here may
   * be exactly right on the machine this file came from.
   */
  it("keeps a family the machine reading the file may not have", () => {
    expect(parsePreferences('{"defaultFontFamily":"ヒラギノ角ゴ"}').defaultFontFamily).toBe(
      "ヒラギノ角ゴ",
    );
  });

  it("ignores a value that is not a string", () => {
    expect(parsePreferences('{"defaultFontFamily":42}').defaultFontFamily).toBe("");
  });
});

describe("how far pixel history reaches", () => {
  it("comes back with what was written", () => {
    const prefs = defaultPreferences();
    prefs.undoPixelSteps = 25;
    prefs.undoPixelBytes = 64 * 1024 * 1024;

    const back = parsePreferences(serializePreferences(prefs));

    expect(back.undoPixelSteps).toBe(25);
    expect(back.undoPixelBytes).toBe(64 * 1024 * 1024);
  });

  it("takes the defaults from a file that says nothing about it", () => {
    const back = parsePreferences("{}");
    expect(back.undoPixelSteps).toBe(defaultPreferences().undoPixelSteps);
    expect(back.undoPixelBytes).toBe(defaultPreferences().undoPixelBytes);
  });

  /**
   * A ceiling of zero is the one setting that would break undo outright — the
   * floor would be the only thing keeping any history at all. Floored rather
   * than refused, because preferences must never be the reason something does
   * not work.
   */
  it("will not be set low enough to hold nothing", () => {
    const back = parsePreferences(
      JSON.stringify({ undoPixelSteps: 0, undoPixelBytes: 1 }),
    );
    expect(back.undoPixelSteps).toBe(MIN_UNDO_PIXEL_STEPS);
    expect(back.undoPixelBytes).toBe(MIN_UNDO_PIXEL_BYTES);
  });

  // Nothing caps the top: somebody with the memory to spend may spend it.
  it("takes a ceiling as large as anyone cares to name", () => {
    const huge = 8 * 1024 * 1024 * 1024;
    expect(parsePreferences(JSON.stringify({ undoPixelBytes: huge })).undoPixelBytes).toBe(huge);
  });

  it("ignores a value that is not a number", () => {
    const back = parsePreferences(
      JSON.stringify({ undoPixelSteps: "lots", undoPixelBytes: null }),
    );
    expect(back.undoPixelSteps).toBe(defaultPreferences().undoPixelSteps);
    expect(back.undoPixelBytes).toBe(defaultPreferences().undoPixelBytes);
  });
});

describe("breaks in the font sample", () => {
  it("reads an escaped break written by the single-line field as a real one", () => {
    const back = parsePreferences(JSON.stringify({ fontSampleText: "上一句\\n下一句" }));
    expect(back.fontSampleText).toBe("上一句\n下一句");
  });

  // The old field could not hold a real break, so one is proof the sample has
  // been saved since — and a sample saved since is never a candidate again.
  it("leaves a sample holding a real break alone", () => {
    const kept = "上一句\n下一句\\n";
    expect(parsePreferences(JSON.stringify({ fontSampleText: kept })).fontSampleText).toBe(kept);
  });

  it("survives a round trip once converted", () => {
    const once = parsePreferences(JSON.stringify({ fontSampleText: "上一句\\n下一句" }));
    const twice = parsePreferences(serializePreferences(once));
    expect(twice.fontSampleText).toBe(once.fontSampleText);
  });
});

describe("how this machine reads a page", () => {
  it("round trips the run's own settings", () => {
    const prefs = defaultPreferences();
    prefs.ocr = { device: "gpu", onomatopoeia: false };

    expect(parsePreferences(serializePreferences(prefs)).ocr).toEqual(prefs.ocr);
  });

  /**
   * ⚠️ A file written when this was a device per model opens on the defaults.
   * There is nothing in one to carry over: what it held was which device each
   * model ran on, and the run no longer offers that choice — a machine with a
   * card runs the whole trip on it.
   */
  it("opens a file that kept a device per model on the defaults", () => {
    const older = JSON.stringify({
      ocr: { "manga-ocr": { device: "gpu" }, "ppocr-v6": { device: "cpu" } },
      ocrOnomatopoeia: false,
    });

    expect(parsePreferences(older).ocr).toEqual(defaultPreferences().ocr);
  });

  it("keeps the half of it that was written and defaults the rest", () => {
    const half = JSON.stringify({ ocr: { onomatopoeia: false } });
    expect(parsePreferences(half).ocr).toEqual({ device: "cpu", onomatopoeia: false });
  });
});

describe("how the 修圖 toggle writes", () => {
  it("round trips, keeping opacities inside 0 to 1 and defaulting what is missing", () => {
    const prefs = defaultPreferences();
    prefs.retouchOpacity = { low: 0.25, high: 0.9, mode: "hold", wholeBook: true, undoable: true };
    expect(parsePreferences(serializePreferences(prefs)).retouchOpacity).toEqual(prefs.retouchOpacity);

    const off = JSON.stringify({ retouchOpacity: { low: -1, high: 7, mode: "tap", undoable: true } });
    expect(parsePreferences(off).retouchOpacity).toEqual({ low: 0, high: 1, mode: "toggle", wholeBook: false, undoable: true });
  });
});

describe("the materials kept for every book", () => {
  it("come back as collected, and one that no longer reads is dropped without the rest", () => {
    const prefs = defaultPreferences();
    prefs.globalMaterials = [
      { id: "a", code: "ドン", style: { ...DEFAULT_TEXT_STYLE, fontSizePx: 64, color: "#ff0000" }, effects: [{ ...DEFAULT_STROKE, width: 5 }] },
      { id: "b", code: "はぁ", style: { ...DEFAULT_TEXT_STYLE }, effects: [] },
    ];
    expect(parsePreferences(serializePreferences(prefs)).globalMaterials).toEqual(prefs.globalMaterials);

    const written = JSON.parse(serializePreferences(prefs));
    written.globalMaterials[0].style = "not a style";
    expect(parsePreferences(JSON.stringify(written)).globalMaterials.map((m) => m.id)).toEqual(["b"]);
  });
});

describe("the projects opened lately", () => {
  it("comes back in the order it was written, most recent first", () => {
    const prefs = defaultPreferences();
    prefs.recentProjects = ["/b/最新", "/a/older"];
    expect(parsePreferences(serializePreferences(prefs)).recentProjects).toEqual([
      "/b/最新",
      "/a/older",
    ]);
  });

  it("drops what is not a path", () => {
    const raw = JSON.stringify({ recentProjects: ["/a", 3, "", null] });
    expect(parsePreferences(raw).recentProjects).toEqual(["/a"]);
  });
});

describe("the 收藏夾", () => {
  it("comes back with its members and their ids", () => {
    const prefs = defaultPreferences();
    prefs.favorites = [
      { id: "f1", name: "本週", members: [{ path: "/w/a", projectId: "A" }, { path: "/w/b", projectId: null }] },
    ];
    expect(parsePreferences(serializePreferences(prefs)).favorites).toEqual(prefs.favorites);
  });

  it("drops a member that names no path and a list with no id", () => {
    const raw = JSON.stringify({
      favorites: [
        { id: "f1", name: "本週", members: [{ path: "/w/a" }, { path: "" }, 3] },
        { name: "no id", members: [] },
      ],
    });
    expect(parsePreferences(raw).favorites).toEqual([
      { id: "f1", name: "本週", members: [{ path: "/w/a", projectId: null }] },
    ]);
  });
});

describe("how big the font picker's boxes are", () => {
  it("comes back with what was written", () => {
    const prefs = defaultPreferences();
    prefs.fontPickerBoxPx = 180;
    expect(parsePreferences(serializePreferences(prefs)).fontPickerBoxPx).toBe(180);
  });

  /** The old field was a text size; read as a box it would be a box far too small. */
  it("opens a file that only knew the old text size on the default", () => {
    const older = JSON.stringify({ fontSamplePx: 24 });
    expect(parsePreferences(older).fontPickerBoxPx).toBe(defaultPreferences().fontPickerBoxPx);
  });
});

describe("font groups", () => {
  it("come back with what was written, in order", () => {
    const prefs = defaultPreferences();
    prefs.fontGroups = [
      { id: "a", name: "對白", families: ["Noto Sans CJK JP", "源樣黑體"] },
      { id: "b", name: "音效", families: [] },
    ];
    expect(parsePreferences(serializePreferences(prefs)).fontGroups).toEqual(prefs.fontGroups);
  });

  it("drop a group that is malformed or reuses an id", () => {
    const raw = JSON.stringify({
      fontGroups: [
        { id: "a", name: "對白", families: [] },
        { id: "a", name: "重複", families: [] },
        { id: "", name: "沒有 id", families: [] },
        { id: "c", families: [] },
        { id: "d", name: "沒有清單" },
        "not a group",
      ],
    });
    expect(parsePreferences(raw).fontGroups).toEqual([{ id: "a", name: "對白", families: [] }]);
  });

  it("never read two alike: a repeated name opens numbered", () => {
    const raw = JSON.stringify({
      fontGroups: [
        { id: "a", name: "對白", families: [] },
        { id: "b", name: "對白", families: [] },
        { id: "c", name: "對白 2", families: [] },
      ],
    });
    expect(parsePreferences(raw).fontGroups.map((g) => g.name)).toEqual(["對白", "對白 2", "對白 2 2"]);
  });

  it("give a group with a blank name one to be picked by", () => {
    const raw = JSON.stringify({ fontGroups: [{ id: "a", name: "  ", families: ["X"] }] });
    expect(parsePreferences(raw).fontGroups).toEqual([{ id: "a", name: "未命名群組", families: ["X"] }]);
  });

  it("keep a family once however often the file lists it", () => {
    const raw = JSON.stringify({
      fontGroups: [{ id: "a", name: "對白", families: ["X", "Y", "X", 3, ""] }],
    });
    expect(parsePreferences(raw).fontGroups[0]!.families).toEqual(["X", "Y"]);
  });
});


describe("the floating effects panel", () => {
  it("comes back open or shut, where it was left", () => {
    for (const open of [true, false]) {
      const prefs = defaultPreferences();
      prefs.effectsPanel = { open, x: 812, y: 140 };
      expect(parsePreferences(serializePreferences(prefs)).effectsPanel).toEqual({ open, x: 812, y: 140 });
    }
  });

  it("is unplaced in a file that never mentioned it, or mentioned it badly", () => {
    expect(parsePreferences("{}").effectsPanel).toBeNull();
    expect(parsePreferences(JSON.stringify({ effectsPanel: { open: true, x: "left", y: 0 } })).effectsPanel).toBeNull();
  });
});

describe("the dock columns' widths", () => {
  it("come back as dragged", () => {
    const prefs = defaultPreferences();
    prefs.columnWidths = { left: 460, "translate.list": 312 };
    expect(parsePreferences(serializePreferences(prefs)).columnWidths).toEqual({ left: 460, "translate.list": 312 });
  });

  it("drop a width that could not lay a column out, keeping the rest", () => {
    const raw = JSON.stringify({ columnWidths: { left: 300, a: -5, b: 0, c: "wide", d: null } });
    expect(parsePreferences(raw).columnWidths).toEqual({ left: 300 });
  });
});
