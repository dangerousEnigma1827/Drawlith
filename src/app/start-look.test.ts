import { afterEach, expect, test, vi } from "vitest";
import { startLook } from "./start-look";

/** A bare <html>, as React leaves it after an error screen, and what the browser still has stored. */
function page(stored: Record<string, string>, systemDark = false) {
  const classes = new Set<string>();
  const dataset: Record<string, string> = {};
  const storage = Object.defineProperty({ ...stored }, "getItem", { value: (k: string) => stored[k] ?? null });
  vi.stubGlobal("document", { documentElement: { dataset, classList: { add: (c: string) => classes.add(c) } } });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("matchMedia", () => ({ matches: systemDark }));
  return { classes, dataset };
}
afterEach(() => vi.unstubAllGlobals());

test("the saved look comes back on a bare page, and nothing stored changes", () => {
  const stored = { "drawlith:theme": "dark", "drawlith:prefs": '{"reducedMotion":true}', "sb-x-auth-token": '{"user":{"is_anonymous":false}}' };
  const { classes, dataset } = page(stored);
  startLook();
  expect([...classes].sort()).toEqual(["dark", "reduce-motion"]);
  expect(dataset.account).toBe("");
});

test.each([
  ["light", true, false],
  ["system", true, true],
  ["system", false, false],
])("theme %s with a dark system %s is dark: %s", (theme, system, dark) => {
  const { classes } = page({ "drawlith:theme": theme }, system);
  startLook();
  expect(classes.has("dark")).toBe(dark);
});

test("it runs on its own as text, as in the page's first script", () => {
  const { classes } = page({});
  new Function(`(${startLook})()`)();
  expect(classes.has("dark")).toBe(true);
});
