import { afterEach, expect, it, vi } from "vitest";
import { read, resetLayout } from "./layout";

afterEach(() => vi.unstubAllGlobals());

const saved = (layout: object) => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "drawlith:layout" ? JSON.stringify(layout) : null) });
  const { board, top } = read();
  return { board, top };
};

it("the two top bars are remembered apart, and open until folded", () => {
  expect(saved({})).toEqual({ board: true, top: true });
  expect(saved({ top: false })).toEqual({ board: true, top: false });
  expect(saved({ board: false })).toEqual({ board: false, top: true });
  expect(saved({ board: false, top: false })).toEqual({ board: false, top: false });
});

const storage = (start: Record<string, string>) => {
  const data = new Map(Object.entries(start));
  vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) });
  return data;
};

it("a preference changed in Settings resets its own part of the layout and no other", () => {
  storage({ "drawlith:layout": JSON.stringify({ tray: "hidden", panel: "compact", board: false, view: true }) });
  resetLayout("toolbar");
  expect(read()).toMatchObject({ tray: "full", panel: "compact", board: false, view: true });
});

it("the old switch for the panel counts once, and then Settings decide", () => {
  const data = storage({ "drawlith:panel": "off" });
  expect(read().panel).toBe("compact");
  expect(data.has("drawlith:panel")).toBe(false);
  expect(read().panel).toBe("compact");
  resetLayout("properties");
  expect(read().panel).toBe("full");
});
