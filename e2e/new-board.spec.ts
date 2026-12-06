import { expect, test, type Page } from "@playwright/test";
import { admin, drawRectangle, newSignedInPage } from "./helpers";

const boardId = (page: Page) => new URL(page.url()).searchParams.get("id")!;

/** A fresh board: the editor is up, nothing from another board leaked in. */
async function expectNewBoard(page: Page) {
  await page.waitForURL(/\/board\?id=/);
  await expect(page.getByText("This board isn't available")).toHaveCount(0);
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await expect(page.getByText("An empty board")).toBeVisible();
}

// Next keeps visited routes mounted (cacheComponents), so opening a second board must not reuse the first one's state.
test("new boards open fresh from the button, the N key and inside a folder", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "newboard");

  await page.keyboard.press("n");
  await expectNewBoard(page);
  const first = boardId(page);
  await drawRectangle(page, 400, 300);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });

  // Back to the dashboard and N again: a second, empty board.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "All boards" })).toBeVisible();
  await page.keyboard.press("n");
  await expectNewBoard(page);
  expect(boardId(page)).not.toBe(first);

  // A folder, then a board inside it with the button.
  await page.goto("/");
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByRole("textbox", { name: "Folder name" }).fill("Plans");
  await page.keyboard.press("Enter");
  await page.getByRole("navigation", { name: "Folders" }).getByRole("link", { name: /Plans/ }).click();
  await expect(page.getByRole("heading", { name: "Plans" })).toBeVisible();
  await page.getByRole("button", { name: "New board" }).first().click();
  await expectNewBoard(page);
  await drawRectangle(page, 400, 300);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });

  // N inside the folder, after visiting a board: fresh, survives a reload, and lands in the folder.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Plans" })).toBeVisible();
  await page.keyboard.press("n");
  await expectNewBoard(page);
  const last = boardId(page);
  await drawRectangle(page, 400, 300);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await expect(page.getByText("This board isn't available")).toHaveCount(0);
  const { data } = await admin().from("scenes").select("folder_id, folders(name)").eq("id", last).single();
  expect((data as unknown as { folders: { name: string } }).folders.name).toBe("Plans");

  // Opening the first board again shows the first board.
  await page.goto(`/board?id=${first}`);
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await expect(page.getByText("An empty board")).toHaveCount(0);
});
