import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, localElements, newSignedInPage, sceneIdFrom, type LocalElement } from "./helpers";

const scene = async (page: Page) => {
  await page.waitForTimeout(400);
  return localElements(page, sceneIdFrom(page));
};
const last = async (page: Page, type: string) => (await scene(page)).filter((e) => e.type === type).at(-1) as LocalElement & { points: number[][]; endBinding: { elementId: string } | null };

test("a drawing ends with its gesture: arrows finish on the shape they reach, strokes never follow the pointer", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "arrow");
  await page.setViewportSize({ width: 1280, height: 860 });
  await createBoard(page);
  await drawRectangle(page, 600, 300, 200, 140);
  await page.keyboard.press("Escape");
  const rect = (await scene(page)).find((e) => e.type === "rectangle")!;
  const arrowTool = page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: "Arrow", exact: true });

  // Dragged onto the shape: bound, finished, the tool is put down.
  await page.keyboard.press("a");
  await page.mouse.move(200, 360);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(200 + i * 21, 360 + i);
  await page.mouse.up();
  let arrow = await last(page, "arrow");
  expect(arrow.endBinding?.elementId).toBe(rect.id);
  await page.mouse.move(300, 650, { steps: 5 });
  expect((await last(page, "arrow")).points).toEqual(arrow.points);
  await expect(arrowTool).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");

  // Started with a click: the hint explains the path, a click on empty board adds a bend, and a click on
  // the shape ends the arrow there, bound. Moving afterwards changes nothing.
  await page.keyboard.press("a");
  await page.mouse.click(200, 160);
  await expect(page.getByRole("status").filter({ hasText: "Click to add a bend" })).toBeVisible();
  await page.mouse.move(420, 200, { steps: 6 });
  await page.mouse.click(420, 200);
  await page.mouse.move(650, 330, { steps: 10 });
  await page.mouse.click(650, 330);
  await page.waitForTimeout(200);
  arrow = await last(page, "arrow");
  expect(arrow.points).toHaveLength(3);
  expect(arrow.endBinding?.elementId).toBe(rect.id);
  await expect(page.getByRole("status").filter({ hasText: "Click to add a bend" })).toHaveCount(0);
  await page.mouse.move(300, 700, { steps: 6 });
  await page.mouse.click(300, 700);
  expect((await last(page, "arrow")).points).toEqual(arrow.points);
  expect((await scene(page)).filter((e) => e.type === "arrow")).toHaveLength(2);

  // Moving the shape brings the bound arrow's end along.
  await page.keyboard.press("Escape");
  await page.mouse.move(740, 300); // its top edge: an unfilled shape is picked up by its outline
  await page.mouse.down();
  await page.mouse.move(800, 360, { steps: 8 });
  await page.mouse.up();
  const moved = await last(page, "arrow");
  expect(moved.points.at(-1)).not.toEqual(arrow.points.at(-1));

  // Enter still finishes a path in empty space.
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await page.mouse.click(150, 600);
  await page.mouse.click(300, 640);
  await page.keyboard.press("Enter");
  const line = await last(page, "line");
  expect(line.points).toHaveLength(2);
  await page.mouse.move(500, 760, { steps: 5 });
  expect((await last(page, "line")).points).toEqual(line.points);

  // A highlight whose release never reached the board (let go outside the window) ends at the next move.
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.evaluate(() => document.addEventListener("pointerup", (e) => e.stopPropagation(), { capture: true, once: true }));
  await page.mouse.move(100, 520);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(100 + i * 30, 520 - i * 6);
  await page.mouse.up();
  await page.mouse.move(650, 400, { steps: 3 });
  const stroke = await last(page, "freedraw");
  await page.mouse.move(200, 780, { steps: 8 });
  expect((await last(page, "freedraw")).points).toEqual(stroke.points);
  // and the highlighter stays in hand for the next stroke.
  await page.mouse.move(350, 640);
  await page.mouse.down();
  await page.mouse.move(650, 640, { steps: 10 });
  await page.mouse.up();
  expect((await scene(page)).filter((e) => e.type === "freedraw")).toHaveLength(2);

  // The straight highlighter, clicked twice: one straight stroke, finished.
  const panel = page.getByRole("complementary", { name: "Properties" });
  await panel.getByRole("button", { name: "Straight", exact: true }).click();
  await page.mouse.click(350, 700);
  await page.mouse.click(650, 700);
  await page.waitForTimeout(200);
  const straight = await last(page, "line");
  expect(straight.points).toHaveLength(2);
  await page.mouse.move(600, 790, { steps: 5 });
  expect((await last(page, "line")).points).toEqual(straight.points);
});
