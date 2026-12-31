import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { expect, it } from "vitest";
import { joinLibraries } from "./library";

const items = (...ids: string[]) => ids.map((id) => ({ id })) as unknown as LibraryItems;
const ids = (l: LibraryItems) => l.map((i) => i.id).join("");

it("an item removed here doesn't come back from the server", () => {
  expect(ids(joinLibraries(items("a"), ["b"], ["a", "b"], items("a", "b")))).toBe("a");
});

it("an item removed on another device goes here too, and one added here stays", () => {
  expect(ids(joinLibraries(items("a", "b", "c"), [], ["a", "b"], items("a")))).toBe("ac");
});

it("without a record of the last exchange, as after an update, nothing is lost", () => {
  expect(ids(joinLibraries(items("a", "b"), [], null, items("b", "c")))).toBe("abc");
});
