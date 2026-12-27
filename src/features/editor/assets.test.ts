import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import { adoptGuestDrafts, kv, setLocalUser } from "@/lib/local/db";
import type { Asset } from "./assets";

type Row = { id: string; kind: string; name: string; data: unknown; updated_at: string; created_at: number };
/** The assets table of one account. */
const server = vi.hoisted(() => ({ rows: new Map<string, unknown>() as Map<string, never>, offline: false, clock: 0, read: [] as string[] }));
const rows = server.rows as unknown as Map<string, Row>;
vi.mock("@/lib/supabase/client", () => {
  const answer = (data: unknown) => (server.offline ? { data: null, error: { message: "offline" } } : { data, error: null });
  const all = () => [...(server.rows as unknown as Map<string, Row>).values()];
  const from = () => ({
    upsert: (a: Omit<Row, "created_at" | "updated_at">) => ({
      select: () => ({
        single: async () => {
          if (server.offline) return answer(null);
          const row = { created_at: ++server.clock, ...all().find((r) => r.id === a.id), ...a, updated_at: `t${++server.clock}` };
          (server.rows as unknown as Map<string, Row>).set(a.id, row);
          return answer(row);
        },
      }),
    }),
    delete: () => ({
      in: async (_: string, ids: string[]) => {
        if (!server.offline) for (const id of ids) server.rows.delete(id);
        return answer(null);
      },
    }),
    select: () => ({
      order: async () => answer(all().map(({ id, updated_at }) => ({ id, updated_at }))),
      in: async (_: string, ids: string[]) => {
        server.read.push(...ids);
        return answer(all().filter((r) => ids.includes(r.id)));
      },
    }),
  });
  return { supabase: () => ({ from }) };
});
vi.mock("./chrome/undo-notice", () => ({ offerUndo: () => {} }));
vi.stubGlobal("localStorage", { getItem: () => null, removeItem: () => {} });

const settled = () => new Promise((r) => setTimeout(r, 60));
/** A tab, with a memory of its own but this browser's storage. */
const tab = async (userId: string, isGuest = false) => {
  vi.resetModules();
  const db = await import("@/lib/local/db");
  db.setLocalUser(userId);
  const assets = await import("./assets");
  await assets.openAssets({ userId, isGuest });
  await settled();
  return { ...assets, names: () => assets.assetsOf("style").map((a) => a.name) };
};
const style = (name: string) => ({ kind: "style" as const, name, data: { opacity: 100 } });
let n = 0;
let me = "";

beforeEach(() => {
  server.rows.clear();
  server.read = [];
  server.offline = false;
  me = `user-${++n}`;
});

it("what another device saved or removed arrives, reading only what is new", async () => {
  const a = await tab(me);
  await a.putAsset(style("Mine"));
  await settled();
  expect(rows.size).toBe(1);
  server.read = [];
  rows.set("x", { id: "x", ...style("Theirs"), updated_at: "t900", created_at: 900 });
  await a.putAsset(style("Another"));
  await settled();
  expect(a.names().sort()).toEqual(["Another", "Mine", "Theirs"]);
  expect(server.read).toEqual(["x"]);
  rows.delete("x");
  await a.putAsset(style("Third"));
  await settled();
  expect(a.names()).not.toContain("Theirs");
});

it("saved offline, it survives a restart and is sent later; removed offline, it stays removed", async () => {
  let a = await tab(me);
  const gone = await a.putAsset(style("Old"));
  await settled();
  server.offline = true;
  await a.putAsset(style("New"));
  await a.removeAsset(gone.id);
  await settled();
  expect([...rows.values()].map((r) => r.name)).toEqual(["Old"]);
  server.offline = false;
  a = await tab(me);
  expect(a.names()).toEqual(["New"]);
  expect([...rows.values()].map((r) => r.name)).toEqual(["New"]);
});

it("two tabs saving without a connection both keep theirs", async () => {
  server.offline = true;
  const a = await tab(me);
  const b = await tab(me);
  await a.putAsset(style("From A"));
  await b.putAsset(style("From B"));
  const c = await tab(me);
  expect(c.names().sort()).toEqual(["From A", "From B"]);
});

it("everything a guest saved comes along to the account, with its pictures, and only once", async () => {
  const guest = `guest-${n}`;
  const g = await tab(guest, true);
  await g.putAsset(style("Guest's"));
  await g.putAsset({ kind: "component", name: "Card", data: { elements: [], files: ["pic"], v: 1 } }, { pic: { id: "pic", mimeType: "image/png", dataURL: "data:,", created: 1 } } as never);
  await settled();
  server.offline = true;
  const mine = await tab(me);
  await mine.putAsset(style("Mine"));
  await adoptGuestDrafts(guest, me);
  await adoptGuestDrafts(guest, me);
  setLocalUser(me);
  const kept = (await kv.get<Asset[]>("assets"))!;
  expect(kept.map((a) => a.name)).toEqual(["Mine", "Guest's", "Card"]);
  expect(kept.every((a) => a.pending)).toBe(true);
  const { localDb } = await import("@/lib/local/db");
  setLocalUser(me);
  expect((await (await localDb()).get("files", "pic"))?.pendingFor).toEqual([`assets/${me}`]);
  setLocalUser(guest);
  expect(await kv.get("assets")).toBeUndefined();
});
