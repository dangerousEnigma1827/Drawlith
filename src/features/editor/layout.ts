"use client";

import { useCallback, useMemo, useState } from "react";

/**
 * How much of the screen the board's chrome takes, remembered across visits:
 * - outline: the left panel (everything written on the board)
 * - panel:   the right properties panel ("full"), only the small style bar by the selection
 *            ("compact"), or neither ("hidden")
 * - tray:    the bottom tool tray, labelled ("full"), icons only ("compact"), or "hidden"
 * Zen mode hides all of it for this visit; your layout comes back when you leave it.
 */
export type Size = "full" | "compact" | "hidden";
export type Layout = {
  outline: boolean;
  panel: Size;
  tray: Size;
  zen: boolean;
  lastPanel: Exclude<Size, "hidden">;
  lastTray: Exclude<Size, "hidden">;
};

const KEY = "drawlith:layout";

function read(): Layout {
  const base: Layout = {
    outline: false,
    panel:
      localStorage.getItem("drawlith:panel") === "off" ? "compact" : "full",
    tray: "full",
    zen: false,
    lastPanel: "full",
    lastTray: "full",
  };
  try {
    const saved = JSON.parse(
      localStorage.getItem(KEY) ?? "{}",
    ) as Partial<Layout>;
    const size = (v: unknown, d: Size): Size =>
      v === "full" || v === "compact" || v === "hidden" ? v : d;
    return {
      ...base,
      outline: saved.outline === true,
      panel: size(saved.panel, base.panel),
      tray: size(saved.tray, base.tray),
      lastPanel: saved.lastPanel === "compact" ? "compact" : "full",
      lastTray: saved.lastTray === "compact" ? "compact" : "full",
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
      toggleZen: () => update((l) => ({ zen: !l.zen })),
      setZen: (zen: boolean) => update(() => ({ zen })),
    }),
    [update],
  );
  return { layout, ...actions };
}
