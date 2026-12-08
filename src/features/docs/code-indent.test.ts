import { describe, expect, it } from "vitest";
import { enterInsert, indentUnit, outdentAt, touchedLines } from "./code-indent";

describe("indentUnit", () => {
  it("is a tab for tab-indented code, otherwise the language's habit", () => {
    expect(indentUnit("a {\n\tb\n}", "javascript")).toBe("\t");
    expect(indentUnit("if x:\n  y", "python")).toBe("    ");
    expect(indentUnit("    x", "javascript")).toBe("  ");
    expect(indentUnit("", "rust")).toBe("    ");
    expect(indentUnit("", null)).toBe("  ");
  });
});

describe("touchedLines", () => {
  const text = "one\ntwo\nthree";
  it("finds the start of every line the selection covers", () => {
    expect(touchedLines(text, 1, 1)).toEqual([0]);
    expect(touchedLines(text, 5, 5)).toEqual([4]);
    expect(touchedLines(text, 1, 10)).toEqual([0, 4, 8]);
  });
  it("leaves out a line the selection only reaches the start of", () => {
    expect(touchedLines(text, 0, 4)).toEqual([0]);
  });
});

describe("outdentAt", () => {
  it("takes off one tab or up to one unit of spaces", () => {
    expect(outdentAt("\t\tx", 0, "  ")).toBe(1);
    expect(outdentAt("    x", 0, "  ")).toBe(2);
    expect(outdentAt(" x", 0, "    ")).toBe(1);
    expect(outdentAt("x", 0, "  ")).toBe(0);
  });
});

describe("enterInsert", () => {
  it("adds nothing on an empty line", () => {
    expect(enterInsert("use a::b;\n", 10, "    ")).toEqual({ insert: "\n", cursor: 1 });
    expect(enterInsert("", 0, "  ")).toEqual({ insert: "\n", cursor: 1 });
  });
  it("keeps the indent of the line", () => {
    expect(enterInsert("  let a = 1;", 12, "  ")).toEqual({ insert: "\n  ", cursor: 3 });
  });
  it("goes a level deeper after an opener or a colon", () => {
    expect(enterInsert("if x:", 5, "    ")).toEqual({ insert: "\n    ", cursor: 5 });
    expect(enterInsert("fn main() {", 11, "  ")).toEqual({ insert: "\n  ", cursor: 3 });
  });
  it("puts the closer on its own line between a pair", () => {
    expect(enterInsert("f() {}", 5, "  ")).toEqual({ insert: "\n  \n", cursor: 3 });
  });
});
