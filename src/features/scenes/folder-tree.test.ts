import { describe, expect, it } from "vitest";
import { buildTree, descendants, flatten, pathTo } from "./folder-tree";

const folders = [
  { id: "a", name: "Work", parentId: null },
  { id: "b", name: "Specs", parentId: "a" },
  { id: "c", name: "Old", parentId: "b" },
  { id: "d", name: "Archive", parentId: null },
  { id: "e", name: "Orphan", parentId: "missing" },
];

describe("folder tree", () => {
  it("nests, sorts by name and treats orphans as roots", () => {
    const flat = flatten(buildTree(folders)).map((f) => `${f.depth}:${f.name}`);
    expect(flat).toEqual(["0:Archive", "0:Orphan", "0:Work", "1:Specs", "2:Old"]);
  });

  it("builds breadcrumbs and survives cycles", () => {
    expect(pathTo(folders, "c").map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(pathTo([{ id: "x", name: "x", parentId: "y" }, { id: "y", name: "y", parentId: "x" }], "x")).toHaveLength(2);
  });

  it("finds descendants", () => {
    expect([...descendants(folders, "a")].sort()).toEqual(["a", "b", "c"]);
  });
});
