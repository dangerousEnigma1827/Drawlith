"use client";

import { exportToSvg, restoreElements } from "@excalidraw/excalidraw";
import { useCallback, useEffect, useState } from "react";
import { SceneFiles } from "@/features/sync/files";
import { supabase } from "@/lib/supabase/client";
import { Button, Field } from "@/ui/button";
import { Dialog } from "@/ui/dialog";

type Version = { id: string; label: string | null; created_at: string; element_count: number };

const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function HistoryPanel({
  sceneId,
  onClose,
  onRestored,
  flush,
}: {
  sceneId: string;
  onClose(): void;
  onRestored(): Promise<void>;
  flush(): Promise<void>;
}) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [rendered, setRendered] = useState<{ id: string; url: string } | null>(null);
  const preview = rendered && rendered.id === selected ? rendered.url : null;
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      .then((v) => alive && setVersions(v))
      .catch(() => alive && (setVersions([]), setError("Version history needs a connection.")));
    return () => {
      alive = false;
    };
  }, [flush, fetchVersions]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase().from("scene_snapshots").select("elements, app_state").eq("id", selected).single();
      if (!data || cancelled) return;
      const elements = restoreElements(data.elements as never, null).filter((e) => !e.isDeleted);
      const imageIds = elements.flatMap((e) => (e.type === "image" && e.fileId ? [e.fileId] : []));
      const files = await new SceneFiles(sceneId, false).load(imageIds);
      const svg = await exportToSvg({
        elements,
        files: Object.fromEntries(files.map((f) => [f.id, f])),
        appState: { ...(data.app_state as object), exportBackground: true, exportWithDarkMode: false },
        exportPadding: 16,
      });
      // Shown through <img>, so nothing inside the SVG can run.
      const url = URL.createObjectURL(new Blob([svg.outerHTML], { type: "image/svg+xml" }));
      if (cancelled) URL.revokeObjectURL(url);
      else setRendered((old) => (old && URL.revokeObjectURL(old.url), { id: selected, url }));
    })();
    return () => {
      cancelled = true;
    };
  }, [selected, sceneId]);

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
    if (!confirm("Restore this version? The current board is saved as a version first, so you can undo this.")) return;
    setBusy(true);
    await flush();
    const { error } = await supabase().rpc("restore_snapshot", { p_snapshot: selected });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    await onRestored();
    setBusy(false);
    onClose();
  };

  return (
    <Dialog title="Version history" onClose={onClose} wide>
      <form onSubmit={save} className="mb-4 flex gap-2">
        <Field placeholder="Name this version, e.g. Before redesign" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} />
        <Button type="submit" variant="primary" disabled={busy || !label.trim()}>
          Save version
        </Button>
      </form>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <ul className="max-h-[50vh] space-y-1 overflow-auto pr-1" aria-label="Versions">
          {versions === null && <li className="text-[13px] text-muted">Loading…</li>}
          {versions?.length === 0 && (
            <li className="text-[13px] text-muted">
              No versions yet. Drawlith saves one automatically every 15 minutes while you edit.
            </li>
          )}
          {versions?.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => setSelected(v.id)}
                aria-pressed={selected === v.id}
                className={`w-full rounded-[4px] px-3 py-2 text-left text-[13px] hover:bg-bed-2 ${selected === v.id ? "bg-bed-2 shadow-[inset_2px_0_0_var(--ink)]" : ""}`}
              >
                <span className={`block font-medium ${v.label ? "" : "text-muted"}`}>
                  {v.label ? <span className="mark px-1">{v.label}</span> : "Automatic save"}
                </span>
                <span className="text-muted">
                  {fmt.format(new Date(v.created_at))}, {v.element_count} element{v.element_count === 1 ? "" : "s"}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3">
          <div className="aspect-[4/3] overflow-hidden border border-rule bg-plate">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Preview of the selected version" className="h-full w-full object-contain dark:invert dark:hue-rotate-180" />
            ) : (
              <p className="grid h-full place-items-center text-[13px] text-muted">{selected ? "Rendering…" : "Select a version to preview it"}</p>
            )}
          </div>
          <Button variant="primary" className="self-end" disabled={!selected || busy} onClick={restore}>
            Restore this version
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}
