"use client";

import { exportToSvg, restoreElements } from "@excalidraw/excalidraw";
import { useCallback, useEffect, useState } from "react";
import { SceneFiles } from "@/features/sync/files";
import { byIndex, type SyncElement } from "@/features/sync/merge";
import { supabase } from "@/lib/supabase/client";
import { Button, Field } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { isHiddenLayer } from "./hidden";
import { flattenRichBlocks } from "@/features/docs/rich-flatten";

type Version = { id: string; label: string | null; created_at: string; element_count: number };

const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const day = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const diff = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : day.format(d);
}

export function HistoryPanel({
  sceneId,
  onClose,
  onRestored,
  flush,
  doc,
}: {
  /** For a document page: how to show an old version (as HTML) and write it back. */
  doc?: { preview(snapshotId: string): Promise<string>; restore(snapshotId: string): Promise<void> };
  sceneId: string;
  onClose(): void;
  onRestored(): Promise<void>;
  flush(): Promise<void>;
}) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [rendered, setRendered] = useState<{ id: string; url: string } | null>(null);
  const [html, setHtml] = useState<{ id: string; html: string } | null>(null);
  const noun = doc ? "document" : "board";
  const preview = rendered && rendered.id === selected ? rendered.url : null;
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  /** The version that couldn't be shown. */
  const [broken, setBroken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Restoring asks once more, in the footer, instead of a browser confirm.
  const [confirming, setConfirming] = useState(false);

  const fetchVersions = useCallback(async () => {
    const { data, error } = await supabase()
      .from("scene_snapshots")
      .select("id, label, created_at, element_count")
      .eq("scene_id", sceneId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data as Version[]) ?? [];
  }, [sceneId]);
  const load = async () => setVersions(await fetchVersions().catch(() => []));

  useEffect(() => {
    let alive = true;
    // Push pending edits first so the list includes what's on screen.
    void flush()
      .then(fetchVersions)
      .then((v) => {
        if (!alive) return;
        setVersions(v);
        if (v[0]) setSelected((cur) => cur ?? v[0].id);
      })
      .catch(() => alive && (setVersions([]), setError("Version history needs a connection.")));
    return () => {
      alive = false;
    };
  }, [flush, fetchVersions]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    const failed = () => !cancelled && setBroken(selected);
    if (doc) {
      void doc.preview(selected).then((h) => !cancelled && setHtml({ id: selected, html: h }), failed);
      return () => {
        cancelled = true;
      };
    }
    void (async () => {
      const { data } = await supabase().from("scene_snapshots").select("elements, app_state").eq("id", selected).single();
      if (cancelled) return;
      if (!data) return failed();
      const elements = restoreElements((data.elements as unknown as SyncElement[]).sort(byIndex) as never, null).filter((e) => !e.isDeleted && !isHiddenLayer(e));
      const imageIds = elements.flatMap((e) => (e.type === "image" && e.fileId ? [e.fileId] : []));
      const files = await new SceneFiles(sceneId, false).load(imageIds);
      const svg = await exportToSvg({
        elements: flattenRichBlocks(elements),
        files: Object.fromEntries(files.map((f) => [f.id, f])),
        appState: { ...(data.app_state as object), exportBackground: true, exportWithDarkMode: false },
        exportPadding: 16,
      });
      // Shown through <img>, so nothing inside the SVG can run.
      const url = URL.createObjectURL(new Blob([svg.outerHTML], { type: "image/svg+xml" }));
      if (cancelled) URL.revokeObjectURL(url);
      else setRendered((old) => (old && URL.revokeObjectURL(old.url), { id: selected, url }));
    })().catch(failed);
    return () => {
      cancelled = true;
    };
  }, [selected, sceneId, doc]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setBusy(true);
    await flush();
    const { error } = await supabase().rpc("create_named_version", { p_scene: sceneId, p_label: label.trim() });
    setBusy(false);
    if (error) return setError(error.message);
    setLabel("");
    await load();
  };

  const restore = async () => {
    if (!selected) return;
    setConfirming(false);
    setBusy(true);
    await flush();
    const { error } = doc
      ? await supabase()
          .rpc("create_named_version", { p_scene: sceneId, p_label: "Before restore" })
          .then(async (r) => (r.error ? r : (await doc.restore(selected), { error: null })))
      : await supabase().rpc("restore_snapshot", { p_snapshot: selected });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    await onRestored();
    setBusy(false);
    onClose();
  };

  const days: [string, Version[]][] = [];
  for (const v of versions ?? []) {
    const d = dayLabel(v.created_at);
    if (days.at(-1)?.[0] === d) days.at(-1)![1].push(v);
    else days.push([d, [v]]);
  }
  const chosen = versions?.find((v) => v.id === selected);
  const note = (working: string) => (!selected ? "Choose a version to see it here." : broken === selected ? "This version can't be shown right now. Check your connection, then choose it again." : working);

  return (
    <Dialog
      title="Version history"
      description={`Drawlith keeps a version every 15 minutes while you edit. Restoring saves the current ${noun} as a version first.`}
      size="xl"
      onClose={onClose}
      footer={
        confirming && chosen ? (
          <>
            <p className="mr-auto text-[14px]">
              Restore the version from <span className="font-semibold">{time.format(new Date(chosen.created_at))}</span>? The {noun} as it is now is
              saved as a version first.
            </p>
            <Button variant="quiet" autoFocus onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="primary" icon="restore" disabled={busy} onClick={restore}>
              Restore
            </Button>
          </>
        ) : (
        <>
          {error && (
            <p role="alert" className="mr-auto text-[14px] text-danger">
              {error}
            </p>
          )}
          <Button variant="quiet" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" icon="restore" disabled={!selected || busy} onClick={() => setConfirming(true)}>
            {busy ? "Restoring…" : "Restore this version"}
          </Button>
        </>
        )
      }
    >
      <div className="grid gap-6 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-4">
          <form onSubmit={save} className="space-y-2">
            <label htmlFor="version-name" className="block text-[13px] font-semibold">
              Name the {noun} as it is now
            </label>
            <div className="flex gap-2">
              <Field id="version-name" placeholder="e.g. Before the redesign" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} className="h-9 text-[14px]" />
              <Button type="submit" disabled={busy || !label.trim()}>
                Save
              </Button>
            </div>
          </form>
          <div className="max-h-[48vh] min-h-40 overflow-auto border-t border-rule pt-3" aria-label="Versions" role="list">
            {versions === null && (
              <div aria-busy="true" className="space-y-3 pt-1">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-11 animate-pulse rounded-[8px] bg-paper-2" />
                ))}
              </div>
            )}
            {versions?.length === 0 && !error && (
              <p className="py-6 text-[14px] text-muted">No versions yet. The first one is saved after a few minutes of editing, or name one above.</p>
            )}
            {days.map(([d, list]) => (
              <section key={d} role="listitem" className="mb-3">
                <h3 className="px-2 pb-1 text-[13px] font-semibold text-muted">{d}</h3>
                <ul>
                  {list.map((v) => {
                    const on = selected === v.id;
                    return (
                      <li key={v.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(v.id);
                            setBroken(null);
                            setConfirming(false);
                          }}
                          aria-pressed={on}
                          className={`relative flex w-full items-start gap-3 rounded-[8px] py-2 pr-2 pl-2 text-left ${on ? "bg-cobalt-soft" : "hover:bg-paper-2"}`}
                        >
                          <span aria-hidden="true" className={`mt-1.5 size-2.5 shrink-0 rounded-full ${v.label ? "bg-ink" : "border-[1.5px] border-muted"} ${on ? "!border-cobalt !bg-cobalt" : ""}`} />
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-[14px] ${v.label ? "font-semibold" : ""} ${on ? "text-cobalt" : ""}`}>{v.label ?? time.format(new Date(v.created_at))}</span>
                            <span className="block text-[13px] text-muted">
                              {v.label ? time.format(new Date(v.created_at)) : "Automatic"}
                              {!doc && `, ${v.element_count} item${v.element_count === 1 ? "" : "s"}`}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
        <figure className="flex min-w-0 flex-col gap-2">
          <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-[10px] border border-rule bg-paper-2 p-3">
            {doc ? (
              html?.id === selected ? (
                // Sandboxed: an old version is shown, never run.
                <iframe title="This version" sandbox="" srcDoc={html.html} className="size-full rounded-[6px] bg-white" />
              ) : (
                <p className="text-[14px] text-muted">{note("Opening this version…")}</p>
              )
            ) : preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt={chosen ? `The board as it was: ${chosen.label ?? time.format(new Date(chosen.created_at))}` : ""} className="h-full w-full rounded-[6px] bg-white object-contain" />
            ) : (
              <p className="flex items-center gap-2 text-[14px] text-muted">
                <Icon name="history" size={18} />
                {note("Drawing this version…")}
              </p>
            )}
          </div>
          {chosen && (
            <figcaption className="text-[13px] text-muted">
              {dayLabel(chosen.created_at)}, {time.format(new Date(chosen.created_at))}
            </figcaption>
          )}
        </figure>
      </div>
    </Dialog>
  );
}
