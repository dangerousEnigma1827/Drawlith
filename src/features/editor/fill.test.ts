import { describe, expect, it } from "vitest";
import { changeFill, fillColorOf, fillModeOf } from "./fill";

const f = (backgroundColor: string, fillStyle = "solid") => ({ backgroundColor, fillStyle });

describe("fill modes", () => {
  it("reads the mode and colour from the engine's two properties", () => {
    expect(fillModeOf(f("transparent"))).toBe("none");
    expect(fillModeOf(f("#e0313159"))).toBe("semi");
    expect(fillModeOf(f("#e03131ff"))).toBe("solid");
    expect(fillModeOf(f("#e03131"))).toBe("solid");
    expect(fillModeOf(f("#e03131", "hachure"))).toBe("pattern");
    expect(fillModeOf(f("#e03131", "cross-hatch"))).toBe("pattern");
    expect(fillColorOf(f("#E0313159"))).toBe("#e03131");
    expect(fillColorOf(f("transparent"))).toBeNull();
  });
  it("changes the mode and keeps the colour", () => {
    const red = f("#e03131");
    expect(changeFill(red, { mode: "semi" }, "#000000")).toEqual(f("#e0313159"));
    expect(changeFill(f("#e0313159"), { mode: "solid" }, "#000000")).toEqual(f("#e03131"));
    expect(changeFill(red, { mode: "pattern" }, "#000000")).toEqual(f("#e03131", "hachure"));
    expect(changeFill(red, { mode: "none" }, "#000000").backgroundColor).toBe("transparent");
  });
  it("changes the colour and keeps the mode", () => {
    expect(changeFill(f("#e0313159"), { color: "#1971c2" }, "#000000")).toEqual(f("#1971c259"));
    expect(changeFill(f("#e03131", "cross-hatch"), { color: "#1971c2" }, "#000000")).toEqual(f("#1971c2", "cross-hatch"));
  });
  it("fills an empty shape solid when a colour is picked, and with the last colour when a mode is", () => {
    expect(changeFill(f("transparent", "hachure"), { color: "#2f9e44" }, "#000000")).toEqual(f("#2f9e44"));
    expect(changeFill(f("transparent"), { mode: "semi" }, "#74c0fc")).toEqual(f("#74c0fc59"));
  });
  it("picks a pattern", () => {
    expect(changeFill(f("#e0313159"), { pattern: "cross-hatch" }, "#000000")).toEqual(f("#e03131", "cross-hatch"));
  });
});
