import { same } from "./board-settings";
import { byIndex, sameRevision, wins, type SyncElement } from "./merge";

type Revision = { version: number; versionNonce: number };
type PullCursor = { seq: number; id: string };

/** What we keep per scene in IndexedDB. */
export interface LocalScene {
  id: string;
  name: string;
  folderId: string | null;
  elements: SyncElement[];
  appState: Record<string, unknown>;
  /** Highest server seq fully pulled. */
  cursor: number;
  /** Revision of each element known to be stored on the server. */
  synced: Record<string, Revision>;
  /** False for scenes created offline that the server has not seen yet. */
  createdRemotely: boolean;
  appStateDirty?: boolean;
  /** Which of the settings in `appState` the server doesn't have yet. Missing in scenes kept by an older version. */
  appStateKeys?: string[];
  updatedAt: number;
}

export interface SceneStore {
  load(id: string): Promise<LocalScene | undefined>;
  save(scene: LocalScene): Promise<void>;
}

export class SyncError extends Error {
  constructor(
    message: string,
    readonly kind: "network" | "auth" | "forbidden" | "not-found" | "limit" | "other",
  ) {
    super(message);
  }
}

export interface SceneTransport {
  createScene(scene: Pick<LocalScene, "id" | "name" | "folderId">): Promise<void>;
  push(
    sceneId: string,
    elements: SyncElement[],
    appState: Record<string, unknown> | null,
  ): Promise<{ seq: number; rejected: SyncElement[] }>;
  /** Rows after the (seq, elementId) keyset, ordered by (seq, elementId), at most `limit`. */
  pull(sceneId: string, after: PullCursor, limit: number): Promise<{ elements: SyncElement[]; seqs: number[] }>;
  /** The board's settings as they are now, or null when it can't be seen. */
  settings(sceneId: string): Promise<Record<string, unknown> | null>;
}

export type SyncStatus =
  | { kind: "loading" }
  | { kind: "pending"; count: number } // changed locally, waiting to push
  | { kind: "syncing"; count: number }
  | { kind: "synced" }
  | { kind: "offline"; count: number } // the server can't be reached
  | { kind: "auth"; count: number } // the sign-in has to be renewed first
  | { kind: "error"; count: number; message: string }
  | { kind: "forbidden"; count: number; message: string } // the server confirmed there is no edit access
  | { kind: "readonly" };

export type SyncFailure = { kind: "offline" } | { kind: "auth" } | { kind: "error"; message: string } | { kind: "forbidden"; message: string };

export const FIRST_RETRY_MS = 1000;
export const LAST_RETRY_MS = 60_000;

export function failureOf(err: unknown): SyncFailure {
  const kind = err instanceof SyncError ? err.kind : err instanceof TypeError ? "network" : "other";
  if (kind === "network") return { kind: "offline" };
  if (kind === "auth") return { kind: "auth" };
  return { kind: kind === "forbidden" || kind === "not-found" ? "forbidden" : "error", message: err instanceof Error ? err.message : String(err) };
}

export interface SceneSyncOptions {
  sceneId: string;
  store: SceneStore;
  transport: SceneTransport;
  readOnly?: boolean;
  /** A guest's own draft: kept on this device only, until its owner signs in and it moves to their account. */
  localOnly?: boolean;
  /** Called with elements that came from elsewhere and should be shown. */
  onRemote(elements: SyncElement[]): void;
  /** Called with the board settings that were changed elsewhere, and only those. */
  onSettings?(changed: Record<string, unknown>): void;
  onStatus(status: SyncStatus): void;
  /** Elements this client just changed (for live broadcast to peers). */
  onLocalChange?(delta: SyncElement[]): void;
  /** After changes were stored on the server; `settings` when the board's settings were among them. */
  onPushed?(settings: boolean): void;
  pushDelayMs?: number;
  saveDelayMs?: number;
  pullPageSize?: number;
  maxPushBatch?: number;
}

/**
 * Local-first sync for one scene.
 * IndexedDB is written on every change; the server is a merge target that may be unreachable.
 */
export class SceneSync {
  private scene!: LocalScene;
  private byId = new Map<string, SyncElement>();
  /** Ids the editor has reported, so only those can be recorded as deleted when they vanish. */
  private shown = new Set<string>();
  /** The board settings as the editor last had them: only what differs from these was changed here. */
  private seen: Record<string, unknown> = {};
  /** Settings changed here that the server doesn't have yet. */
  private unsent = new Set<string>();
  private pushTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryDelay = FIRST_RETRY_MS;
  private firstUnsaved: number | undefined;
  private pushing: Promise<void> | null = null;
  private status: SyncStatus = { kind: "loading" };
  /** Why the last attempt failed; kept while retrying, so the state shown doesn't flicker. */
  private failure: SyncFailure | null = null;

  constructor(private readonly opts: SceneSyncOptions) {}

  get current(): Readonly<LocalScene> {
    return this.scene;
  }

  getStatus() {
    return this.status;
  }

  /** Load from IndexedDB (or create a fresh local scene). Does not touch the network. */
  async open(fallback: Pick<LocalScene, "name" | "folderId"> & { createdRemotely: boolean; /** As the server last had them. */ settings?: Record<string, unknown> }) {
    const stored = await this.opts.store.load(this.opts.sceneId);
    this.scene = stored ?? {
      id: this.opts.sceneId,
      name: fallback.name,
      folderId: fallback.folderId,
      elements: [],
      appState: {},
      cursor: 0,
      synced: {},
      createdRemotely: fallback.createdRemotely,
      updatedAt: Date.now(),
    };
    this.unsent = new Set(this.scene.appStateKeys ?? (this.scene.appStateDirty ? Object.keys(this.scene.appState) : []));
    this.scene.appState = { ...fallback.settings, ...this.scene.appState };
    this.seen = { ...this.scene.appState };
    this.byId = new Map(this.scene.elements.map((e) => [e.id, e]));
    if (!stored) await this.opts.store.save(this.scene);
    this.emitStatus();
    return this.scene;
  }

  pendingCount(): number {
    if (this.opts.readOnly) return 0;
    let n = 0;
    for (const el of this.byId.values()) if (!sameRevision(el, this.scene.synced[el.id])) n++;
    return n + (this.unsent.size ? 1 : 0) + (this.scene.createdRemotely ? 0 : 1);
  }

  /** Feed every editor change here. Cheap when nothing changed. */
  localChange(elements: readonly SyncElement[], appState?: Record<string, unknown>) {
    if (this.opts.readOnly) return;
    const delta: SyncElement[] = [];
    for (const el of elements) {
      this.shown.add(el.id);
      const prev = this.byId.get(el.id);
      if (prev && prev.version === el.version && prev.versionNonce === el.versionNonce) continue;
      // Copy: the editor mutates element objects in place, which would make the next comparison always equal.
      const copy = { ...el };
      this.byId.set(el.id, copy);
      delta.push(copy);
    }
    // The editor normally keeps deleted elements (isDeleted). If some vanished entirely
    // (e.g. "Open file" replaced the scene), record them as deletions so they don't come back.
    // Only elements the editor has shown: it legitimately hides some remote ones (a peer's zero-size shape mid-draw).
    if (elements.length < this.shown.size) {
      const present = new Set(elements.map((e) => e.id));
      for (const id of this.shown) {
        if (present.has(id)) continue;
        this.shown.delete(id);
        const el = this.byId.get(id);
        if (!el || el.isDeleted) continue;
        const tomb = { ...el, isDeleted: true, version: el.version + 1, versionNonce: randomNonce() };
        this.byId.set(id, tomb);
        delta.push(tomb);
      }
    }
    let changed = delta.length > 0;
    if (changed) this.opts.onLocalChange?.(delta);
    if (appState && this.settingsChange(appState)) changed = true;
    if (!changed) return;
    this.scheduleSave();
    this.schedulePush();
    this.emitStatus();
  }

  rename(name: string) {
    this.scene.name = name;
    this.scheduleSave();
  }

  /** Elements from a live peer broadcast. Their author persists them; we only display + remember. */
  receiveBroadcast(elements: SyncElement[]) {
    const accepted = this.mergeRemote(elements);
    if (accepted.length) {
      this.scheduleSave();
      this.opts.onRemote(accepted);
    }
  }

  /** Pull everything newer than our cursor, page by page. Resolves to whether the server answered. */
  async pull(): Promise<boolean> {
    if (!this.scene?.createdRemotely) return false;
    const limit = this.opts.pullPageSize ?? 1000;
    try {
      const settings = this.pullSettings();
      // Awaited below; if the elements fail first, that is the failure to report.
      settings.catch(() => {});
      const accepted: SyncElement[] = [];
      // Keyset paging: one push writes many rows with the same seq.
      let after: PullCursor = { seq: this.scene.cursor, id: "" };
      for (;;) {
        const page = await this.opts.transport.pull(this.opts.sceneId, after, limit);
        accepted.push(...this.mergeRemote(page.elements));
        const n = page.elements.length;
        if (n) after = { seq: page.seqs[n - 1], id: page.elements[n - 1].id };
        if (n < limit) break;
      }
      await settings;
      // Only advance the persisted cursor once every row up to it has been seen.
      this.scene.cursor = Math.max(this.scene.cursor, after.seq);
      await this.saveNow();
      if (accepted.length) this.opts.onRemote(dedupeLast(accepted));
      if (!this.pendingCount()) this.failure = null;
      else if (this.failure?.kind === "offline" || this.failure?.kind === "auth") {
        // The server answers again: send what was waiting.
        this.failure = null;
        this.schedulePush();
      }
      this.emitStatus();
      return true;
    } catch (err) {
      this.handleError(err);
      return false;
    }
  }

  /** Push now (also used on reconnect / before unload). */
  flush(): Promise<void> {
    clearTimeout(this.pushTimer);
    if (this.opts.readOnly || this.opts.localOnly) return Promise.resolve();
    if (this.pushing) return this.pushing.then(() => this.flush());
    this.pushing = this.doPush().finally(() => (this.pushing = null));
    return this.pushing;
  }

  /** Call when connectivity returns, or to try again now. */
  async reconnect() {
    this.retryDelay = FIRST_RETRY_MS;
    await this.retry();
  }

  /** Try again now if the last attempt failed. */
  async recover() {
    if (this.failure) await this.reconnect();
  }

  private async retry() {
    clearTimeout(this.retryTimer);
    await this.flush();
    // The push failed again, and its next retry is set: a pull would only fail the same way.
    if (this.failure && this.failure.kind !== "forbidden" && this.pendingCount()) return;
    await this.pull();
  }

  /** Write to IndexedDB immediately (e.g. on pagehide). */
  persist(): Promise<void> {
    return this.saveNow();
  }

  /** Stop timers and persist; the instance stays usable (React may remount the same board). */
  async pause() {
    clearTimeout(this.pushTimer);
    clearTimeout(this.retryTimer);
    await this.saveNow();
  }

  // -------------------------------------------------------------------------

  /**
   * Merge elements that exist elsewhere (server rows, push rejections, peer broadcasts).
   * They are all already persisted or owned by someone who will persist them, so they count as synced.
   * Returns the ones that replaced what we had and must be shown.
   */
  private mergeRemote(elements: SyncElement[]): SyncElement[] {
    const accepted: SyncElement[] = [];
    for (const remote of elements) {
      const known = this.scene.synced[remote.id];
      if (!known || wins(remote, known as SyncElement)) {
        this.scene.synced[remote.id] = { version: remote.version, versionNonce: remote.versionNonce };
      }
      const local = this.byId.get(remote.id);
      if (!local || wins(remote, local)) {
        this.byId.set(remote.id, remote);
        accepted.push(remote);
      }
    }
    return accepted;
  }

  /** Takes in the settings the editor has now. Returns whether any changed. */
  private settingsChange(now: Record<string, unknown>) {
    const next = { ...this.scene.appState };
    let changed = false;
    for (const [k, v] of Object.entries(now)) {
      const known = k in this.seen;
      if (known && same(v, this.seen[k])) continue;
      this.seen[k] = v;
      if (k in next && same(v, next[k])) continue;
      next[k] = v;
      changed = true;
      // One the board never had is only filled in with a default by the editor. It goes with the next real change.
      if (known || !this.scene.createdRemotely) this.unsent.add(k);
    }
    if (changed) this.scene.appState = next;
    return changed;
  }

  /** Brings in the settings the server has, except over those changed here that it doesn't have yet. */
  private async pullSettings() {
    const theirs = await this.opts.transport.settings(this.opts.sceneId);
    const mine = this.scene.appState;
    const changed = Object.entries(theirs ?? {}).filter(([k, v]) => !this.unsent.has(k) && !(k in mine && same(v, mine[k])));
    if (!changed.length) return;
    this.scene.appState = { ...mine, ...Object.fromEntries(changed) };
    this.opts.onSettings?.(Object.fromEntries(changed));
  }

  private async doPush() {
    if (!this.scene) return;
    const dirty = [...this.byId.values()].filter((el) => !sameRevision(el, this.scene.synced[el.id]));
    if (!dirty.length && !this.unsent.size && this.scene.createdRemotely) {
      this.emitStatus();
      return;
    }
    if (!this.failure) this.setStatus({ kind: "syncing", count: this.pendingCount() });
    try {
      if (!this.scene.createdRemotely) {
        await this.opts.transport.createScene(this.scene);
        this.scene.createdRemotely = true;
      } else if (this.unsent.size) {
        // The server keeps the settings as one: what others changed has to be in it too.
        await this.pullSettings();
      }
      let settings = false;
      const batch = this.opts.maxPushBatch ?? 500;
      for (let i = 0; i < Math.max(dirty.length, 1); i += batch) {
        const chunk = dirty.slice(i, i + batch);
        const sending = i === 0 ? [...this.unsent] : [];
        const sendAppState = sending.length ? this.scene.appState : null;
        if (!chunk.length && !sendAppState) break;
        const { rejected } = await this.opts.transport.push(this.opts.sceneId, chunk, sendAppState);
        for (const el of chunk) this.scene.synced[el.id] = { version: el.version, versionNonce: el.versionNonce };
        // Changed again while this was on its way: still to be sent.
        if (sendAppState) {
          settings = true;
          for (const k of sending) if (same(this.scene.appState[k], sendAppState[k])) this.unsent.delete(k);
        }
        if (rejected.length) {
          const accepted = this.mergeRemote(rejected);
          if (accepted.length) this.opts.onRemote(accepted);
        }
      }
      this.retryDelay = FIRST_RETRY_MS;
      this.failure = null;
      // The server has it; a full or closed local database is no failed save.
      await this.saveNow().catch(() => {});
      this.emitStatus();
      this.opts.onPushed?.(settings);
    } catch (err) {
      await this.saveNow().catch(() => {});
      this.handleError(err);
    }
  }

  private handleError(err: unknown) {
    this.failure = failureOf(err);
    this.emitStatus();
    clearTimeout(this.retryTimer);
    // Confirmed by the server: the next edit, or "Try again", asks once more.
    if (this.failure.kind === "forbidden") return;
    this.retryTimer = setTimeout(() => void this.retry(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, LAST_RETRY_MS);
  }

  private schedulePush() {
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => void this.flush(), this.opts.pushDelayMs ?? 400);
  }

  /** Debounced, but never postponed more than a second by a steady stream of changes. */
  private scheduleSave() {
    const now = Date.now();
    this.firstUnsaved ??= now;
    clearTimeout(this.saveTimer);
    const delay = Math.min(this.opts.saveDelayMs ?? 250, Math.max(0, this.firstUnsaved + 1000 - now));
    this.saveTimer = setTimeout(() => void this.saveNow(), delay);
  }

  private async saveNow() {
    clearTimeout(this.saveTimer);
    this.firstUnsaved = undefined;
    if (!this.scene) return;
    this.scene.elements = [...this.byId.values()].sort(byIndex);
    this.scene.updatedAt = Date.now();
    this.scene.appStateKeys = [...this.unsent];
    this.scene.appStateDirty = this.unsent.size > 0;
    await this.opts.store.save(this.scene);
  }

  private emitStatus() {
    if (this.opts.readOnly) return this.setStatus({ kind: "readonly" });
    const count = this.pendingCount();
    if (this.failure) return this.setStatus({ ...this.failure, count });
    this.setStatus(count ? { kind: "pending", count } : { kind: "synced" });
  }

  private setStatus(s: SyncStatus) {
    this.status = s;
    this.opts.onStatus(s);
  }
}

function randomNonce() {
  return Math.floor(Math.random() * 2 ** 31);
}

function dedupeLast(elements: SyncElement[]) {
  const m = new Map<string, SyncElement>();
  for (const e of elements) m.set(e.id, e);
  return [...m.values()];
}
