"use client";

import { useCallback, useMemo, useState } from "react";
import { readPreferences } from "@/lib/preferences";

/**
 * How much of the screen the board's chrome takes, remembered across visits:
 * - outline: the left panel (everything written on the board)
 * - panel:   the right properties panel ("full"), only the small style bar by the selection
 *            ("compact"), or neither ("hidden")
 * - tray:    the bottom tool tray, labelled ("full"), icons only ("compact"), or "hidden"
 * - board:   the bar at the top left, whole or only the way back
 * - top:     the bar at the top right, whole or only its essentials
 * - view:    the controls at the bottom left, whole or only undo, redo and the zoom
 * Zen mode hides all of it for this visit; your layout comes back when you leave it.
 */
export type Size = "full" | "compact" | "hidden";
export type TrayLayout = Exclude<Size, "hidden">;
export type Layout = {
  outline: boolean;
  panel: Size;
  tray: Size;
  board: boolean;
  top: boolean;
  view: boolean;
  zen: boolean;
  lastPanel: Exclude<Size, "hidden">;
  lastTray: Exclude<Size, "hidden">;
};

const KEY = "drawlith:layout";

/** Settings changed the default layout: boards opened from now on start with it. */
export function resetLayout() {
  localStorage.removeItem(KEY);
}

export function read(): Layout {
  // Until you change the layout on a device, it is the one in your preferences.
  const p = readPreferences();
  const base: Layout = {
    outline: p.outline,
    panel: localStorage.getItem("drawlith:panel") === "off" ? "compact" : p.properties,
    tray: p.toolbar,
    board: true,
    top: true,
    view: false,
    zen: false,
    lastPanel: p.properties === "compact" ? "compact" : "full",
    lastTray: p.toolbar === "compact" ? "compact" : "full",
  };
  try {
    const saved = JSON.parse(
      localStorage.getItem(KEY) ?? "{}",
    ) as Partial<Layout>;
    // The dashboard once kept "grid" or "list" under this key.
    if (!saved || typeof saved !== "object") return base;
    const size = (v: unknown, d: Size): Size =>
      v === "full" || v === "compact" || v === "hidden" ? v : d;
    return {
      ...base,
      outline: typeof saved.outline === "boolean" ? saved.outline : base.outline,
      panel: size(saved.panel, base.panel),
      tray: size(saved.tray, base.tray),
      board: saved.board !== false,
      top: saved.top !== false,
      // Once kept as "zoom", which was saved as open for everyone, chosen or not.
      view: saved.view === true,
      lastPanel: saved.lastPanel === "compact" ? "compact" : saved.lastPanel === "full" ? "full" : base.lastPanel,
      lastTray: saved.lastTray === "compact" ? "compact" : saved.lastTray === "full" ? "full" : base.lastTray,
    };
  } catch {
    return base;
  }
}

export function useLayout() {
  const [layout, setLayout] = useState<Layout>(read);
  const update = useCallback((change: (l: Layout) => Partial<Layout>) => {
    setLayout((prev) => {
      const next = { ...prev, ...change(prev) };
      if (next.panel !== "hidden") next.lastPanel = next.panel;
      if (next.tray !== "hidden") next.lastTray = next.tray;
      const { zen: _zen, ...kept } = next;
      void _zen;
      localStorage.setItem(KEY, JSON.stringify(kept));
      return next;
    });
  }, []);
  const actions = useMemo(
    () => ({
      setOutline: (on: boolean | ((o: boolean) => boolean)) =>
        update((l) => ({
          outline: typeof on === "function" ? on(l.outline) : on,
        })),
      setPanel: (panel: Size) => update(() => ({ panel })),
      setTray: (tray: Size) => update(() => ({ tray })),
      /** Hidden, or back to how it was before. */
      togglePanel: () =>
        update((l) => ({
          panel: l.panel === "hidden" ? l.lastPanel : "hidden",
        })),
      toggleTray: () =>
        update((l) => ({ tray: l.tray === "hidden" ? l.lastTray : "hidden" })),
      toggleBoard: () => update((l) => ({ board: !l.board })),
      toggleTop: () => update((l) => ({ top: !l.top })),
      toggleView: () => update((l) => ({ view: !l.view })),
      toggleZen: () => update((l) => ({ zen: !l.zen })),
      setZen: (zen: boolean) => update(() => ({ zen })),
    }),
    [update],
  );
  return { layout, ...actions };
}
