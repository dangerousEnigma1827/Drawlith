"use client";

import { useCallback, useSyncExternalStore } from "react";
import { readPreferences, savePreferences } from "@/lib/preferences";

export type Theme = "light" | "dark";

function read(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

const listeners = new Set<() => void>();

export function useTheme() {
  const theme = useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    read,
    () => "dark" as Theme,
  );
  const setTheme = useCallback((t: Theme) => {
    // The quick switch in the menus is your theme preference too.
    void savePreferences({ ...readPreferences(), theme: t });
    listeners.forEach((l) => l());
  }, []);
  return [theme, setTheme] as const;
}
