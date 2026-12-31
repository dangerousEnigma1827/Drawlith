import { expect, it } from "vitest";
import { ACTIONS, type Action } from "./actions";
import { BOARD_KEYS } from "./shortcuts";
import { TOOLS } from "./tools";

const combos = BOARD_KEYS.flatMap(([, rows]) => rows.flatMap(([, keys]) => keys));

it("lists every key that a tool or an action has", () => {
  const missing = [...Object.values(TOOLS), ...(Object.values(ACTIONS) as Action[])].map((x) => ("key" in x ? x.key : x.shortcut)).filter((k) => k && !combos.includes(k));
  expect(missing).toEqual([]);
});

it("gives no two board actions the same key", () => {
  const keys = [...Object.values(TOOLS).map((t) => t.key), ...(Object.values(ACTIONS) as Action[]).flatMap((a) => [a.shortcut, ...(a.also ?? [])])].filter(Boolean);
  expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
});

it("names each row once in its group", () => {
  for (const [, rows] of BOARD_KEYS) expect(new Set(rows.map(([what]) => what)).size).toBe(rows.length);
});
