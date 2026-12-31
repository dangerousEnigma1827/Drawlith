/**
 * What a board keeps besides its drawing. The database keeps the same names and drops any other
 * (`clean_app_state`), so a new one goes in both places.
 */
export const BOARD_SETTINGS = ["viewBackgroundColor", "gridSize", "gridStep", "gridModeEnabled", "snapToGrid", "palette"] as const;
export type BoardSettings = Partial<Record<(typeof BOARD_SETTINGS)[number], unknown>>;

/** The settings in what was saved, or none if nothing was yet. Boards saved before Snap to grid and palettes had neither. */
export function savedSettings(raw: unknown): BoardSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const own = Object.fromEntries(BOARD_SETTINGS.filter((k) => k in r).map((k) => [k, r[k]]));
  return "gridModeEnabled" in own ? { snapToGrid: false, palette: null, ...own } : own;
}

/** Whether two saved values say the same. The database gives objects back with their keys in another order. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && same(x[k], y[k]));
}
