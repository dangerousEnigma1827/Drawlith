"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { fromBase64, toBase64 } from "lib0/buffer";
import { IndexeddbPersistence } from "y-indexeddb";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
import type { Peer } from "@/features/sync/realtime";
import { SyncError, type SyncStatus } from "@/features/sync/scene-sync";
import { toSyncError } from "@/features/sync/supabase-transport";
import { kv } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";

/** Origin of changes that came from elsewhere, so they aren't sent back out. */
const REMOTE = Symbol("remote");
/** Merge the log into one row once this many updates have piled up. */
const COMPACT_AFTER = 80;
const PUSH_DELAY = 600;
const MAX_BROADCAST = 200_000;

type Stored = { cursor: number; pending: string | null };

export interface DocSyncOptions {
  pageId: string;
  userId: string;
  canEdit: boolean;
  me: Peer;
  /** Plain text of the document, for search. */
  text(): string;
  onStatus(s: SyncStatus): void;
  onPeers(p: Peer[]): void;
}

/**
 * Local-first sync for one document. The Yjs document is kept in IndexedDB; changes are pushed to
 * the server's update log (pull/merge like canvases), and sent live to everyone on the page.
 */
export class DocSync {
  readonly doc = new Y.Doc();
  readonly awareness = new Awareness(this.doc);
  private local: IndexeddbPersistence | null = null;
  private stored: Stored = { cursor: 0, pending: null };
  private pushing = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pulled = 0;
  private room: RealtimeChannel | null = null;
  private edits: RealtimeChannel | null = null;
  private editsJoined = false;
  private closed = false;
  private online = true;

  constructor(private o: DocSyncOptions) {}

  /** Closed for good: a page shown again (React re-runs its effects) needs a new one. */
  get isClosed() {
    return this.closed;
  }

  private get key() {
    return `doc:${this.o.pageId}`;
  }

  private status(s: SyncStatus) {
    if (!this.closed) this.o.onStatus(s);
  }

  async open() {
    this.local = new IndexeddbPersistence(`drawlith-doc:${this.o.userId}:${this.o.pageId}`, this.doc);
    await this.local.whenSynced;
    this.stored = (await kv.get<Stored>(this.key)) ?? { cursor: 0, pending: null };
    this.doc.on("update", this.onUpdate);
    this.awareness.on("update", this.onAwareness);
    window.addEventListener("online", this.onOnline);
    await this.pull();
    void this.join();
    if (this.stored.pending) this.schedule(0);
    else this.status(this.o.canEdit ? (this.online ? { kind: "synced" } : { kind: "offline", count: 0 }) : { kind: "readonly" });
  }

  private onOnline = () => {
    void this.pull().then(() => this.schedule(0));
  };

  private onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE || origin === this.local || !this.o.canEdit) return;
    // shortcut: the pending copy (kv) and the document (y-indexeddb) are separate IndexedDB writes;
    // a crash between them could leave an edit on this device unsent. Track a server state vector if that matters.
    const merged = this.stored.pending ? Y.mergeUpdates([fromBase64(this.stored.pending), update]) : update;
    this.stored = { ...this.stored, pending: toBase64(merged) };
    void kv.set(this.key, this.stored);
    // Live first, so collaborators see typing at once; the server log catches up after.
    if (this.editsJoined && update.length * 1.4 < MAX_BROADCAST) {
      void this.edits?.send({ type: "broadcast", event: "y", payload: { u: toBase64(update) } });
    }
    this.status({ kind: "pending", count: 1 });
    this.schedule(PUSH_DELAY);
  };

  private schedule(ms: number) {
    if (!this.o.canEdit || this.closed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.push(), ms);
  }

  /** Send everything the server hasn't confirmed. Safe to repeat: Yjs ignores updates it has. */
  async push() {
    if (this.pushing || !this.stored.pending || this.closed) return;
    this.pushing = true;
    const sent = this.stored.pending;
    this.status({ kind: "syncing", count: 1 });
    try {
      const { data, error } = await supabase().rpc("push_doc_update", { p_scene: this.o.pageId, p_update: sent, p_text: this.o.text() });
      if (error) throw toSyncError(error);
      const seq = Number(data);
      // Anything typed while this was in flight stays pending.
      const pending = this.stored.pending === sent ? null : this.stored.pending;
      const contiguous = seq === this.stored.cursor + 1;
      this.stored = { cursor: contiguous ? seq : this.stored.cursor, pending };
      await kv.set(this.key, this.stored);
      this.online = true;
      if (!contiguous) await this.pull();
      if (pending) this.schedule(PUSH_DELAY);
      else this.status({ kind: "synced" });
    } catch (e) {
      const err = e instanceof SyncError ? e : new SyncError(String(e), "other");
      if (err.kind === "network") {
        this.online = false;
        this.status({ kind: "offline", count: 1 });
      } else if (err.kind === "forbidden") this.status({ kind: "forbidden", count: 1, message: err.message });
      else {
        this.status({ kind: "error", count: 1, message: err.message });
        this.schedule(5000);
      }
    } finally {
      this.pushing = false;
    }
  }

  /** Apply everything after our cursor from the server log. */
  async pull() {
    try {
      for (;;) {
        const { data, error } = await supabase()
          .from("doc_updates")
          .select("seq, data")
          .eq("scene_id", this.o.pageId)
          .gt("seq", this.stored.cursor)
          .order("seq")
          .limit(500);
        if (error) throw toSyncError(error);
        if (!data.length) break;
        Y.transact(this.doc, () => data.forEach((r) => Y.applyUpdate(this.doc, fromBase64(r.data), REMOTE)), REMOTE);
        this.pulled += data.length;
        this.stored = { ...this.stored, cursor: Number(data.at(-1)!.seq) };
        await kv.set(this.key, this.stored);
        if (data.length < 500) break;
      }
      this.online = true;
      if (this.o.canEdit && this.pulled >= COMPACT_AFTER) await this.compact();
    } catch (e) {
      if (e instanceof SyncError && e.kind === "network") {
        this.online = false;
        if (this.o.canEdit) this.status({ kind: "offline", count: this.stored.pending ? 1 : 0 });
      }
    }
  }

  private async compact() {
    this.pulled = 0;
    const upto = this.stored.cursor;
    await supabase().rpc("compact_doc", { p_scene: this.o.pageId, p_upto: upto, p_state: toBase64(Y.encodeStateAsUpdate(this.doc)) });
  }

  // -------------------------------------------------------------------------
  // Live: updates on the page's edit channel, cursors and names on its room channel.

  private async join() {
    const sb = supabase();
    await sb.realtime.setAuth();
    if (this.closed) return;
    const { pageId, me } = this.o;
    this.room = sb.channel(`scene:${pageId}`, { config: { private: true, broadcast: { self: false }, presence: { key: me.sessionId } } });
    this.room
      .on("presence", { event: "sync" }, () => {
        const state = this.room!.presenceState<Peer>();
        this.o.onPeers(Object.values(state).flatMap((m) => m.slice(0, 1)).filter((p) => p.sessionId !== me.sessionId));
        // Someone new: tell them where everyone's cursor is.
        this.sendAwareness([this.doc.clientID]);
      })
      .on("presence", { event: "leave" }, ({ leftPresences }) => {
        const gone = new Set(leftPresences.map((p) => (p as unknown as Peer).sessionId));
        const ids = [...this.awareness.getStates()].filter(([, s]) => gone.has((s.user as { sessionId?: string } | undefined)?.sessionId ?? "")).map(([id]) => id);
        if (ids.length) removeAwarenessStates(this.awareness, ids, REMOTE);
      })
      .on("broadcast", { event: "aw" }, ({ payload }) => applyAwarenessUpdate(this.awareness, fromBase64((payload as { u: string }).u), REMOTE))
      .subscribe(async (s) => {
        if (s === "SUBSCRIBED") await this.room?.track(me);
      });
    this.edits = sb.channel(`scene-edit:${pageId}`, { config: { private: true, broadcast: { self: false } } });
    this.edits
      .on("broadcast", { event: "y" }, ({ payload }) => Y.applyUpdate(this.doc, fromBase64((payload as { u: string }).u), REMOTE))
      .subscribe((s) => {
        this.editsJoined = s === "SUBSCRIBED";
        // Missed updates while disconnected come from the log.
        if (this.editsJoined) void this.pull();
      });
  }

  private lastAw = 0;
  private awTimer: ReturnType<typeof setTimeout> | null = null;
  private onAwareness = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin === REMOTE) return;
    const changed = [...added, ...updated, ...removed];
    // At most ~12 cursor messages a second.
    const wait = 80 - (performance.now() - this.lastAw);
    if (this.awTimer) clearTimeout(this.awTimer);
    this.awTimer = setTimeout(() => this.sendAwareness(changed), Math.max(0, wait));
  };

  private sendAwareness(ids: number[]) {
    this.lastAw = performance.now();
    if (!this.room) return;
    void this.room.send({ type: "broadcast", event: "aw", payload: { u: toBase64(encodeAwarenessUpdate(this.awareness, ids)) } });
  }

  /** Waits for local changes to reach the server (used before leaving and for versions). */
  async flush() {
    if (this.timer) clearTimeout(this.timer);
    await this.push();
  }

  get unsynced() {
    return !!this.stored.pending;
  }

  async close() {
    if (this.timer) clearTimeout(this.timer);
    // Last changes go out before the page closes (the push keeps running after it).
    if (this.stored.pending) void this.push();
    this.closed = true;
    window.removeEventListener("online", this.onOnline);
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
    const sb = supabase();
    if (this.room) await sb.removeChannel(this.room);
    if (this.edits) await sb.removeChannel(this.edits);
    await this.local?.destroy();
    this.awareness.destroy();
  }
}
