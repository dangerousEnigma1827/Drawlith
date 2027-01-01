"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { fromBase64, toBase64 } from "lib0/buffer";
import { IndexeddbPersistence } from "y-indexeddb";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
import type { Peer } from "@/features/sync/realtime";
import { failureOf, FIRST_RETRY_MS, LAST_RETRY_MS, type SyncFailure, type SyncStatus } from "@/features/sync/scene-sync";
import { explainFailure, onRecovery } from "@/features/sync/supabase-transport";
import { kvOf } from "@/lib/local/db";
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
  /** Why the last attempt failed; kept while retrying. */
  private failure: SyncFailure | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = FIRST_RETRY_MS;
  private stopRecovery: (() => void) | null = null;

  constructor(private o: DocSyncOptions) {}

  /** Closed for good: a page shown again (React re-runs its effects) needs a new one. */
  get isClosed() {
    return this.closed;
  }

  /** This account's, whoever signs in while the page is open. */
  private get kv() {
    return kvOf(this.o.userId);
  }

  private get key() {
    return `doc:${this.o.pageId}`;
  }

  private status(s: SyncStatus) {
    if (!this.closed) this.o.onStatus(s);
  }

  /** The save state as it is now. */
  private report() {
    const count = this.stored.pending ? 1 : 0;
    if (!this.o.canEdit) this.status({ kind: "readonly" });
    else if (this.failure) this.status({ ...this.failure, count });
    else this.status(count ? { kind: "pending", count } : { kind: "synced" });
  }

  private fail(err: unknown) {
    this.failure = failureOf(err);
    this.report();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.failure.kind === "forbidden" || this.closed) return;
    this.retryTimer = setTimeout(() => void this.sync(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, LAST_RETRY_MS);
  }

  private succeed() {
    this.failure = null;
    this.retryDelay = FIRST_RETRY_MS;
  }

  /** A push also pulls whatever it finds missing. */
  private sync() {
    return this.stored.pending ? this.push() : this.pull();
  }

  /** Try again now. */
  async retry() {
    if (this.closed) return;
    this.retryDelay = FIRST_RETRY_MS;
    await this.sync();
  }

  async open() {
    this.local = new IndexeddbPersistence(`drawlith-doc:${this.o.userId}:${this.o.pageId}`, this.doc);
    await this.local.whenSynced;
    this.stored = (await this.kv.get<Stored>(this.key)) ?? { cursor: 0, pending: null };
    if (this.closed) return;
    this.doc.on("update", this.onUpdate);
    this.awareness.on("update", this.onAwareness);
    window.addEventListener("online", this.onOnline);
    this.stopRecovery = onRecovery(() => {
      if (this.failure) void this.retry();
    });
    await this.pull();
    void this.join();
    this.report();
    if (this.stored.pending && !this.failure) this.schedule(0);
  }

  private onOnline = () => {
    void this.retry();
  };

  private onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE || origin === this.local || !this.o.canEdit) return;
    // shortcut: the pending copy (kv) and the document (y-indexeddb) are separate IndexedDB writes;
    // a crash between them could leave an edit on this device unsent. Track a server state vector if that matters.
    const merged = this.stored.pending ? Y.mergeUpdates([fromBase64(this.stored.pending), update]) : update;
    this.stored = { ...this.stored, pending: toBase64(merged) };
    void this.kv.set(this.key, this.stored);
    // Live first, so collaborators see typing at once; the server log catches up after.
    if (this.editsJoined && update.length * 1.4 < MAX_BROADCAST) {
      void this.edits?.send({ type: "broadcast", event: "y", payload: { u: toBase64(update) } });
    }
    this.report();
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
    if (!this.failure) this.status({ kind: "syncing", count: 1 });
    try {
      const { data, error } = await supabase().rpc("push_doc_update", { p_scene: this.o.pageId, p_update: sent, p_text: this.o.text() });
      if (error) throw await explainFailure(error, this.o.pageId, this.o.userId);
      const seq = Number(data);
      // Anything typed while this was in flight stays pending.
      const pending = this.stored.pending === sent ? null : this.stored.pending;
      const contiguous = seq === this.stored.cursor + 1;
      this.stored = { cursor: contiguous ? seq : this.stored.cursor, pending };
      await this.kv.set(this.key, this.stored);
      this.succeed();
      if (!contiguous) await this.pull();
      this.report();
      // Read again: typing during any of the waits above found a push under way and didn't start one.
      if (this.stored.pending && !this.failure) this.schedule(PUSH_DELAY);
    } catch (e) {
      this.fail(e);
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
        if (error) throw await explainFailure(error, this.o.pageId, this.o.userId);
        if (!data.length) break;
        Y.transact(this.doc, () => data.forEach((r) => Y.applyUpdate(this.doc, fromBase64(r.data), REMOTE)), REMOTE);
        this.pulled += data.length;
        this.stored = { ...this.stored, cursor: Number(data.at(-1)!.seq) };
        await this.kv.set(this.key, this.stored);
        if (data.length < 500) break;
      }
      if (this.failure && (!this.stored.pending || this.failure.kind === "offline" || this.failure.kind === "auth")) {
        // The server answers again: send what was waiting.
        this.succeed();
        this.report();
        if (this.stored.pending) this.schedule(0);
      }
      if (this.o.canEdit && this.pulled >= COMPACT_AFTER) await this.compact();
    } catch (e) {
      this.fail(e);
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
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.stopRecovery?.();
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
