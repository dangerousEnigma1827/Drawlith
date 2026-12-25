import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findIcons, iconElements, type IconShape } from "./icons-library";

const icons = (JSON.parse(readFileSync("public/icons/tabler.json", "utf8")) as { icons: IconShape[] }).icons;

test("icons are found by name first, then by what they are about", () => {
  expect(findIcons(icons, "database")[0][0]).toBe("database");
  expect(findIcons(icons, "git bra")[0][0]).toBe("git-branch");
  expect(findIcons(icons, "startup").map((i) => i[0])).toContain("rocket");
  expect(findIcons(icons, "").length).toBeGreaterThan(70);
  expect(findIcons(icons, "zzzz")).toEqual([]);
});

test("every common icon becomes a few light lines inside its box", () => {
  for (const icon of findIcons(icons, "")) {
    const els = iconElements(icon, 72) as unknown as { x: number; y: number; points: [number, number][] }[];
    expect(els.length, icon[0]).toBeGreaterThan(0);
    const points = els.flatMap((e) => e.points.map(([x, y]) => [e.x + x, e.y + y]));
    expect(points.length, icon[0]).toBeLessThan(400);
    for (const p of points.flat()) expect(p >= -0.5 && p <= 72.5, icon[0]).toBe(true);
  }
});
