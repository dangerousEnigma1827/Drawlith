import type { Peer } from "@/features/sync/realtime";
import type { SyncStatus } from "@/features/sync/scene-sync";

const LABEL: Record<SyncStatus["kind"], string> = {
  loading: "Opening…",
  pending: "Saved on this device",
  syncing: "Saving…",
  synced: "Saved",
  offline: "Offline, saved on this device",
  error: "Couldn't save · retrying",
  forbidden: "Not saved · no access",
  readonly: "View only",
};

const DOT: Record<SyncStatus["kind"], string> = {
  loading: "bg-pencil",
  pending: "bg-highlight",
  syncing: "bg-highlight animate-pulse",
  synced: "bg-emerald-600",
  offline: "bg-pencil",
  error: "bg-danger",
  forbidden: "bg-danger",
  readonly: "bg-pencil",
};

/** Always-visible save state, plus who else is here. */
export function SyncPill({ status, peers }: { status: SyncStatus; peers: Peer[] }) {
  const count = "count" in status && status.count > 0 ? status.count : 0;
  const detail =
    status.kind === "error" || status.kind === "forbidden"
      ? status.message
      : count
        ? `${count} change${count === 1 ? "" : "s"} waiting to sync`
        : undefined;
  return (
    <div className="flex items-center gap-2">
      {peers.length > 0 && (
        <div className="flex -space-x-1.5" aria-label={`${peers.length} other ${peers.length === 1 ? "person" : "people"} here`}>
          {peers.slice(0, 4).map((p) => (
            <span
              key={p.sessionId}
              title={p.name}
              className="grid size-7 place-items-center rounded-full text-[11px] font-semibold text-white ring-2 ring-[var(--island-bg-color,white)]"
              style={{ background: p.color }}
            >
              {p.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
          {peers.length > 4 && (
            <span className="grid size-7 place-items-center rounded-full bg-pencil text-[11px] font-semibold text-white">
              +{peers.length - 4}
            </span>
          )}
        </div>
      )}
      <div
        role="status"
        aria-live="polite"
        title={detail}
        className="flex h-9 items-center gap-2 rounded-lg bg-[var(--island-bg-color)] px-3 text-[13px] text-[var(--text-primary-color)] shadow-[var(--shadow-island)]"
      >
        <span className={`size-2 rounded-full ${DOT[status.kind]}`} aria-hidden="true" />
        {LABEL[status.kind]}
      </div>
    </div>
  );
}
