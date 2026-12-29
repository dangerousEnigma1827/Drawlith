import { afterEach, expect, it, vi } from "vitest";
import { read } from "./layout";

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
