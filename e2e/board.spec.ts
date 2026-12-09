import { expect, test } from "@playwright/test";
import { drawRectangle, newSignedInPage, sceneIdFrom, serverElements, waitForSaved } from "./helpers";

test("create a board, draw, and it is saved to the server and listed on the dashboard", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "board");
  await page.getByRole("button", { name: "New board" }).first().click();
  await page.waitForURL(/\/board\?id=/);
  const canvas = page.locator("canvas.interactive");
  await expect(canvas).toBeVisible();
  await drawRectangle(page, 400, 300);
  await waitForSaved(page);
  const sceneId = sceneIdFrom(page);
  await expect.poll(async () => (await serverElements(sceneId)).length).toBe(1);

  // Reload: content comes back.
  await page.reload();
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await waitForSaved(page);
  await expect.poll(async () => (await serverElements(sceneId)).length).toBe(1);

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Untitled/ })).toBeVisible();
});
