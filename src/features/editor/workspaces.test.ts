import { expect, it, vi } from "vitest";
import { clean, DEFAULT_PREFERENCES, TOOL_SLOTS } from "@/lib/preferences";
import { shapeById } from "./shapes";
import { PRESETS, presetOf, resetToolbar, takeWorkspace, workspaceIn } from "./workspaces";

vi.mock("@excalidraw/excalidraw", () => ({}));
vi.mock("@/lib/supabase/client", () => ({ supabase: () => ({}) }));

it("every preset has every tool, only shapes that exist, and comes back from storage unchanged", () => {
  for (const { id, set } of PRESETS) {
    expect([...set.toolOrder].sort(), id).toEqual([...TOOL_SLOTS].sort());
    for (const shape of [...set.favouriteShapes, set.firstShape]) expect(shapeById(shape), `${id}: ${shape}`).toBeTruthy();
    expect(presetOf(clean(set)), id).toBe(id);
  }
});

it("trying presets keeps your own arrangement, and gives it back", () => {
  const mine = clean({ ...DEFAULT_PREFERENCES, toolHidden: ["image"], favouriteShapes: ["heart"] });
  expect(presetOf(mine)).toBe("own");
  let p = clean({ ...mine, ...takeWorkspace(mine, "notes") });
  p = clean({ ...p, ...takeWorkspace(p, "maths") });
  expect(presetOf(p)).toBe("maths");
  p = clean({ ...p, ...takeWorkspace(p, "own") });
  expect(workspaceIn(p)).toEqual(workspaceIn(mine));
  // Already in use: nothing to do.
  expect(takeWorkspace(p, "own")).toEqual({});
});

it("a preset touches only the toolbar and the shapes", () => {
  expect(Object.keys(takeWorkspace(DEFAULT_PREFERENCES, "code")).sort()).toEqual(["favouriteShapes", "firstShape", "toolHidden", "toolOrder", "toolPinned"]);
});

it("resetting takes back a preset's favourites, but not yours", () => {
  const notes = clean({ ...DEFAULT_PREFERENCES, ...takeWorkspace(DEFAULT_PREFERENCES, "notes") });
  expect(presetOf(clean({ ...notes, ...resetToolbar(notes) }))).toBe("standard");
  const mine = clean({ ...notes, favouriteShapes: ["heart"] });
  expect(resetToolbar(mine).favouriteShapes).toBeUndefined();
});
