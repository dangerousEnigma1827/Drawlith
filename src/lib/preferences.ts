"use client";

import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase/client";

/**
 * Your preferences: how a new board starts and how Drawlith looks and behaves, set once.
 *
 * Three levels: Drawlith's defaults (below), your preferences, and what a board saved itself (its
 * background and grid). A board you change keeps its change; your preferences decide the rest,
 * and every new board. "Apply to all boards" puts the grid preference on every board too.
 *
 * Kept in this browser (so they work offline and before sign-in) and, with an account, in the
 * account's metadata, so every device you sign in on uses them. The style of the next shape is
 * not a preference: new shapes always start from these defaults, never from the shape before.
 */
/** Board backgrounds: the board menu offers these, and so does Settings for new boards. */
export const BACKGROUNDS = [
  ["#ffffff", "White"],
  ["#faf9f6", "Paper"],
  ["#f2f3f5", "Grey"],
  ["#eef3fb", "Blueprint"],
  ["#eff7f1", "Mint"],
] as const;

export type Preferences = {
  grid: boolean;
  gridSize: 10 | 20 | 40;
  /** Separate from showing the grid: lines alone never hold anything. */
  snapToGrid: boolean;
  snapToObjects: boolean;
  background: string;
  style: "sketch" | "clean";
  strokeWidth: 1 | 2 | 4;
  fontFamily: 5 | 6 | 8;
  fontSize: 16 | 20 | 28 | 36;
  theme: "light" | "dark" | "system";
  reducedMotion: boolean;
  toolbar: "full" | "compact" | "hidden";
  outline: boolean;
  properties: "full" | "compact" | "hidden";
  keepTool: boolean;
  hints: boolean;
  boardsView: "grid" | "list";
  boardsSort: "updated" | "name" | "created";
  nameNewBoards: boolean;
  /** When "Apply to all boards" was last used: boards opened after it take the grid preference once. */
  gridAppliedAt?: number;
};

export const DEFAULT_PREFERENCES: Preferences = {
  grid: false,
  gridSize: 20,
  snapToGrid: false,
  snapToObjects: false,
  background: "#ffffff",
  style: "sketch",
  strokeWidth: 2,
  fontFamily: 5,
  fontSize: 20,
  theme: "dark",
  reducedMotion: false,
  toolbar: "full",
  outline: false,
  properties: "full",
  keepTool: false,
  hints: true,
  boardsView: "grid",
  boardsSort: "updated",
  nameNewBoards: true,
};

const KEY = "drawlith:prefs";
/** Grid or list on the dashboard. It once shared "drawlith:layout" with the board's layout, so each reset the other. */
export const BOARDS_VIEW_KEY = "drawlith:boards-view";
const one = <T,>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);

/** Keeps only known keys with allowed values, so a bad or older copy can't break anything. */
export function clean(raw: unknown): Preferences {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Preferences, unknown>>;
  const d = DEFAULT_PREFERENCES;
  return {
    grid: typeof r.grid === "boolean" ? r.grid : d.grid,
    gridSize: one(r.gridSize, [10, 20, 40] as const, d.gridSize),
    snapToGrid: typeof r.snapToGrid === "boolean" ? r.snapToGrid : d.snapToGrid,
    snapToObjects: typeof r.snapToObjects === "boolean" ? r.snapToObjects : d.snapToObjects,
    background: typeof r.background === "string" && /^#[0-9a-f]{6}$/i.test(r.background) ? r.background.toLowerCase() : d.background,
    style: one(r.style, ["sketch", "clean"] as const, d.style),
    strokeWidth: one(r.strokeWidth, [1, 2, 4] as const, d.strokeWidth),
    fontFamily: one(r.fontFamily, [5, 6, 8] as const, d.fontFamily),
    fontSize: one(r.fontSize, [16, 20, 28, 36] as const, d.fontSize),
    theme: one(r.theme, ["light", "dark", "system"] as const, d.theme),
    reducedMotion: typeof r.reducedMotion === "boolean" ? r.reducedMotion : d.reducedMotion,
    toolbar: one(r.toolbar, ["full", "compact", "hidden"] as const, d.toolbar),
    outline: typeof r.outline === "boolean" ? r.outline : d.outline,
    properties: one(r.properties, ["full", "compact", "hidden"] as const, d.properties),
    keepTool: typeof r.keepTool === "boolean" ? r.keepTool : d.keepTool,
    hints: typeof r.hints === "boolean" ? r.hints : d.hints,
    boardsView: one(r.boardsView, ["grid", "list"] as const, d.boardsView),
    boardsSort: one(r.boardsSort, ["updated", "name", "created"] as const, d.boardsSort),
    nameNewBoards: typeof r.nameNewBoards === "boolean" ? r.nameNewBoards : d.nameNewBoards,
    ...(typeof r.gridAppliedAt === "number" ? { gridAppliedAt: r.gridAppliedAt } : {}),
  };
}

let cache: Preferences | null = null;
const listeners = new Set<() => void>();

export function readPreferences(): Preferences {
  if (cache) return cache;
  if (typeof localStorage === "undefined") return DEFAULT_PREFERENCES;
  try {
    cache = clean(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    cache = DEFAULT_PREFERENCES;
  }
  return cache;
}

/** Applies the parts that live outside Drawlith's own reading of preferences: theme and motion. */
export function applyLook(p: Preferences) {
  const d = document.documentElement;
  const dark = p.theme === "dark" || (p.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  d.classList.toggle("dark", dark);
  d.classList.toggle("reduce-motion", p.reducedMotion);
  localStorage.setItem("drawlith:theme", p.theme);
}

function store(p: Preferences) {
  cache = p;
  localStorage.setItem(KEY, JSON.stringify(p));
  // The dashboard and the board read these on their own; keep them in step.
  localStorage.setItem("drawlith:sort", p.boardsSort);
  localStorage.setItem(BOARDS_VIEW_KEY, p.boardsView);
  applyLook(p);
  listeners.forEach((l) => l());
}

/** Saves preferences here and, signed in to an account, for every device. Resolves to where they went. */
export async function savePreferences(next: Preferences): Promise<"account" | "browser"> {
  store(clean(next));
  const sb = supabase();
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (!user || user.is_anonymous) return "browser";
  const { error } = await sb.auth.updateUser({ data: { drawlith_prefs: cache } });
  return error ? "browser" : "account";
}

/** Takes the account's preferences (set on another device) when signed in. */
export async function pullPreferences() {
  const { data } = await supabase().auth.getSession();
  const saved = (data.session?.user.user_metadata as { drawlith_prefs?: unknown } | undefined)?.drawlith_prefs;
  if (saved && JSON.stringify(clean(saved)) !== JSON.stringify(readPreferences())) store(clean(saved));
}

export function usePreferences() {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    readPreferences,
    () => DEFAULT_PREFERENCES,
  );
}
