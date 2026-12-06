"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { deleteForever, loadTrash, restoreItems, type FolderItem, type SceneItem } from "@/features/scenes/api";
import { isGuest, useSession } from "@/lib/session";
import { AppBand } from "@/features/scenes/app-band";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { Splash } from "@/ui/splash";

const RETENTION_DAYS = 30;
const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

type Row = { key: string; kind: "folder" | "board"; id: string; name: string; deletedAt: string; daysLeft: number };

export default function TrashPage() {
  const session = useSession();
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.status === "signed-out" || (session.status === "signed-in" && isGuest(session.session))) router.replace("/login");
  }, [session, router]);

  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (session.status !== "signed-in") return;
    let alive = true;
    loadTrash()
      .then((t) => {
        if (!alive) return;
      const toRow = (kind: Row["kind"]) => (x: FolderItem | SceneItem) => ({
        key: `${kind}:${x.id}`,
        kind,
        id: x.id,
        name: x.name,
        deletedAt: x.deletedAt ?? new Date().toISOString(),
        daysLeft: Math.max(0, RETENTION_DAYS - Math.floor((Date.now() - new Date(x.deletedAt ?? Date.now()).getTime()) / 86400000)),
      });
        setRows([...t.folders.map(toRow("folder")), ...t.scenes.map(toRow("board"))].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)));
        setError(null);
      })
      .catch(() => {
        if (!alive) return;
        setRows([]);
        setError("The trash needs a connection. Try again when you're online.");
      });
    return () => {
      alive = false;
    };
  }, [session.status, version]);

  // Deleting forever asks first, in our own dialog.
  const [confirming, setConfirming] = useState<string[] | null>(null);

  const act = async (keys: string[], action: "restore" | "delete") => {
    if (!keys.length) return;
    const pick = (kind: Row["kind"]) => rows!.filter((r) => keys.includes(r.key) && r.kind === kind).map((r) => r.id);
    setBusy(true);
    try {
      if (action === "restore") await restoreItems(pick("folder"), pick("board"));
      else await deleteForever(pick("folder"), pick("board"));
      setSelected(new Set());
    } catch {
      setError("That didn't work. Check your connection and try again.");
    }
    setBusy(false);
    setVersion((v) => v + 1);
  };

  if (session.status !== "signed-in") return <Splash busy title="Loading trash…" />;
  const allKeys = rows?.map((r) => r.key) ?? [];
  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBand email={session.session.user.email ?? ""} onNew={() => router.push(`/board?id=${crypto.randomUUID()}&new=1`)} />
      <main className="mx-auto w-full max-w-[880px] px-4 pt-8 pb-28 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1 rounded-[6px] text-[14px] text-muted hover:text-ink">
          <Icon name="back" size={16} />
          All boards
        </Link>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="display text-[32px] leading-10 font-semibold">Trash</h1>
            <p className="mt-1 text-[14px] text-muted">Boards and folders here are deleted forever {RETENTION_DAYS} days after you move them.</p>
          </div>
          {allKeys.length > 0 && (
            <Button variant="danger" icon="trash" disabled={busy} onClick={() => setConfirming(allKeys)}>
              Empty trash
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-6 flex items-center gap-2 rounded-[10px] bg-paper-2 px-4 py-3 text-[14px]">
            <Icon name="alert" size={18} className="shrink-0 text-danger" />
            {error}
          </p>
        )}
        {rows === null ? (
          <ul aria-busy="true" aria-label="Loading trash" className="mt-8">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex h-16 animate-pulse items-center gap-4 pl-11">
                <span className="h-3.5 w-1/3 rounded-full bg-paper-2" />
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          !error && (
            <div className="mt-10 flex items-center gap-5">
              <span className="grid size-16 shrink-0 place-items-center rounded-[12px] bg-paper-2 text-muted">
                <Icon name="trash" size={28} />
              </span>
              <div>
                <p className="display text-[20px] leading-7 font-semibold">The trash is empty.</p>
                <p className="mt-1 text-[15px] text-muted">Boards and folders you delete wait here for {RETENTION_DAYS} days, so you can change your mind.</p>
              </div>
            </div>
          )
        ) : (
          <>
            <label className="mt-6 mb-1 flex h-10 w-fit cursor-pointer items-center gap-3 px-2 text-[14px] text-muted">
              <input
                type="checkbox"
                className="size-[18px] accent-[var(--cobalt)]"
                checked={selected.size === rows.length}
                onChange={(e) => setSelected(new Set(e.target.checked ? allKeys : []))}
              />
              Select all
            </label>
            <ul>
              {rows.map((r) => (
                <li key={r.key} className={`flex min-h-16 items-center gap-3 rounded-[10px] px-2 ${selected.has(r.key) ? "bg-cobalt-soft" : "hover:bg-paper-2"}`}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.name}`}
                    className="ml-1.5 size-[18px] shrink-0 accent-[var(--cobalt)]"
                    checked={selected.has(r.key)}
                    onChange={() => toggle(r.key)}
                  />
                  <span className="ml-1 grid h-10 w-10 shrink-0 place-items-center rounded-[6px] bg-paper-3 text-muted">
                    <Icon name={r.kind === "folder" ? "folder" : "boards"} size={18} />
                  </span>
                  <div className="min-w-0 flex-1 py-2">
                    <p className="truncate text-[15px] font-semibold">{r.name}</p>
                    <p className="text-[13px] text-muted">
                      {r.kind === "folder" ? "Folder and everything in it · " : ""}Deleted {fmt.format(new Date(r.deletedAt))} ·{" "}
                      <span className={r.daysLeft <= 3 ? "font-medium text-danger" : ""}>
                        {r.daysLeft === 0 ? "goes today" : `${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} left`}
                      </span>
                    </p>
                  </div>
                  <Button variant="quiet" icon="restore" disabled={busy} onClick={() => act([r.key], "restore")}>
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>

      {selected.size > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-3">
          <div role="toolbar" aria-label="Selected items" className="rise pointer-events-auto flex items-center gap-1 rounded-[12px] bg-inst p-1.5 pl-4 text-[14px] text-on-inst shadow-inst">
            <span className="mr-2 font-semibold whitespace-nowrap tabular-nums">{selected.size} selected</span>
            <button type="button" disabled={busy} onClick={() => act([...selected], "restore")} className={bulk}>
              <Icon name="restore" size={18} />
              Restore
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming([...selected])} className={bulk}>
              <Icon name="trash" size={18} />
              Delete forever
            </button>
            <span aria-hidden="true" className="mx-1 h-6 w-px bg-inst-rule" />
            <button type="button" aria-label="Clear selection" onClick={() => setSelected(new Set())} className={`${bulk} px-2`}>
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
      )}

      {confirming && (
        <Dialog
          title={`Delete ${confirming.length} item${confirming.length === 1 ? "" : "s"} forever?`}
          description="They can't be restored afterwards, and anyone you shared them with loses access."
          size="sm"
          onClose={() => setConfirming(null)}
          footer={
            <>
              <Button variant="quiet" autoFocus onClick={() => setConfirming(null)}>
                Keep them
              </Button>
              <Button
                variant="danger-solid"
                disabled={busy}
                onClick={async () => {
                  const keys = confirming;
                  setConfirming(null);
                  await act(keys, "delete");
                }}
              >
                Delete forever
              </Button>
            </>
          }
        >
          {null}
        </Dialog>
      )}
    </div>
  );
}

const bulk =
  "flex h-9 items-center gap-2 rounded-[8px] px-3 font-medium whitespace-nowrap outline-none hover:bg-inst-2 focus-visible:outline-2 focus-visible:outline-cobalt disabled:opacity-40";
