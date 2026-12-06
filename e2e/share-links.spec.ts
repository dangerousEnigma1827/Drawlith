import { expect, test } from "@playwright/test";
import { createBoard, drawRectangle, newSignedInPage, waitForSaved } from "./helpers";

// The editor route is kept alive between boards, so sharing must always reflect the board on screen.
test("the share dialog shows the links of the board you are on", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "sharenav");
  await createBoard(page);
  await drawRectangle(page, 300, 250);
  await waitForSaved(page);
  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("button", { name: "Create edit link" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Another board: no links yet.
  await page.getByRole("link", { name: "Back to all boards" }).click();
  await page.getByRole("button", { name: "New board" }).first().click();
  await expect(page.getByText("An empty board")).toBeVisible();
  await drawRectangle(page, 300, 250);
  await waitForSaved(page);
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Create edit link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Back to the first board: its link is still there.
  await page.goBack();
  await page.getByRole("link", { name: /Untitled/ }).last().click();
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(1);
});
