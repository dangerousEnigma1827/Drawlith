import type { Peer } from "@/features/sync/realtime";
import type { SyncStatus } from "@/features/sync/scene-sync";
import { Icon, type IconName } from "@/ui/icons";

const LABEL: Record<SyncStatus["kind"], string> = {
  loading: "Opening",
  pending: "Saved on this device",
  syncing: "Saving",
  synced: "Saved",
  offline: "Offline",
  error: "Not saved",
  forbidden: "Not saved",
  readonly: "View only",
};

const GLYPH: Record<SyncStatus["kind"], IconName> = {
  loading: "cloud",
  pending: "cloud",
  syncing: "cloud",
  synced: "cloud",
  offline: "cloudOff",
  error: "alert",
  forbidden: "alert",
  readonly: "eye",
};

/** The save state, always in view, in plain words. Details are in the tooltip and for screen readers. */
export function SyncState({ status, compact }: { status: SyncStatus; compact?: boolean }) {
  const count = "count" in status && status.count > 0 ? status.count : 0;
  const detail =
    status.kind === "error"
      ? `${status.message}. Retrying; your changes are kept on this device.`
      : status.kind === "forbidden"
        ? "You no longer have access to save here. Your changes are kept on this device."
        : status.kind === "offline"
          ? `${count ? `${count} change${count === 1 ? "" : "s"}` : "Changes"} saved on this device; they sync when you're back online.`
          : count
            ? `${count} change${count === 1 ? "" : "s"} waiting to sync`
            : undefined;
  const bad = status.kind === "error" || status.kind === "forbidden";
  return (
    <div
      role="status"
      aria-live="polite"
      title={detail}
      className={`flex h-8 items-center gap-1.5 px-1.5 text-[13px] ${bad ? "text-danger" : "text-muted"}`}
    >
      <Icon name={GLYPH[status.kind]} size={18} className={status.kind === "syncing" ? "animate-pulse" : ""} />
      <span className={compact ? "sr-only" : ""}>{LABEL[status.kind]}</span>
      {detail && <span className="sr-only">{detail}</span>}
    </div>
  );
}

export function Presence({ peers }: { peers: Peer[] }) {
  if (!peers.length) return null;
  return (
    <ul className="flex -space-x-1" aria-label={`${peers.length} other ${peers.length === 1 ? "person" : "people"} here`}>
      {peers.slice(0, 4).map((p) => (
        <li
          key={p.sessionId}
          title={p.name}
          className="grid size-7 place-items-center rounded-full text-[11px] font-semibold text-white ring-2 ring-bed"
          style={{ background: p.color }}
        >
          <span aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>
          <span className="sr-only">{p.name}</span>
        </li>
      ))}
      {peers.length > 4 && (
        <li className="grid size-7 place-items-center rounded-full bg-muted text-[11px] font-semibold text-bed ring-2 ring-bed">
          +{peers.length - 4}
        </li>
      )}
    </ul>
  );
}
