import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { describe, expect, it, vi } from "vitest";

vi.mock("@excalidraw/excalidraw", () => ({ newElementWith: (e: object, u: object) => ({ ...e, ...u }) }));
vi.mock("@/lib/supabase/client", () => ({ supabase: () => null }));

const { BOARD_INK, containerOf, inkFor, membersOf, reink, selectedContainer } = await import("./containers");
const { clean, DEFAULT_PREFERENCES } = await import("@/lib/preferences");

const el = (o: Record<string, unknown>) =>
  ({ id: "x", type: "text", groupIds: [], isDeleted: false, strokeColor: BOARD_INK, backgroundColor: "transparent", containerId: null, originalText: "", customData: undefined, version: 1, versionNonce: 1, updated: 1, ...o }) as unknown as ExcalidrawElement;

const box = el({ id: "box", type: "rectangle", groupIds: ["g"], customData: { drawlithTextBox: true }, boundElements: [{ id: "label", type: "text" }] });
const label = el({ id: "label", containerId: "box", groupIds: ["g"] });
const member = el({ id: "m", groupIds: ["g"] });
const loose = el({ id: "loose" });
const chosen = el({ id: "red", groupIds: ["g"], strokeColor: "#e03131" });
const all = [box, label, member, loose, chosen];

describe("containers", () => {
  it("knows a text's container by its group, never by overlap", () => {
    expect(containerOf(member, all)?.id).toBe("box");
    expect(containerOf(loose, all)).toBeNull();
    expect(membersOf(box, all).map((e) => e.id)).toEqual(["m", "red"]);
  });
  it("treats a selection of the container and its texts as the container", () => {
    expect(selectedContainer([box, label, member], all)?.id).toBe("box");
    expect(selectedContainer([box, loose], all)).toBeNull();
  });
  it("picks a readable ink for the paper and keeps inks someone chose", () => {
    expect(inkFor("transparent")).toBe(BOARD_INK);
    expect(inkFor("#e0313159")).toBe(BOARD_INK);
    expect(inkFor("#fff3bf")).toBe("#1e1e1e");
    expect(inkFor("#1e1e1e")).toBe("#f8f9fa");
    expect(inkFor("#1e1e1e", "hachure")).toBe(BOARD_INK);
    const changed = reink(box, all, "#1971c2");
    expect(changed.map((e) => e.id).sort()).toEqual(["label", "m"]);
    expect(changed.every((e) => e.strokeColor === "#f8f9fa")).toBe(true);
  });
});

describe("preferences", () => {
  it("keeps known, allowed values and drops the rest", () => {
    expect(clean(null)).toEqual(DEFAULT_PREFERENCES);
    const p = clean({ grid: true, gridSize: 33, theme: "system", background: "#EEF3FB", toolbar: "huge", junk: 1 });
    expect(p.grid).toBe(true);
    expect(p.snapToGrid).toBe(false); // Showing the grid, as saved before the two were separate, never turns snapping on.
    expect(p.gridSize).toBe(DEFAULT_PREFERENCES.gridSize);
    expect(p.theme).toBe("system");
    expect(p.background).toBe("#eef3fb");
    expect(p.toolbar).toBe("full");
    expect("junk" in p).toBe(false);
  });
});
