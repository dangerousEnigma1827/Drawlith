import { describe, expect, it } from "vitest";
import { clean, DEFAULT_PREFERENCES, MAX_FAVOURITES, TOOL_SLOTS } from "@/lib/preferences";
import { dockLayout, reorder, trayWidth } from "./toolbar";

const lay = (width: number, over: Partial<Parameters<typeof dockLayout>[0]> = {}) =>
  dockLayout({ width, narrow: width < 900, canEdit: true, open: false, density: "full", tools: DEFAULT_PREFERENCES, ...over });

describe("the bottom of the board", () => {
  it("never needs more than the page has, at any width, density or order, and loses no tool", () => {
    const orders = [DEFAULT_PREFERENCES, { ...DEFAULT_PREFERENCES, toolOrder: [...TOOL_SLOTS].reverse(), toolHidden: [], toolPinned: [...TOOL_SLOTS] }];
    const every = [...TOOL_SLOTS].sort().join();
    const wrong: string[] = [];
    for (let width = 320; width <= 2600; width += 7)
      for (const open of [true, false])
        for (const density of ["full", "compact"] as const)
          for (const tools of orders) {
            const narrow = width < 900;
            const d = lay(width, { open, density, tools });
            const controls = narrow ? 0 : (!open ? 181 : d.stacked ? 170 : 350) + 16;
            const fits = trayWidth(d.shown, d.labels, tools.toolOrder, narrow) + controls <= width - (width >= 640 ? 24 : 16);
            const all = [...d.shown, ...d.more].sort().join() === every;
            if (!fits || !all || !d.shown.includes("select")) wrong.push(`${width} ${open} ${density}: ${d.shown}`);
          }
    // One assertion for thousands of layouts: each costs far more than the layout itself.
    expect(wrong).toEqual([]);
  });

  it("labels a laptop's toolbar, and stacks open controls before giving up the labels", () => {
    expect(lay(1366)).toMatchObject({ labels: true, stacked: false, more: ["laser"] });
    expect(lay(1280, { open: true })).toMatchObject({ labels: true, stacked: true });
    expect(lay(1600, { open: true })).toMatchObject({ labels: true, stacked: false });
    expect(lay(900)).toMatchObject({ labels: false, more: ["laser"] });
  });

  it("keeps a phone's drawing tools, and pinned ones before the others", () => {
    expect(lay(390).shown).toEqual(["select", "shapes", "lines", "draw", "text", "note", "eraser"]);
    expect(lay(390, { tools: { ...DEFAULT_PREFERENCES, toolPinned: ["hand"] } }).shown).toEqual(["select", "hand", "shapes", "lines", "draw", "text", "note"]);
  });
});

describe("reorder", () => {
  it("moves before or after another, and leaves a drop on itself alone", () => {
    expect(reorder(["a", "b", "c", "d"], new Set(["a"]), "c", "after")).toEqual(["b", "c", "a", "d"]);
    expect(reorder(["a", "b", "c", "d"], new Set(["d"]), "a", "before")).toEqual(["d", "a", "b", "c"]);
    expect(reorder(["a", "b"], new Set(["a"]), "a", "after")).toEqual(["a", "b"]);
  });
});

describe("toolbar preferences", () => {
  it("drops what isn't known, adds what is missing and never hides Select", () => {
    const p = clean({ toolOrder: ["eraser", "junk", "eraser", 4], toolHidden: ["select", "hand"], toolPinned: "x", favouriteShapes: ["star", "star", "<b>", 3], firstShape: {} });
    expect(p.toolOrder[0]).toBe("eraser");
    expect([...p.toolOrder].sort()).toEqual([...TOOL_SLOTS].sort());
    expect(p.toolHidden).toEqual(["hand"]);
    expect(p.toolPinned).toEqual([]);
    expect(p.favouriteShapes).toEqual(["star"]);
    expect(p.firstShape).toBe("rectangle");
    expect(clean({ favouriteShapes: Array.from({ length: 50 }, (_, i) => `s${i}`) }).favouriteShapes).toHaveLength(MAX_FAVOURITES);
  });
});
