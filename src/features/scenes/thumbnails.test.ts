import { expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ supabase: () => ({}) }));
const { isFresh, lacksDark } = await import("./thumbnails");

const at = Date.parse("2027-01-02T10:00:00Z");
const edited = "2027-01-02T09:00:00Z";
const thumb = { light: "l", at, of: edited };

it("uses an address again until it runs out or the board changes", () => {
  expect(isFresh(thumb, edited, at + 60_000)).toBe(true);
  expect(isFresh(thumb, edited, at + 55 * 60_000)).toBe(false);
  expect(isFresh(thumb, "2027-01-02T10:00:30Z", at + 60_000)).toBe(false);
  expect(isFresh(undefined, edited, at)).toBe(false);
});

it("asks again when it was given right after a change, before that change's preview", () => {
  const during = { light: "l", at: Date.parse(edited) + 5000, of: edited };
  expect(isFresh(during, edited, during.at + 10_000)).toBe(false);
});

it("gives a dark preview only to boards you can edit that have a light one", () => {
  const board = { id: "a", name: "A", folderId: null, ownerId: "u", updatedAt: edited, createdAt: edited };
  expect(lacksDark({ ...board, role: "owner" }, thumb)).toBe(true);
  expect(lacksDark({ ...board, role: "editor" }, thumb)).toBe(true);
  expect(lacksDark({ ...board, role: "viewer" }, thumb)).toBe(false);
  expect(lacksDark({ ...board, role: "owner" }, { ...thumb, dark: "d" })).toBe(false);
  expect(lacksDark({ ...board, role: "owner" }, { at, of: edited })).toBe(false);
  expect(lacksDark({ ...board, role: "owner", localOnly: true }, thumb)).toBe(false);
});
