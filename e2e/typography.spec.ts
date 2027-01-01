import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, localElements, newSignedInPage, sceneIdFrom } from "./helpers";

test.use({ viewport: { width: 1360, height: 900 } });

const all = async (page: Page) => {
  await page.waitForTimeout(500);
  return localElements(page, sceneIdFrom(page));
};
const panel = (page: Page) => page.getByRole("complementary", { name: "Properties" });
const pick = (page: Page, group: string, name: string) => panel(page).getByRole("group", { name: group, exact: true }).getByRole("button", { name, exact: true }).click();
const undo = (page: Page) => page.getByRole("button", { name: "Undo" }).click();

test("text takes any size, spacing and typeface; a chosen spacing outlives a new typeface; a drag is one undo", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "typography");
  await createBoard(page);
  await page.keyboard.press("t");
  await page.mouse.click(420, 260);
  await page.keyboard.type("Two\nlines");
  await page.keyboard.press("Escape");
  const text = async () => (await all(page)).find((e) => e.type === "text")! as unknown as { fontSize: number; lineHeight: number; height: number; fontFamily: number };
  await pick(page, "Size", "Display");
  expect((await text()).fontSize).toBe(56);

  const ruler = panel(page).getByRole("slider", { name: "Text size, by dragging" });
  const box = (await ruler.boundingBox())!;
  await page.mouse.move(box.x + box.width - 1, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 10, { steps: 6 });
  await page.mouse.up();
  expect((await text()).fontSize).toBeCloseTo(28, -1);
  await undo(page);
  expect((await text()).fontSize).toBe(56);

  await panel(page).getByRole("textbox", { name: "Text size" }).fill("41");
  await page.keyboard.press("Enter");
  await pick(page, "Line spacing", "Loose");
  let t = await text();
  expect([t.fontSize, t.lineHeight]).toEqual([41, 1.6]);
  expect(t.height).toBeCloseTo(2 * 41 * 1.6, 0);
  await panel(page).getByRole("button", { name: /Typeface/ }).click();
  await page.getByRole("option", { name: "Sans", exact: true }).click();
  await expect.poll(async () => (await text()).fontFamily).toBe(6);
  t = await text();
  expect(t.lineHeight).toBe(1.7);
  expect(t.height).toBeCloseTo(2 * 41 * 1.7, 0);
});

test("corners and opacity take exact values; a note's shadow keeps its faintness", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "corners");
  await createBoard(page);
  await drawRectangle(page, 300, 250, 200, 120);
  const rect = async () => (await all(page)).find((e) => e.type === "rectangle")! as unknown as { roundness: { type: number; value: number } | null; opacity: number };
  const corners = panel(page).getByRole("slider", { name: "Corners" });
  await corners.focus();
  await page.keyboard.down("End");
  await page.keyboard.up("End");
  expect((await rect()).roundness).toEqual({ type: 3, value: 30 });
  await panel(page).getByRole("textbox", { name: "Corner radius" }).fill("12");
  await page.keyboard.press("Enter");
  expect((await rect()).roundness?.value).toBe(12);
  await panel(page).getByRole("textbox", { name: "Corner radius" }).fill("0");
  await page.keyboard.press("Enter");
  expect((await rect()).roundness).toBeNull();
  await undo(page);
  expect((await rect()).roundness?.value).toBe(12);
  await panel(page).getByRole("textbox", { name: "Opacity, percent" }).fill("37");
  await page.keyboard.press("Enter");
  expect((await rect()).opacity).toBe(37);

  await page.mouse.click(700, 600);
  await page.keyboard.press("n");
  await page.keyboard.type("Faint");
  await page.keyboard.press("Escape");
  await panel(page).getByRole("textbox", { name: "Opacity, percent" }).fill("50");
  await page.keyboard.press("Enter");
  const parts = (await all(page)).filter((e) => e.customData).map((e) => [(e.customData as { drawlithNote?: string }).drawlithNote, e.opacity]);
  expect(Object.fromEntries(parts)).toMatchObject({ note: 50, shadow: 7 });
});
