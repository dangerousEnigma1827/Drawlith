import { beforeEach, expect, it, vi } from "vitest";

const kept = new Map<string, unknown>();
const drawn = vi.fn(async () => new Blob(["x"]));
let refuse = false;
let user = "u";
const sent: string[] = [];
vi.mock("@excalidraw/excalidraw", () => ({ exportToBlob: drawn, restoreElements: (e: unknown) => e }));
vi.mock("@/features/docs/rich-flatten", () => ({ flattenRichBlocks: (e: unknown) => e }));
vi.mock("@/features/sync/files", () => ({ SceneFiles: class {} }));
vi.mock("@/features/sync/supabase-transport", () => ({ supabaseTransport: () => ({}) }));
vi.mock("@/lib/local/db", () => ({
  localUser: () => user,
  sceneStore: {},
  kv: { get: async (k: string) => structuredClone(kept.get(k)), set: async (k: string, v: unknown) => void kept.set(k, structuredClone(v)), edit: async () => {} },
}));
vi.mock("@/lib/supabase/client", () => ({
  supabase: () => ({ storage: { from: () => ({ upload: async (p: string) => (refuse ? { error: new Error("no") } : (sent.push(p), { error: null })) }) } }),
}));
vi.stubGlobal("window", new EventTarget());
const { uploadThumbnail } = await import("./thumbnail");

const board = (version: number) => ({ elements: [{ id: "a", type: "rectangle", version, strokeColor: "#1b1d23" }], appState: { viewBackgroundColor: "#ffffff" }, files: {} }) as never;
beforeEach(() => {
  kept.clear();
  sent.length = 0;
  drawn.mockClear();
  refuse = false;
  user = "u";
});

it("draws and sends both previews once, and again only after a change", async () => {
  await uploadThumbnail("b", board(1));
  await uploadThumbnail("b", board(1));
  expect(sent).toEqual(["b/thumbnail.webp", "b/thumbnail-dark.webp"]);
  expect(drawn).toHaveBeenCalledTimes(2);
  await uploadThumbnail("b", board(2));
  expect(sent).toHaveLength(4);
});

it("a failure holds up nothing and is tried again", async () => {
  refuse = true;
  const failed = uploadThumbnail("b", board(1));
  await expect(failed).rejects.toThrow("no");
  refuse = false;
  await uploadThumbnail("c", board(1));
  await uploadThumbnail("b", board(1));
  expect(sent).toHaveLength(4);
});

it("sends nothing once someone else has signed in", async () => {
  const waiting = uploadThumbnail("b", board(1));
  user = "other";
  await waiting;
  expect(sent).toEqual([]);
});
