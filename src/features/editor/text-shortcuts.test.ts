import { describe, expect, it } from "vitest";
import { expandPrefix, toggleBox } from "./text-shortcuts";

describe("text shortcuts", () => {
  it("turns list markers into bullets and boxes", () => {
    expect(expandPrefix("- ")).toBe("• ");
    expect(expandPrefix("* ")).toBe("• ");
    expect(expandPrefix("  - ")).toBe("  • ");
    expect(expandPrefix("[] ")).toBe("☐ ");
    expect(expandPrefix("[ ] ")).toBe("☐ ");
    expect(expandPrefix("[x] ")).toBe("☑ ");
    expect(expandPrefix("• - ")).toBe("• ");
    expect(expandPrefix("• [] ")).toBe("☐ ");
    expect(expandPrefix("a - ")).toBeNull();
    expect(expandPrefix("-- ")).toBeNull();
  });

  it("ticks and unticks a checkbox line", () => {
    expect(toggleBox("☐ buy milk")).toBe("☑ buy milk");
    expect(toggleBox("  ☑ done")).toBe("  ☐ done");
    expect(toggleBox("• not a box")).toBeNull();
  });
});
