import { expect, it } from "vitest";
import { byIndex, restoreInPlace, type SyncElement } from "./merge";

const at = (id: string, index: string, more: object = {}): SyncElement => ({ id, index, version: 4, versionNonce: 9, updated: 1, ...more });
/** What the engine's restoreElements does to the order: anything not above the one before it gets a new place, as an edit. */
const engine = (els: SyncElement[]) => {
  let last = "";
  return els.map((e) => {
    const index = e.index && e.index > last ? e.index : `${last}V`;
    last = index;
    return index === e.index ? { ...e } : { ...e, index, version: e.version + 1, versionNonce: 1, updated: 2 };
  });
};

// A box with its label, a note (shadow, sheet, text) and a shape above, with ids that sort another way.
const board = [
  at("z-box", "a1", { boundElements: [{ id: "b-label", type: "text" }] }),
  at("b-label", "a2", { containerId: "z-box" }),
  at("y-shadow", "a3", { groupIds: ["note"] }),
  at("x-sheet", "a4", { groupIds: ["note"] }),
  at("a-text", "a5", { groupIds: ["note"], containerId: "x-sheet" }),
  at("c-top", "a6"),
];
const byId = [...board].sort((a, b) => (a.id < b.id ? -1 : 1));

it("takes a whole board in the server's order without an edit", () => {
  expect(engine(byId)).not.toEqual(byId);
  expect(restoreInPlace(byId, engine)).toEqual(board);
});

it("leaves every place as it is when only some of the board arrives, ties too", () => {
  const some = [board[5], at("d-tied", "a3"), board[2], board[0]];
  const got = restoreInPlace(some, engine);
  expect([...got].sort(byIndex)).toEqual([...some].sort(byIndex));
});

it("lets the engine place what never had a place", () => expect(restoreInPlace([{ id: "n", version: 1, versionNonce: 1 }], engine)[0].index).toBeTruthy());
