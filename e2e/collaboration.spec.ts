import { expect, test } from "@playwright/test";
import {
  createBoard,
  drawRectangle,
  localElementCount,
  newSignedInPage,
  serverElements,
  shareToken,
  waitForSaved,
} from "./helpers";

test("a guest with an edit link draws live with the owner; a viewer cannot edit", async ({ browser }) => {
  const owner = await newSignedInPage(browser, "owner");
  const sceneId = await createBoard(owner.page);
  await drawRectangle(owner.page, 300, 250);
  await waitForSaved(owner.page);

  // Owner creates both links.
  await owner.page.getByRole("button", { name: "Share" }).click();
  await owner.page.getByRole("button", { name: "Create edit link" }).click();
  await owner.page.getByRole("button", { name: "Create view link" }).click();
  await expect(owner.page.getByRole("button", { name: "Copy link" })).toHaveCount(2);
  await owner.page.keyboard.press("Escape");

  // Guest joins without an account.
  const guestCtx = await browser.newContext();
  const guest = await guestCtx.newPage();
  await guest.goto(`/join#${await shareToken(sceneId, "editor")}`);
  await guest.getByLabel("Your name").fill("Robin");
  await guest.getByRole("button", { name: "Open board" }).click();
  await guest.waitForURL(/\/board\?id=/);
  await waitForSaved(guest);
  await expect.poll(() => localElementCount(guest, sceneId)).toBe(1);

  // Presence: the owner sees Robin.
  await expect(owner.page.getByRole("listitem").filter({ hasText: "Robin" })).toBeVisible();

  // Guest draws; it reaches the server and the owner's board.
  await drawRectangle(guest, 600, 300);
  await waitForSaved(guest);
  await expect.poll(async () => (await serverElements(sceneId)).length).toBe(2);
  await expect.poll(() => localElementCount(owner.page, sceneId)).toBe(2);

  // A viewer sees the board but cannot change it.
  const viewerCtx = await browser.newContext();
  const viewer = await viewerCtx.newPage();
  await viewer.goto(`/join#${await shareToken(sceneId, "viewer")}`);
  await viewer.getByLabel("Your name").fill("Sam");
  await viewer.getByRole("button", { name: "Open board" }).click();
  await expect(viewer.getByRole("status").filter({ hasText: "View only" })).toBeVisible();
  await expect.poll(() => localElementCount(viewer, sceneId)).toBe(2);
  await expect(viewer.getByRole("button", { name: "Rectangle", exact: true })).toHaveCount(0);

  // Deleting the edit link removes the guest's access.
  await owner.page.getByRole("button", { name: "Share" }).click();
  await owner.page.getByRole("button", { name: "Delete link" }).first().click();
  await owner.page.getByRole("button", { name: "Remove access" }).click();
  await expect(owner.page.getByRole("button", { name: "Delete link" })).toHaveCount(1);
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "This board isn't available" })).toBeVisible();
});

test("edits made offline are kept and synced after reconnecting", async ({ browser }) => {
  const { page, context } = await newSignedInPage(browser, "offline");
  const sceneId = await createBoard(page);
  await drawRectangle(page, 300, 250);
  await waitForSaved(page);

  await context.setOffline(true);
  await drawRectangle(page, 600, 250);
  await expect(page.getByRole("status").filter({ hasText: /Offline|Saved on this device/ })).toBeVisible();
  await expect.poll(() => localElementCount(page, sceneId)).toBe(2);
  expect((await serverElements(sceneId)).length).toBe(1);

  await context.setOffline(false);
  await waitForSaved(page);
  await expect.poll(async () => (await serverElements(sceneId)).length).toBe(2);
});
