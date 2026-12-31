"use client";

import { useSyncExternalStore } from "react";
import { FACES, MORE_FACES } from "@/lib/faces";
import { supabase } from "@/lib/supabase/client";

/**
 * Your preferences: how a new board starts and how Drawlith looks and behaves, set once.
 *
 * Three levels: Drawlith's defaults (below), your preferences, and what a board saved itself (its
 * background and grid). A board you change keeps its change; your preferences decide the rest,
 * and every new board. "Apply to all boards" puts the grid preference on every board too.
 *
 * Kept in this browser (so they work offline and before sign-in) and, with an account, in the
 * account's metadata, so every device you sign in on uses them. New shapes always start from these
 * defaults, never from the shape before.
 */
/** Board backgrounds: the board menu offers these, and so does Settings for new boards. */
export const BACKGROUNDS = [
  ["#ffffff", "White"],
  ["#faf9f6", "Paper"],
  ["#f2f3f5", "Grey"],
  ["#eef3fb", "Blueprint"],
  ["#eff7f1", "Mint"],
] as const;

/** The places in the drawing toolbar, in their first order. A family (shapes, lines…) is one place. */
export const TOOL_SLOTS = ["select", "hand", "shapes", "lines", "draw", "text", "note", "frame", "image", "eraser", "laser", "library"] as const;
export type ToolSlot = (typeof TOOL_SLOTS)[number];
/** Three rows of the shape picker. The account's copy travels in every session token, so it stays small. */
export const MAX_FAVOURITES = 21;

/** How your toolbar and shapes are set up. A workspace preset is one of these (see workspaces.ts). */
export type Workspace = Pick<Preferences, "toolOrder" | "toolHidden" | "toolPinned" | "favouriteShapes" | "firstShape">;

export const NEW_KINDS = ["shape", "line", "draw", "text"] as const;
export type NewKind = (typeof NEW_KINDS)[number];
/** What can be given to new things, each with the values it may have. */
const NEW_STYLE = {
  strokeColor: (v: unknown) => typeof v === "string" && /^(#[0-9a-f]{6}|transparent)$/i.test(v),
  backgroundColor: (v: unknown) => typeof v === "string" && /^(#[0-9a-f]{6}([0-9a-f]{2})?|transparent)$/i.test(v),
  fillStyle: (v: unknown) => ["solid", "hachure", "cross-hatch", "zigzag"].includes(v as string),
  strokeWidth: (v: unknown) => within(v, 0.5, 40),
  strokeStyle: (v: unknown) => ["solid", "dashed", "dotted"].includes(v as string),
  roughness: (v: unknown) => within(v, 0, 2),
  opacity: (v: unknown) => within(v, 5, 100),
  roundness: (v: unknown) => ["sharp", "round"].includes(v as string),
  fontFamily: (v: unknown) => Number.isInteger(v) && within(v, 1, 99),
  fontSize: (v: unknown) => within(v, 8, 400),
  textAlign: (v: unknown) => ["left", "center", "right"].includes(v as string),
  arrowType: (v: unknown) => ["sharp", "round", "elbow"].includes(v as string),
  startArrowhead: (v: unknown) => v === null || (typeof v === "string" && /^[a-z_]{1,30}$/.test(v)),
  endArrowhead: (v: unknown) => v === null || (typeof v === "string" && /^[a-z_]{1,30}$/.test(v)),
};
const within = (v: unknown, min: number, max: number) => typeof v === "number" && v >= min && v <= max;
export type NewStyle = {
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: string;
  strokeWidth?: number;
  strokeStyle?: string;
  roughness?: number;
  opacity?: number;
  roundness?: string;
  fontFamily?: number;
  fontSize?: number;
  textAlign?: string;
  arrowType?: string;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
};
export type NewStyles = Partial<Record<NewKind, NewStyle>>;

export type Preferences = {
  grid: boolean;
  gridSize: 10 | 20 | 40;
  /** Separate from showing the grid: lines alone never hold anything. */
  snapToGrid: boolean;
  snapToObjects: boolean;
  background: string;
  style: "sketch" | "clean";
  strokeWidth: 1 | 2 | 4;
  /** A typeface of the board (faces.ts). */
  fontFamily: number;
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
  /** Every place in the toolbar, in your order, shown or not. */
  toolOrder: ToolSlot[];
  /** Kept under More instead. */
  toolHidden: ToolSlot[];
  /** The last to move under More when the toolbar runs out of room. */
  toolPinned: ToolSlot[];
  /** Shape ids, in your order. */
  favouriteShapes: string[];
  /** The shape the toolbar's shapes button starts with on every board. */
  firstShape: string;
  /** Your own arrangement, kept while a preset is in use so you can go back to it. */
  ownWorkspace?: Workspace;
  /** "Use for new shapes": where new things of a kind differ from the settings above. */
  newStyles: NewStyles;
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
  toolOrder: [...TOOL_SLOTS],
  toolHidden: ["laser"],
  toolPinned: [],
  favouriteShapes: [],
  firstShape: "rectangle",
  newStyles: {},
};

const KEY = "drawlith:prefs";
/** Grid or list on the dashboard. It once shared "drawlith:layout" with the board's layout, so each reset the other. */
export const BOARDS_VIEW_KEY = "drawlith:boards-view";
const one = <T,>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);

const slots = (v: unknown, d: ToolSlot[]) => (Array.isArray(v) ? TOOL_SLOTS.filter((s) => v.includes(s)) : d);
const isShapeId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,40}$/.test(v);

function cleanWorkspace(r: Partial<Record<keyof Workspace, unknown>>, d: Workspace): Workspace {
  return {
    // A tool added to Drawlith since the order was saved goes at the end.
    toolOrder: Array.isArray(r.toolOrder) ? [...new Set([...(r.toolOrder as ToolSlot[]).filter((s) => TOOL_SLOTS.includes(s)), ...TOOL_SLOTS])] : d.toolOrder,
    toolHidden: slots(r.toolHidden, d.toolHidden).filter((s) => s !== "select"),
    toolPinned: slots(r.toolPinned, d.toolPinned),
    favouriteShapes: Array.isArray(r.favouriteShapes) ? [...new Set(r.favouriteShapes.filter(isShapeId))].slice(0, MAX_FAVOURITES) : d.favouriteShapes,
    firstShape: isShapeId(r.firstShape) ? r.firstShape : d.firstShape,
  };
}

function cleanStyles(raw: unknown): NewStyles {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kinds = NEW_KINDS.flatMap((kind) => {
    const own = r[kind];
    if (!own || typeof own !== "object") return [];
    const props = (Object.keys(NEW_STYLE) as (keyof NewStyle)[]).flatMap((k) => (k in own && NEW_STYLE[k]((own as NewStyle)[k]) ? [[k, (own as NewStyle)[k]]] : []));
    return props.length ? [[kind, Object.fromEntries(props)]] : [];
  });
  return Object.fromEntries(kinds) as NewStyles;
}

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
    fontFamily: one(r.fontFamily, [...FACES, ...MORE_FACES].map((f) => f.id), d.fontFamily),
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
    ...cleanWorkspace(r, d),
    ...(r.ownWorkspace && typeof r.ownWorkspace === "object" ? { ownWorkspace: cleanWorkspace(r.ownWorkspace, d) } : {}),
    newStyles: cleanStyles(r.newStyles),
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

// Another tab changed them: read again, so a change here doesn't put the old ones back.
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    cache = null;
    listeners.forEach((l) => l());
  });

function store(p: Preferences) {
  cache = p;
  localStorage.setItem(KEY, JSON.stringify(p));
  // The dashboard and the board read these on their own; keep them in step.
  localStorage.setItem("drawlith:sort", p.boardsSort);
  localStorage.setItem(BOARDS_VIEW_KEY, p.boardsView);
  applyLook(p);
  listeners.forEach((l) => l());
}

/** Changes by field, each with its new value; null where it was taken away. */
type Changes = Record<string, unknown>;
/** The account signed in here; null for a guest or nobody, undefined until we know. */
let account: string | null | undefined;
/**
 * What the account doesn't have yet is kept for each person, with its values: it survives closing the tab,
 * an expired sign-in, and someone else signing in here meanwhile.
 */
const pendingKey = (who: string | null | undefined) => `drawlith:prefs-pending:${who === undefined ? "unknown" : (who ?? "guest")}`;

function changesIn(raw: string | null): Changes {
  try {
    const c = JSON.parse(raw ?? "{}") as Changes | null;
    return c && typeof c === "object" && !Array.isArray(c) ? c : {};
  } catch {
    return {};
  }
}

/** The style of each kind of new thing is a field of its own: one device can set it for text, another for shapes. */
const STYLE = "newStyles.";
function fieldsOf({ newStyles, ...rest }: Preferences): Changes {
  return { ...rest, ...Object.fromEntries(Object.entries(newStyles).map(([kind, style]) => [STYLE + kind, style])) };
}
function withChanges(p: Preferences, changes: Changes): Preferences {
  const next = { ...p, newStyles: { ...p.newStyles } } as unknown as Changes & { newStyles: Changes };
  for (const [k, v] of Object.entries(changes)) {
    const [into, key] = k.startsWith(STYLE) ? [next.newStyles, k.slice(STYLE.length)] : [next as Changes, k];
    if (v === null) delete into[key];
    else into[key] = v;
  }
  return clean(next);
}

function note(was: Preferences, now: Preferences) {
  const [a, b] = [fieldsOf(was), fieldsOf(now)];
  const changed = Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (!changed.length) return;
  const key = pendingKey(account);
  localStorage.setItem(key, JSON.stringify({ ...changesIn(localStorage.getItem(key)), ...Object.fromEntries(changed.map((k) => [k, b[k] ?? null])) }));
}

/**
 * Brings this browser and the account together. The account's copy is read fresh (the one in the session
 * can be an hour old), what changed here goes on top of it, and only then is it sent: two devices
 * that changed different things both keep them.
 */
async function exchange(): Promise<"account" | "browser"> {
  const sb = supabase();
  for (;;) {
    if (account === null) return "browser";
    const { data: kept } = await sb.auth.getSession();
    if (!kept.session || kept.session.user.is_anonymous) return "browser";
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user || (account && data.user.id !== account)) return "browser";
    const saved = (data.user.user_metadata as { drawlith_prefs?: unknown } | undefined)?.drawlith_prefs;
    const [guest, unknown, own] = [null, undefined, data.user.id].map((who) => ({ key: pendingKey(who), raw: localStorage.getItem(pendingKey(who)) }));
    // A guest's choices become those of a new account, never replace those of one that has its own.
    const changes = { ...(saved ? {} : changesIn(guest.raw)), ...changesIn(unknown.raw), ...changesIn(own.raw) };
    const here = readPreferences();
    const send = Object.keys(changes).length > 0;
    const next = saved || send ? withChanges(saved ? clean(saved) : here, changes) : here;
    if (JSON.stringify(next) !== JSON.stringify(here)) store(next);
    if (send) {
      const { error: refused } = await sb.auth.updateUser({ data: { drawlith_prefs: next } });
      if (refused) return "browser";
    }
    localStorage.removeItem(guest.key);
    // Changed again meanwhile, here or in another tab: that has to go too.
    const newer = [unknown, own].filter(({ key, raw }) => localStorage.getItem(key) !== raw);
    for (const { key } of [unknown, own]) if (!newer.some((n) => n.key === key)) localStorage.removeItem(key);
    if (!newer.length) return "account";
  }
}

let running: Promise<"account" | "browser"> | null = null;
let last = 0;
/** One exchange at a time. Without a connection what is pending stays, and goes when there is one. */
function sync() {
  last = Date.now();
  running ??= exchange()
    .catch(() => "browser" as const)
    .finally(() => (running = null));
  return running;
}

if (typeof window !== "undefined") {
  // Coming back to the tab or the window brings in what another device changed.
  const again = () => void (account && document.visibilityState === "visible" && Date.now() - last > 5000 && sync());
  window.addEventListener("online", () => void (account && sync()));
  window.addEventListener("focus", again);
  document.addEventListener("visibilitychange", again);
}

/** Saves preferences here and, signed in to an account, for every device. Resolves to where they went. */
export async function savePreferences(next: Preferences): Promise<"account" | "browser"> {
  const was = readPreferences();
  store(clean(next));
  note(was, readPreferences());
  return sync();
}

/** A preference changed where it is used, on a board. It leaves the dashboard's own sorting and view alone. */
export function changePreferences(change: Partial<Preferences>) {
  const was = readPreferences();
  cache = clean({ ...was, ...change });
  localStorage.setItem(KEY, JSON.stringify(cache));
  note(was, cache);
  listeners.forEach((l) => l());
  void sync();
}

/** Who is signed in here (null: a guest, or nobody). Their preferences, set on any device, come in. */
export async function pullPreferences(userId: string | null) {
  // An exchange begun for someone else says nothing about this account.
  const stale = userId !== account && running;
  account = userId;
  if (stale) await stale;
  if (userId) await sync();
}

export function usePreferences() {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    readPreferences,
    () => DEFAULT_PREFERENCES,
  );
}
