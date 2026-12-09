import { expect, test } from "@playwright/test";
import { drawRectangle, newSignedInPage } from "./helpers";

test("organise boards: rename, move, search, trash and restore", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "dash");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // A board with content, renamed in the editor.
  await page.getByRole("button", { name: "New board" }).first().click();
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await drawRectangle(page, 400, 300);
  await page.getByRole("button", { name: /^Board name/ }).click();
  const name = page.getByRole("textbox", { name: "Board name" });
  await name.fill("Roadmap");
  await name.press("Enter");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });

  // Back on the dashboard (a kept-alive route), the list is current.
  await page.getByRole("link", { name: "Back to all boards" }).click();
  await expect(page.getByRole("heading", { name: "All boards" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Roadmap/ })).toBeVisible();

  // A folder, and the board moved into it from the board's menu.
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByRole("textbox", { name: "Folder name" }).fill("Work");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: /Roadmap/ }).hover();
  await page.getByRole("button", { name: "Actions for Roadmap" }).click();
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Work" }).click();
  await expect(page.getByText("Moved", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Roadmap/ })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Folders" }).getByRole("link", { name: /Work/ }).click();
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Roadmap/ })).toBeVisible();

  // Search finds it by name from anywhere.
  await page.goto("/");
  await page.getByRole("searchbox", { name: "Search boards" }).fill("Road");
  await expect(page.getByRole("link", { name: /Roadmap/ })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();

  // Trash and restore.
  await page.getByRole("navigation", { name: "Folders" }).getByRole("link", { name: /Work/ }).click();
  await page.getByRole("checkbox", { name: "Select Roadmap" }).check();
  await page.getByRole("toolbar", { name: "Selected items" }).getByRole("button", { name: "Move to trash" }).click();
  await expect(page.getByRole("link", { name: /Roadmap/ })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Folders" }).getByRole("link", { name: "Trash" }).click();
  await expect(page.getByRole("heading", { name: "Trash" })).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).first().click();
  await expect(page.getByText("The trash is empty.")).toBeVisible();
  await page.getByRole("link", { name: "All boards", exact: true }).click();
  await page.getByRole("navigation", { name: "Folders" }).getByRole("link", { name: /Work/ }).click();
  await expect(page.getByRole("link", { name: /Roadmap/ })).toBeVisible();

  // Dark is the default; switching to light applies at once and holds on the board.
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Account and theme" }).click();
  await page.getByRole("menuitem", { name: "Dark theme" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByRole("link", { name: /Roadmap/ }).click();
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await expect(page.locator("html")).not.toHaveClass(/dark/);

  expect(errors).toEqual([]);
});
