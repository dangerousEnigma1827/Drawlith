import { describe, expect, it, vi } from "vitest";
import { wins, type SyncElement } from "./merge";
import { SceneSync, SyncError, type LocalScene, type SceneStore, type SceneTransport } from "./scene-sync";

/** In-memory model of push_elements / pull with the same LWW rule as the SQL. */
class FakeServer {
  seq = 0;
  scenes = new Set<string>();
  rows = new Map<string, { el: SyncElement; seq: number }>();
  online = true;
  forbidden = false;
  signedOut = false;
  pushes = 0;

  transport(): SceneTransport {
    return {
      createScene: async (s) => {
        this.check();
        this.scenes.add(s.id);
      },
      push: async (_id, elements) => {
        this.pushes++;
        this.check();
        this.seq++;
        for (const el of elements) {
          const cur = this.rows.get(el.id);
          if (!cur || wins(el, cur.el)) this.rows.set(el.id, { el: structuredClone(el), seq: this.seq });
        }
        const rejected = elements
          .map((e) => this.rows.get(e.id)!.el)
          .filter((s, i) => s.version !== elements[i].version || s.versionNonce !== elements[i].versionNonce);
        return { seq: this.seq, rejected: structuredClone(rejected) };
      },
      pull: async (_id, after, limit) => {
        this.check();
        const key = (r: { el: SyncElement; seq: number }) => [r.seq, r.el.id] as const;
        const gt = (a: readonly [number, string], b: readonly [number, string]) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
        const rows = [...this.rows.values()]
          .filter((r) => gt(key(r), [after.seq, after.id]))
          .sort((a, b) => (gt(key(a), key(b)) ? 1 : -1))
          .slice(0, limit);
        return { elements: structuredClone(rows.map((r) => r.el)), seqs: rows.map((r) => r.seq) };
      },
    };
  }

  private check() {
    if (!this.online) throw new SyncError("offline", "network");
    if (this.signedOut) throw new SyncError("No usable session", "auth");
    if (this.forbidden) throw new SyncError("no access", "forbidden");
  }
}

class MemoryStore implements SceneStore {
  data = new Map<string, LocalScene>();
  async load(id: string) {
    const s = this.data.get(id);
    return s && structuredClone(s);
  }
  async save(s: LocalScene) {
    this.data.set(s.id, structuredClone(s));
  }
}

/** A minimal "editor": holds elements, applies remote ones like Excalidraw would. */
function makeClient(server: FakeServer, sceneId = "s1", createdRemotely = true) {
  const store = new MemoryStore();
  const view = new Map<string, SyncElement>();
  const statuses: string[] = [];
  const sync = new SceneSync({
    sceneId,
    store,
    transport: server.transport(),
    pushDelayMs: 0,
    saveDelayMs: 0,
    pullPageSize: 3,
    maxPushBatch: 2,
    onRemote: (els) => els.forEach((e) => view.set(e.id, e)),
    onStatus: (s) => statuses.push(s.kind),
  });
  let nonce = 1;
  const edit = (id: string, props: Record<string, unknown> = {}) => {
    const prev = view.get(id);
    const el: SyncElement = {
      ...(prev ?? { id, type: "rectangle", index: `a${id}` }),
      ...props,
      id,
      version: (prev?.version ?? 0) + 1,
      versionNonce: Math.floor(Math.random() * 1e9) + nonce++,
    };
    view.set(id, el);
    sync.localChange([...view.values()]);
    return el;
  };
  return { sync, store, view, edit, statuses, open: () => sync.open({ name: "x", folderId: null, createdRemotely }) };
}

const visible = (m: Map<string, SyncElement>) =>
  JSON.stringify([...m.values()].sort((a, b) => (a.id < b.id ? -1 : 1)));

describe("SceneSync", () => {
  it("pushes local edits and a second client pulls them (paged)", async () => {
    const server = new FakeServer();
    const a = makeClient(server);
    await a.open();
    for (const id of ["1", "2", "3", "4", "5"]) a.edit(id);
    await a.sync.flush();
    expect(server.rows.size).toBe(5);

    const b = makeClient(server);
    await b.open();
    await b.sync.pull();
    expect(visible(b.view)).toBe(visible(a.view));
    expect(a.sync.getStatus().kind).toBe("synced");
  });

  it("keeps edits made offline (even across reloads) and syncs them on reconnect", async () => {
    const server = new FakeServer();
    const a = makeClient(server);
    await a.open();
    server.online = false;
    a.edit("1", { text: "offline" });
    await a.sync.flush();
    expect(a.sync.getStatus()).toMatchObject({ kind: "offline", count: 1 });

    // "Reload": new engine over the same store.
    const reopened = new SceneSync({
      sceneId: "s1",
      store: a.store,
      transport: server.transport(),
      onRemote: () => {},
      onStatus: () => {},
    });
    const local = await reopened.open({ name: "x", folderId: null, createdRemotely: true });
    expect(local.elements).toHaveLength(1);
    server.online = true;
    await reopened.reconnect();
    expect(server.rows.get("1")!.el.text).toBe("offline");
    await reopened.pause();
    await a.sync.pause();
  });

  it("creates scenes made offline on the server before the first push", async () => {
    const server = new FakeServer();
    const a = makeClient(server, "new", false);
    await a.open();
    a.edit("1");
    await a.sync.flush();
    expect(server.scenes.has("new")).toBe(true);
    expect(server.rows.size).toBe(1);
  });

  it("converges when the server rejects an older local edit", async () => {
    const server = new FakeServer();
    const a = makeClient(server);
    const b = makeClient(server);
    await a.open();
    await b.open();
    a.edit("1", { color: "red" });
    await a.sync.flush();
    await b.sync.pull();
    // a edits twice, b once; a wins on version.
    a.edit("1", { color: "blue" });
    a.edit("1", { color: "green" });
    await a.sync.flush();
    b.edit("1", { color: "black" });
    await b.sync.flush(); // rejected → b receives a's copy
    expect(b.view.get("1")!.color).toBe("green");
    expect(b.sync.getStatus().kind).toBe("synced");
  });

  it("all clients converge under random interleavings", async () => {
    for (let round = 0; round < 30; round++) {
      const server = new FakeServer();
      const clients = [makeClient(server), makeClient(server), makeClient(server)];
      for (const c of clients) await c.open();
      for (let step = 0; step < 40; step++) {
        const c = clients[Math.floor(Math.random() * clients.length)];
        const r = Math.random();
        if (r < 0.6) c.edit(String(Math.floor(Math.random() * 6)), { v: Math.random() });
        else if (r < 0.8) await c.sync.flush();
        else await c.sync.pull();
        server.online = Math.random() > 0.15;
      }
      server.online = true;
      for (let i = 0; i < 2; i++) for (const c of clients) await c.sync.reconnect();
      const expected = visible(new Map([...server.rows.values()].map((r) => [r.el.id, r.el])));
      for (const c of clients) expect(visible(c.view)).toBe(expected);
    }
  });

  it("stops retrying and reports forbidden when access is revoked", async () => {
    vi.useFakeTimers();
    const server = new FakeServer();
    const a = makeClient(server);
    await a.open();
    server.forbidden = true;
    a.edit("1");
    await a.sync.flush();
    expect(a.sync.getStatus()).toMatchObject({ kind: "forbidden", count: 1 });
    vi.useRealTimers();
  });

  it("saves again once access is back", async () => {
    const server = new FakeServer();
    const a = makeClient(server);
    await a.open();
    server.forbidden = true;
    a.edit("1");
    await a.sync.flush();
    server.forbidden = false;
    await a.sync.recover();
    expect(a.sync.getStatus().kind).toBe("synced");
    expect(server.rows.size).toBe(1);
  });

  it("a sign-in that can't be renewed for a moment is no lost access, and leaves nothing behind", async () => {
    const server = new FakeServer();
    const a = makeClient(server);
    await a.open();
    server.signedOut = true;
    await a.sync.pull(); // waking up, with nothing to save
    expect(a.sync.getStatus()).toEqual({ kind: "auth", count: 0 });
    server.signedOut = false;
    await a.sync.recover();
    expect(a.sync.getStatus().kind).toBe("synced");
    await a.sync.pause();
  });

  it("retries with growing pauses, keeps showing why, and then saves", async () => {
    vi.useFakeTimers();
    try {
      const server = new FakeServer();
      const a = makeClient(server);
      await a.open();
      server.signedOut = true;
      a.edit("1");
      a.statuses.length = 0;
      await a.sync.flush();
      await vi.advanceTimersByTimeAsync(7500); // retries after 1, 2 and 4 seconds
      expect(server.pushes).toBe(4);
      expect(a.statuses).toEqual(["syncing", "auth", "auth", "auth", "auth"]);
      server.signedOut = false;
      await vi.advanceTimersByTimeAsync(8000);
      expect(a.sync.getStatus().kind).toBe("synced");
      expect(server.rows.size).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends a board setting changed again while the first change was on its way", async () => {
    const sent: unknown[] = [];
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    const sync = new SceneSync({
      sceneId: "s1",
      store: new MemoryStore(),
      transport: {
        createScene: async () => {},
        push: async (_id, _elements, appState) => {
          sent.push(appState);
          await held;
          return { seq: sent.length, rejected: [] };
        },
        pull: async () => ({ elements: [], seqs: [] }),
      },
      onRemote: () => {},
      onStatus: () => {},
    });
    await sync.open({ name: "x", folderId: null, createdRemotely: true });
    sync.localChange([], { gridSize: 10 });
    const first = sync.flush();
    sync.localChange([], { gridSize: 20 });
    release();
    await first;
    await sync.flush();
    expect(sent).toEqual([{ gridSize: 10 }, { gridSize: 20 }]);
    expect(sync.getStatus().kind).toBe("synced");
  });

  it("records elements that vanish from the editor (scene replaced) as deletions", async () => {
    const server = new FakeServer();
    const a = makeClient(server);
    await a.open();
    a.edit("1");
    a.edit("2");
    await a.sync.flush();
    a.sync.localChange([a.view.get("2")!]); // "1" disappeared without isDeleted
    await a.sync.flush();
    expect(server.rows.get("1")!.el.isDeleted).toBe(true);
    expect(server.rows.get("2")!.el.isDeleted).toBeFalsy();
  });

  it("detects edits the editor makes by mutating the same element object", async () => {
    const server = new FakeServer();
    const sent: number[] = [];
    const el: SyncElement = { id: "1", version: 1, versionNonce: 1, x: 0 };
    const sync = new SceneSync({
      sceneId: "s1",
      store: new MemoryStore(),
      transport: server.transport(),
      pushDelayMs: 0,
      onRemote: () => {},
      onStatus: () => {},
      onLocalChange: (d) => sent.push(...d.map((e) => e.version)),
    });
    await sync.open({ name: "x", folderId: null, createdRemotely: true });
    sync.localChange([el]);
    await sync.flush();
    // Excalidraw's mutateElement: same object, new version.
    el.x = 50;
    el.version = 2;
    el.versionNonce = 7;
    sync.localChange([el]);
    expect(sent).toEqual([1, 2]);
    await sync.flush();
    expect(server.rows.get("1")!.el).toMatchObject({ version: 2, x: 50 });
  });

  it("does not delete a peer's element the editor never showed (e.g. zero-size while drawing)", async () => {
    const server = new FakeServer();
    const a = makeClient(server);
    await a.open();
    a.edit("1");
    a.sync.receiveBroadcast([{ id: "peer", version: 2, versionNonce: 5, width: 0 }]);
    a.sync.localChange([a.view.get("1")!]); // editor dropped "peer"
    await a.sync.flush();
    expect(server.rows.get("peer")).toBeUndefined();
  });

  it("never pushes in read-only mode", async () => {
    const server = new FakeServer();
    const sync = new SceneSync({
      sceneId: "s1",
      store: new MemoryStore(),
      transport: server.transport(),
      readOnly: true,
      onRemote: () => {},
      onStatus: () => {},
    });
    await sync.open({ name: "x", folderId: null, createdRemotely: true });
    sync.localChange([{ id: "1", version: 1, versionNonce: 1 }]);
    await sync.flush();
    expect(server.rows.size).toBe(0);
  });
});
