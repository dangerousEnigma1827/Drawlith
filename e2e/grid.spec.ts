import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, localElements, newSignedInPage, sceneIdFrom, waitForSaved } from "./helpers";

const item = (page: Page, name: RegExp) => page.getByRole("menuitem", { name });
async function pick(page: Page, name: RegExp) {
  await page.getByRole("button", { name: "Board menu" }).click();
  await item(page, name).click();
}
async function expectMenu(page: Page, ...names: RegExp[]) {
  await page.getByRole("button", { name: "Board menu" }).click();
  for (const name of names) await expect(item(page, name)).toBeVisible();
  await page.keyboard.press("Escape");
}
async function shape(page: Page) {
  await page.waitForTimeout(450);
  return (await localElements(page, sceneIdFrom(page)))[0];
}
/** Moves the unfilled rectangle by its left edge. */
async function dragBy(page: Page, x: number, y: number, dx: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: dx });
  await page.mouse.up();
}

test("the grid shows without holding anything; Snap to grid is separate and stays with the board", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "grid");
  await createBoard(page);
  await pick(page, /Show grid/);
  await expectMenu(page, /Show grid.*, on/, /Snap to grid.*, off/);

  // Drawn and moved to the pixel, with the grid showing.
  await drawRectangle(page, 403, 307, 123, 81);
  const drawn = await shape(page);
  expect([drawn.width, drawn.height]).toEqual([123, 81]);
  await dragBy(page, 403, 365, 7);
  expect((await shape(page)).x - drawn.x).toBeCloseTo(7);

  // Snapping on, grid hidden: each keeps its own state, through a reload.
  await pick(page, /Snap to grid/);
  await pick(page, /Snap to objects/);
  await expectMenu(page, /Show grid.*, on/, /Snap to grid.*, on/, /Snap to objects.*, on/);
  await pick(page, /Snap to objects/);
  await pick(page, /Show grid/);
  await waitForSaved(page);
  await page.reload();
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await expectMenu(page, /Show grid.*, off/, /Snap to grid.*, on/);
  const before = await shape(page);
  const box = await page.evaluate(() => [innerWidth / 2, innerHeight / 2]);
  await dragBy(page, box[0] - before.width / 2, box[1] + 15, 33);
  const after = await shape(page);
  expect(after.x).not.toBe(before.x);
  expect(Math.abs(after.x % 20)).toBe(0);
});
