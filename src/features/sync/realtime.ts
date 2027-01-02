"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import type { SyncElement } from "./merge";

export interface Peer {
  sessionId: string;
  userId: string;
  name: string;
  color: string;
}

export interface PointerMessage {
  sessionId: string;
  x: number;
  y: number;
  tool: "pointer" | "laser";
  button: "down" | "up";
  selectedElementIds?: Record<string, true>;
}

export interface RealtimeHandlers {
  onPeers(peers: Peer[]): void;
  onPointer(msg: PointerMessage): void;
  onElements(elements: SyncElement[]): void;
  /** A peer changed things outside normal editing (e.g. restored a version): pull from the server. */
  onPullHint(): void;
  onConnection(connected: boolean): void;
}

const PALETTE = ["#e8590c", "#1971c2", "#2f9e44", "#9c36b5", "#c2255c", "#0c8599", "#f08c00", "#5f3dc4"];

export function colorFor(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

/** Broadcast payloads above this are replaced by a pull hint (server limit is larger, but be safe). */
const MAX_BROADCAST_BYTES = 200_000;
/** A drag changes things on every frame; others see it at this pace, each time with the newest of each element. */
const BROADCAST_EVERY_MS = 50;

/**
 * Two private channels per scene, authorised by RLS on realtime.messages:
 *   scene:<id>       presence + cursors, any viewer may send
 *   scene-edit:<id>  element deltas, only editors may send
 */
export async function joinScene(sceneId: string, me: Peer, canEdit: boolean, h: RealtimeHandlers) {
  const sb = supabase();
  await sb.realtime.setAuth();
  // Only send over joined sockets; anything missed is recovered by push/pull.
  let roomJoined = false;
  let editsJoined = false;

  const room: RealtimeChannel = sb.channel(`scene:${sceneId}`, {
    config: { private: true, broadcast: { self: false }, presence: { key: me.sessionId } },
  });
  room
    .on("presence", { event: "sync" }, () => {
      const state = room.presenceState<Peer>();
      h.onPeers(Object.values(state).flatMap((metas) => metas.slice(0, 1)).filter((p) => p.sessionId !== me.sessionId));
    })
    .on("broadcast", { event: "pointer" }, ({ payload }) => h.onPointer(payload as PointerMessage))
    .subscribe(async (status) => {
      roomJoined = status === "SUBSCRIBED";
      h.onConnection(roomJoined);
      if (status === "SUBSCRIBED") await room.track(me);
    });

  const edits: RealtimeChannel = sb.channel(`scene-edit:${sceneId}`, {
    config: { private: true, broadcast: { self: false } },
  });
  const waiting = new Map<string, SyncElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastSent = -Infinity;
  const sendWaiting = () => {
    clearTimeout(timer);
    timer = undefined;
    // A connection that just dropped: it goes out when it is back.
    if (!waiting.size || !editsJoined) return;
    const elements = [...waiting.values()];
    waiting.clear();
    lastSent = performance.now();
    void edits.send({ type: "broadcast", event: "elements", payload: { elements } });
  };

  edits
    .on("broadcast", { event: "elements" }, ({ payload }) => {
      const els = (payload as { elements?: unknown }).elements;
      if (Array.isArray(els)) h.onElements(els as SyncElement[]);
    })
    .on("broadcast", { event: "pull" }, () => h.onPullHint())
    .subscribe((status) => {
      editsJoined = status === "SUBSCRIBED";
      // Missed deltas while disconnected are recovered by pulling.
      if (!editsJoined) return;
      sendWaiting();
      h.onPullHint();
    });

  let lastPointer = 0;
  return {
    sendPointer(msg: Omit<PointerMessage, "sessionId">) {
      const now = performance.now();
      if (!roomJoined || now - lastPointer < 40) return;
      lastPointer = now;
      void room.send({ type: "broadcast", event: "pointer", payload: { ...msg, sessionId: me.sessionId } });
    },
    /** Returns false when the delta is too large to broadcast; send a pull hint after pushing instead. */
    sendElements(elements: SyncElement[]): boolean {
      if (!canEdit || !elements.length) return true;
      for (const e of elements) waiting.set(e.id, e);
      if (!editsJoined || JSON.stringify([...waiting.values()]).length > MAX_BROADCAST_BYTES) {
        waiting.clear();
        return false;
      }
      const wait = lastSent + BROADCAST_EVERY_MS - performance.now();
      if (wait <= 0) sendWaiting();
      else timer ??= setTimeout(sendWaiting, wait);
      return true;
    },
    /** Sends what waits for its turn, before the page goes. */
    flush: sendWaiting,
    sendPullHint() {
      if (canEdit && editsJoined) void edits.send({ type: "broadcast", event: "pull", payload: {} });
    },
    async leave() {
      sendWaiting();
      await sb.removeChannel(room);
      await sb.removeChannel(edits);
    },
  };
}

export type SceneRoom = Awaited<ReturnType<typeof joinScene>>;
