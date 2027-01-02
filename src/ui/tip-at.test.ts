import { createElement, useContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

// React Aria's Tooltip reads its trigger's state from context without checking it is there. This stands
// in for it (the real one draws nothing outside a browser) and reads that same context.
vi.mock("react-aria-components", async (original) => {
  const aria = await original<typeof import("react-aria-components")>();
  return { ...aria, Tooltip: () => createElement("i", null, String(useContext(aria.TooltipTriggerStateContext)!.isOpen)) };
});
// Loaded here, so the time it takes is not the test's.
const { Tip } = await import("./button");

test("a tooltip opened at an element, with no trigger around it, has the state it needs", () => {
  const at = { closest: () => null } as unknown as HTMLElement;
  expect(renderToStaticMarkup(createElement(Tip, { at, title: "Shadow colour" }))).toBe("<i>true</i>");
});
