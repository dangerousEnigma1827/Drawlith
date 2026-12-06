import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, localElementCount, newSignedInPage, serverElements, waitForSaved } from "./helpers";

const live = async (sceneId: string) => (await serverElements(sceneId)).length;

async function openHistory(page: Page) {
  await page.getByRole("button", { name: "Version history" }).click();
  return page.getByRole("dialog", { name: "Version history" });
}

test("name a version, restore it, and each board keeps its own history", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "history");
  const first = await createBoard(page);
  await drawRectangle(page, 300, 250);
  await waitForSaved(page);

  // Name the board as it is now: one rectangle.
  let history = await openHistory(page);
  await history.getByLabel("Name the board as it is now").fill("One box");
  await history.getByRole("button", { name: "Save", exact: true }).click();
  await expect(history.getByRole("button", { name: /One box/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Draw a second rectangle, then restore the named version.
  await drawRectangle(page, 600, 300);
  await waitForSaved(page);
  await expect.poll(() => live(first)).toBe(2);
  history = await openHistory(page);
  await history.getByRole("button", { name: /One box/ }).click();
  await history.getByRole("button", { name: "Restore this version" }).click();
  // Asked once more, inside the dialog.
  await history.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(history).toHaveCount(0);
  await expect.poll(() => localElementCount(page, first)).toBe(1);
  await expect.poll(() => live(first)).toBe(1);

  // A second board, reached by navigating (the editor route is kept alive), shows only its own history.
  await page.getByRole("link", { name: "Back to all boards" }).click();
  await page.getByRole("button", { name: "New board" }).first().click();
  await page.waitForURL((u) => !u.href.includes(first));
  await expect(page.locator("canvas.interactive")).toBeVisible();
  history = await openHistory(page);
  await expect(history.getByText("No versions yet.", { exact: false })).toBeVisible();
  await expect(history.getByRole("button", { name: /One box/ })).toHaveCount(0);
});
