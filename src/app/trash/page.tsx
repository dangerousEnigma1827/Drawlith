"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { deleteForever, loadTrash, restoreItems, type FolderItem, type SceneItem } from "@/features/scenes/api";
import { isGuest, useSession } from "@/lib/session";
import { Button } from "@/ui/button";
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

  const act = async (keys: string[], action: "restore" | "delete") => {
    if (!keys.length) return;
    if (action === "delete" && !confirm(`Delete ${keys.length} item${keys.length === 1 ? "" : "s"} forever? This can't be undone.`)) return;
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

  return (
    <main className="mx-auto max-w-3xl px-5 py-6 md:py-10">
      <Link href="/" className="inline-flex items-center gap-1 rounded-[3px] text-[13px] text-muted hover:text-ink">
        <Icon name="back" size={16} />
        All boards
      </Link>
      <div className="mt-4 mb-1 flex flex-wrap items-end gap-3">
        <h1 className="flex-1 text-[28px] leading-9 font-semibold tracking-[-0.02em]">Trash</h1>
        {allKeys.length > 0 && (
          <Button variant="danger" disabled={busy} onClick={() => act(allKeys, "delete")}>
            Empty trash
          </Button>
        )}
      </div>
      <p className="mb-6 text-[13px] text-muted">Items are deleted forever {RETENTION_DAYS} days after you move them here.</p>
      {error && (
        <p role="alert" className="mb-4 text-[13px] text-danger">
          {error}
        </p>
      )}
      {rows === null ? (
        <p aria-busy="true" className="text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        !error && (
          <div className="border-y border-rule py-10 text-center">
            <p className="text-[15px] font-semibold">The trash is empty.</p>
            <p className="mt-1 text-[13px] text-muted">Boards and folders you delete wait here for {RETENTION_DAYS} days.</p>
          </div>
        )
      ) : (
        <>
          <div className="mb-2 flex items-center gap-2 text-[13px]">
            <label className="flex items-center gap-2 px-3 py-2">
              <input
                type="checkbox"
                className="size-4 accent-[var(--ink)]"
                checked={selected.size === rows.length}
                onChange={(e) => setSelected(new Set(e.target.checked ? allKeys : []))}
              />
              Select all
            </label>
            {selected.size > 0 && (
              <>
                <Button disabled={busy} onClick={() => act([...selected], "restore")}>
                  Restore {selected.size}
                </Button>
                <Button variant="danger" disabled={busy} onClick={() => act([...selected], "delete")}>
                  Delete {selected.size} forever
                </Button>
              </>
            )}
          </div>
          <ul className="divide-y divide-rule border-y border-rule">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-3 px-3 py-3">
                <input
                  type="checkbox"
                  aria-label={`Select ${r.name}`}
                  className="size-4 accent-[var(--ink)]"
                  checked={selected.has(r.key)}
                  onChange={() =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      if (next.has(r.key)) next.delete(r.key);
                      else next.add(r.key);
                      return next;
                    })
                  }
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">
                    {r.name}
                    {r.kind === "folder" && <span className="ml-2 text-[13px] font-normal text-muted">Folder and its contents</span>}
                  </p>
                  <p className="text-[13px] text-muted">
                    Deleted {fmt.format(new Date(r.deletedAt))}, {r.daysLeft} days left
                  </p>
                </div>
                <Button variant="outline" icon="restore" disabled={busy} onClick={() => act([r.key], "restore")}>
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
