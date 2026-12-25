"use client";

import { useState } from "react";
import type { SyncStatus } from "@/features/sync/scene-sync";
import { IconButton } from "@/ui/button";
import { Icon } from "@/ui/icons";

type Trouble = Extract<SyncStatus, { kind: "offline" | "auth" | "error" | "forbidden" }>;

export function troubleOf(status: SyncStatus): Trouble | null {
  return status.kind === "offline" || status.kind === "auth" || status.kind === "error" || status.kind === "forbidden" ? status : null;
}

/**
 * Whether the save notice is open. It opens by itself once, and only when editing was really taken
 * away; anything that mends itself waits behind the save state. It is gone as soon as saving works.
 */
export function useSaveNotice(status: SyncStatus) {
  const kind = troubleOf(status)?.kind ?? null;
  const [notice, setNotice] = useState<{ kind: Trouble["kind"] | null; open: boolean }>({ kind: null, open: false });
  if (notice.kind !== kind) setNotice({ kind, open: kind === "forbidden" });
  return {
    open: notice.open && notice.kind === kind,
    toggle: () => setNotice({ kind, open: !notice.open }),
    close: () => setNotice({ kind, open: false }),
  };
}

const KEPT = "Your changes are kept on this device";

function explain(s: Trouble) {
  if (s.kind === "offline") return `The server can't be reached. ${KEPT} and save by themselves once it can.`;
  if (s.kind === "auth") return `Your sign-in is being renewed. ${KEPT} and save once it is. If this stays, reload the page.`;
  if (s.kind === "error") return `Saving didn't work (${s.message}). ${KEPT}, and Drawlith keeps trying.`;
  return `You can't edit here anymore: your access was removed, or this was deleted. ${KEPT}.`;
}

/** What is wrong with saving, and what can be done about it. Closing it changes nothing about the save. */
export function SaveNotice({ status, onRetry, onDownload, onClose }: { status: SyncStatus; onRetry(): Promise<void>; onDownload(): void; onClose(): void }) {
  const [trying, setTrying] = useState(false);
  const trouble = troubleOf(status);
  if (!trouble) return null;
  const button = "h-9 shrink-0 rounded-[8px] px-3 font-semibold outline-none focus-visible:outline-2 focus-visible:outline-cobalt disabled:opacity-60";
  return (
    <div
      role="alert"
      className="rise fixed inset-x-0 top-16 z-50 mx-auto flex w-fit max-w-[min(92vw,720px)] items-start gap-3 rounded-[12px] bg-inst py-2 pr-2 pl-4 text-[14px] text-on-inst shadow-inst"
    >
      <Icon name={trouble.kind === "offline" || trouble.kind === "auth" ? "cloudOff" : "alert"} size={18} className="mt-2 shrink-0" />
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <p className="min-w-0 flex-[1_1_260px] py-1.5 [overflow-wrap:anywhere]">{explain(trouble)}</p>
        <button
          type="button"
          disabled={trying}
          onClick={() => {
            setTrying(true);
            void onRetry().finally(() => setTrying(false));
          }}
          className={`${button} bg-cobalt text-on-cobalt hover:bg-cobalt-hover`}
        >
          {trying ? "Trying…" : "Try again"}
        </button>
        <button type="button" onClick={onDownload} className={`${button} hover:bg-inst-2`}>
          Download a copy
        </button>
      </div>
      <IconButton tone="inst" icon="close" label="Close" size={36} onPress={onClose} />
    </div>
  );
}
