import { expect, test } from "vitest";
import { clearMarks, lineStarts, markIn, pieces, setMark, shiftRuns, type Run } from "./runs";

const bold: Run[] = [{ from: 4, to: 8, mark: { b: true } }]; // "one [two ]three"

test("formatting is added, joined, split and taken away", () => {
  const more = setMark(bold, 8, 10, "b", true);
  expect(more).toEqual([{ from: 4, to: 10, mark: { b: true } }]);
  expect(setMark(more, 6, 8, "b", undefined)).toEqual([{ from: 4, to: 6, mark: { b: true } }, { from: 8, to: 10, mark: { b: true } }]);
  const both = setMark(bold, 6, 12, "c", "#e03131");
  expect(both.map((r) => r.mark)).toEqual([{ b: true }, { b: true, c: "#e03131" }, { c: "#e03131" }]);
  expect(markIn(both, 4, 8, "b")).toBe(true);
  expect(markIn(both, 4, 8, "c")).toBeNull();
  expect(markIn(both, 0, 3, "b")).toBeUndefined();
  expect(clearMarks(both, 5, 9)).toEqual([{ from: 4, to: 5, mark: { b: true } }, { from: 9, to: 12, mark: { c: "#e03131" } }]);
  expect(pieces(bold, 0, 12).map((p) => [p.from, p.to])).toEqual([[0, 4], [4, 8], [8, 12]]);
});

test("formatting follows its words as you type", () => {
  const at = (before: string, after: string, caret?: number) => shiftRuns(bold, before, after, caret).map((r) => [r.from, r.to]);
  expect(at("one two three", "XX one two three", 3)).toEqual([[7, 11]]);
  expect(at("one two three", "one two Xthree", 9)).toEqual([[4, 9]]); // right after it: goes on
  expect(at("one two three", "one Xtwo three", 5)).toEqual([[5, 9]]); // right before it: doesn't
  expect(at("one two three", "one twoo three", 8)).toEqual([[4, 9]]);
  expect(at("one two three", "one three", 4)).toEqual([]);
  expect(at("one two three", "ree", 0)).toEqual([]);
  expect(shiftRuns([{ from: 0, to: 3, mark: { b: true } }], "one", "Xone", 1)).toEqual([{ from: 0, to: 4, mark: { b: true } }]);
});

test("wrapped lines are found in the original", () => {
  expect(lineStarts("one two three", "one two\nthree")).toEqual([0, 8]);
  expect(lineStarts("one\n\ntwo", "one\n\ntwo")).toEqual([0, 4, 5]);
  expect(lineStarts("abcdef", "abc\ndef")).toEqual([0, 3]);
  expect(lineStarts("one  \n  two", "one\n  two")).toEqual([0, 6]);
  expect(lineStarts("one", "two")).toBeNull();
});
