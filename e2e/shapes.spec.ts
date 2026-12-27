import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, type LocalElement } from "./helpers";

const scene = async (page: Page) => {
  await page.waitForTimeout(400);
  return localElements(page, new URL(page.url()).searchParams.get("id")!);
};
const kind = (e: LocalElement) => (e.customData as { drawlithShape?: { kind: string; sides?: number } } | undefined)?.drawlithShape;
const hidden = (e: LocalElement) => !!(e.customData as { drawlithHidden?: boolean } | undefined)?.drawlithHidden;
async function drag(page: Page, x: number, y: number, w: number, h: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + w / 2, y + h / 2, { steps: 4 });
  await page.mouse.move(x + w, y + h, { steps: 4 });
  await page.mouse.up();
}
async function pick(page: Page, name: string) {
  await page.getByRole("button", { name: "More shapes" }).click();
  await page.getByRole("dialog", { name: "Shapes" }).getByRole("button", { name, exact: true }).click();
}

test("the shape library: pick, draw, write in, connect, restyle and keep", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await newSignedInPage(browser, "shapes");
  await page.setViewportSize({ width: 1280, height: 860 });
  await createBoard(page);
  const panel = page.getByRole("complementary", { name: "Properties" });

  // The picker groups shapes; picking one makes it the tray's shapes button.
  await page.getByRole("button", { name: "More shapes" }).click();
  const picker = page.getByRole("dialog", { name: "Shapes" });
  for (const group of ["Basic", "Flowchart", "Callouts and more"]) await expect(picker.getByRole("group", { name: group })).toBeVisible();
  await picker.getByRole("button", { name: "Hexagon", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hexagon", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Dragging draws it sketched, as one selected shape.
  await drag(page, 120, 160, 160, 130);
  await expect(panel.getByRole("heading", { name: "Hexagon" })).toBeVisible();
  let els = await scene(page);
  const hex = els.find((e) => kind(e)?.kind === "hexagon")!;
  expect(hex).toMatchObject({ type: "line", roughness: 1 });
  expect(Math.round(hex.width)).toBe(160);

  // Fill reaches the outline; the text box stays invisible.
  await panel.getByRole("group", { name: "Fill colour", exact: true }).getByRole("button", { name: "Yellow", exact: true }).click();
  els = await scene(page);
  expect(els.find((e) => kind(e))!.backgroundColor).not.toBe("transparent");
  expect(els.filter(hidden).map((e) => [e.strokeColor, e.backgroundColor])).toEqual([["transparent", "transparent"]]);

  // Eight sides; each step is its own undo.
  await panel.getByRole("button", { name: "More sides" }).click();
  await panel.getByRole("button", { name: "More sides" }).click();
  await expect(panel.getByRole("heading", { name: "Octagon" })).toBeVisible();
  expect(kind((await scene(page)).find((e) => kind(e))!)?.sides).toBe(8);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => kind((await scene(page)).find((e) => kind(e))!)?.sides).toBe(7);

  // Double-click writes in it.
  await page.keyboard.press("Escape");
  await page.mouse.dblclick(200, 225);
  await page.locator("textarea.excalidraw-wysiwyg").waitFor();
  await page.keyboard.type("Service");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  els = await scene(page);
  const label = els.find((e) => e.type === "text")!;
  // Its own thing, in neither the shape nor its group.
  expect(label).toMatchObject({ containerId: null, groupIds: [] });

  // A click places a database at its usual size; an arrow joins the two.
  await pick(page, "Database");
  await page.mouse.click(520, 225);
  await page.keyboard.press("Escape");
  await page.keyboard.press("a");
  await drag(page, 284, 225, 178, 0);
  await page.keyboard.press("Escape");
  els = await scene(page);
  const arrow = els.find((e) => e.type === "arrow") as unknown as { startBinding: { elementId: string } | null; endBinding: { elementId: string } | null };
  const boxes = els.filter(hidden).map((e) => e.id);
  expect(boxes).toContain(arrow.startBinding?.elementId);
  expect(boxes).toContain(arrow.endBinding?.elementId);

  // Kept with the board.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect.poll(async () => (await scene(page)).filter((e) => kind(e)).map((e) => kind(e)!.kind).sort()).toEqual(["database", "hexagon"]);
});
