import { beforeEach, expect, it, vi } from "vitest";

const kept = new Map<string, unknown>();
const scenes = new Map<string, unknown>();
let role: string | null = "owner";
let answer: Promise<void> = Promise.resolve();
const ID = "b1";

vi.mock("@/lib/local/db", () => ({
  kv: { get: async (k: string) => kept.get(k), set: async (k: string, v: unknown) => void kept.set(k, v) },
  localUser: () => user,
  sceneStore: { load: async (id: string) => scenes.get(id) },
}));
vi.mock("@/lib/new-board", () => ({ madeHere: (id: string) => id === "made" }));
vi.mock("@/features/editor/home-view", () => ({ fetchHome: async () => null, openHome: async () => null }));
const row = { id: ID, board_id: null, kind: "canvas", title: "Canvas", parent_page_id: null, position: 0, deleted_at: null, embedded_in: null, updated_at: "", name: "Now", folder_id: null, app_state: {} };
vi.mock("@/lib/supabase/client", () => {
  const reply = (data: () => unknown) => answer.then(() => ({ data: data(), error: null }), (error) => ({ data: null, error }));
  return {
    supabase: () => ({
      rpc: () => reply(() => role),
      from: () => ({ select: () => ({ or: () => reply(() => (role ? [row] : [])), eq: () => ({ maybeSingle: () => reply(() => (role ? row : null)) }) }) }),
    }),
  };
});
const { resolveBoard, resolvePage } = await import("./open-board");

let user = "u0";
let n = 0;
let reply: { resolve(): void; reject(e: Error): void };
beforeEach(() => {
  // Another account each time: nothing asked for one is used for the next.
  user = `u${++n}`;
  kept.clear();
  scenes.clear();
  role = "owner";
  answer = new Promise<void>((resolve, reject) => (reply = { resolve, reject }));
  answer.catch(() => {});
});
const keep = (as: string) => {
  kept.set(`pages:${ID}`, { boardId: ID, board: { name: "Before", folderId: null }, pages: [] });
  kept.set(`meta:${ID}`, { role: as, name: "Before", folderId: null, appState: {} });
};
type Shown = { kind: string; boardRole?: string; props?: { role: string; initialName: string } }[];
const both = () => {
  const [board, page]: [Shown, Shown] = [[], []];
  const done = Promise.all([resolveBoard(ID, false, null, (s) => board.push(s as never)), resolvePage(ID, false, null, (s) => page.push(s as never))]);
  return { board, page, done };
};
const settle = () => new Promise((r) => setTimeout(r, 5));

it("opens your own board from this device's copy, then takes the server's answer", async () => {
  keep("owner");
  const { board, page, done } = both();
  await settle();
  expect([board.length, page.length]).toEqual([1, 1]);
  reply.resolve();
  await done;
  expect(page.map((s) => s.props?.initialName)).toEqual(["Before", "Now"]);
  expect(board).toHaveLength(2);
});

it.each(["editor", "viewer"])("shows nothing of a shared board (%s) until the server has answered", async (as) => {
  keep(as);
  role = null;
  const { board, page, done } = both();
  await settle();
  expect([board, page]).toEqual([[], []]);
  reply.resolve();
  await done;
  expect([board, page].map((s) => s.map((x) => x.kind))).toEqual([["missing"], ["missing"]]);
  // Nor afterwards without a connection.
  expect([kept.get(`meta:${ID}`), kept.get(`pages:${ID}`)]).toEqual([undefined, undefined]);
});

it("takes the role the server gives, not the one kept", async () => {
  keep("editor");
  role = "viewer";
  const { board, page, done } = both();
  reply.resolve();
  await done;
  expect([board[0].boardRole, page[0].props?.role]).toEqual(["viewer", "viewer"]);
});

it("opens what this device knew when the server can't be asked", async () => {
  keep("editor");
  const { board, page, done } = both();
  reply.reject(new Error("Failed to fetch"));
  await done;
  expect([board[0].boardRole, page[0].props?.role]).toEqual(["editor", "editor"]);
});

it("doesn't ask about a board made here", async () => {
  const seen: Shown = [];
  await resolvePage("made", true, null, (s) => seen.push(s as never));
  expect(seen.map((s) => s.kind)).toEqual(["ready"]);
});
