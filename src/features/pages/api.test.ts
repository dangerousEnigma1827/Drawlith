import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/local/db", () => ({ kv: {} }));
vi.mock("@/lib/supabase/client", () => ({ supabase: () => ({}) }));
const { BOARD_POSITION, between, flattenTree, pageTree } = await import("./api");

const page = (id: string, position: number, parentId: string | null = null, extra = {}) => ({
  id, boardId: "b", kind: "canvas" as const, title: id, parentId, position, deletedAt: null, embeddedIn: null, updatedAt: "", ...extra,
});

describe("pageTree", () => {
  it("orders siblings, nests children, hides trashed and embedded pages", () => {
    const tree = pageTree([
      page("c", 2), page("b", BOARD_POSITION), page("a", 1), page("a1", 1, "a"),
      page("gone", 3, null, { deletedAt: "x" }), page("orphan", 5, "gone"), page("inline", 4, null, { embeddedIn: "a" }),
    ]);
    expect(flattenTree(tree).map((n) => `${n.depth}${n.page.id}`)).toEqual(["0b", "0a", "1a1", "0c", "0orphan"]);
  });
});

describe("between", () => {
  it("places pages between neighbours, never before the board's page", () => {
    expect(between(1, 2)).toBe(1.5);
    expect(between(undefined, 2)).toBe(1);
    expect(between(3, undefined)).toBe(4);
    expect(between(BOARD_POSITION, 2)).toBe(1);
    expect(between(undefined, undefined)).toBe(1);
  });
});
