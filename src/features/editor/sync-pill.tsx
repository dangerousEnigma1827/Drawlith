"use client";

import { Button as AriaButton, Focusable, TooltipTrigger } from "react-aria-components";
import type { Peer } from "@/features/sync/realtime";
import type { SyncStatus } from "@/features/sync/scene-sync";
import { Tip } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";
import { troubleOf } from "./save-notice";

const LABEL: Record<SyncStatus["kind"], string> = {
  loading: "Opening",
  pending: "Saved on this device",
  syncing: "Saving",
  synced: "Saved",
  offline: "Offline",
  auth: "Reconnecting",
  error: "Not saved",
  forbidden: "Not saved",
  readonly: "View only",
};

const GLYPH: Record<SyncStatus["kind"], IconName> = {
  loading: "cloud",
  pending: "cloud",
  syncing: "cloud",
  synced: "check",
  offline: "cloudOff",
  auth: "cloudOff",
  error: "alert",
  forbidden: "alert",
  readonly: "eye",
};

/**
 * The save state, always in view, in plain words. The tooltip says what it means for your work;
 * when saving is in trouble, pressing it opens what can be done (the save notice).
 */
export function SyncState({ status, compact, onOpen }: { status: SyncStatus; compact?: boolean; onOpen?: () => void }) {
  const count = "count" in status && status.count > 0 ? status.count : 0;
  const detail =
    status.kind === "error"
      ? `${status.message}. Retrying; your changes are kept on this device.`
      : status.kind === "forbidden"
        ? "You no longer have access to save here. Your changes are kept on this device."
        : status.kind === "auth"
          ? "Your sign-in is being renewed. Your changes are kept on this device and save once it is."
          : status.kind === "offline"
            ? `${count ? `${count} change${count === 1 ? "" : "s"}` : "Changes"} saved on this device. They sync when you're back online.`
            : count
              ? `${count} change${count === 1 ? "" : "s"} waiting to sync.`
              : undefined;
  const bad = status.kind === "error" || status.kind === "forbidden";
  const warn = status.kind === "offline" || status.kind === "auth" || status.kind === "pending";
  // A refresh that failed with nothing waiting: every change of yours is saved.
  const label = status.kind === "error" && !count ? "Not up to date" : LABEL[status.kind];
  const look = `flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] px-2 text-[13px] font-medium outline-none focus-visible:outline-2 focus-visible:outline-cobalt ${
    bad ? "text-danger" : warn ? "text-on-inst" : "text-on-inst-muted"
  }`;
  const content = (
    <>
      <Icon name={GLYPH[status.kind]} size={18} className={status.kind === "syncing" ? "animate-pulse" : ""} />
      <span className={compact ? "sr-only" : ""}>{label}</span>
      {detail && <span className="sr-only">{detail}</span>}
    </>
  );
  if (onOpen && troubleOf(status))
    return (
      <div role="status" aria-live="polite">
        <TooltipTrigger delay={250} closeDelay={0}>
          <AriaButton onPress={onOpen} className={`${look} data-[hovered]:bg-inst-2`}>
            {content}
          </AriaButton>
          <Tip placement="bottom" title={label} hint={detail} />
        </TooltipTrigger>
      </div>
    );
  return (
    <TooltipTrigger delay={250} closeDelay={0}>
      <Focusable>
        <div
          role="status"
          aria-live="polite"
          tabIndex={0}
          className={look}
        >
          {content}
        </div>
      </Focusable>
      <Tip placement="bottom" title={label} hint={detail ?? (status.kind === "synced" ? "Every change is saved to your account." : undefined)} />
    </TooltipTrigger>
  );
}

export function Presence({ peers }: { peers: Peer[] }) {
  if (!peers.length) return null;
  return (
    <ul className="flex shrink-0 -space-x-1.5 px-1" aria-label={`${peers.length} other ${peers.length === 1 ? "person" : "people"} here`}>
      {peers.slice(0, 4).map((p) => (
        <li
          key={p.sessionId}
          title={p.name}
          className="grid size-7 place-items-center rounded-full text-[13px] font-semibold text-white ring-2 ring-inst"
          style={{ background: p.color }}
        >
          <span aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>
          <span className="sr-only">{p.name}</span>
        </li>
      ))}
      {peers.length > 4 && (
        <li className="grid size-7 place-items-center rounded-full bg-inst-2 text-[13px] font-semibold text-on-inst ring-2 ring-inst">+{peers.length - 4}</li>
      )}
    </ul>
  );
}
