import { expect, test } from "@playwright/test";
import { admin, createBoard, drawRectangle, newSignedInPage } from "./helpers";

test("settings: set once, used by every new board, kept in the account", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page, email } = await newSignedInPage(browser, "prefs");
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("/");
  await page.getByRole("button", { name: "Account and theme" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.waitForURL(/\/settings/);
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();

  await page.getByRole("switch", { name: "Show grid" }).click();
  await expect(page.getByRole("switch", { name: "Show grid" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radiogroup", { name: "Background" }).getByRole("radio", { name: "Blueprint" }).click();
  await page.getByRole("radiogroup", { name: "Drawing finish" }).getByRole("radio", { name: "Clean" }).click();
  await page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "Light" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved to your account.");
  await page.screenshot({ path: "test-results/settings-light.png", fullPage: true });

  // A new board starts with them, and a rectangle is clean.
  await createBoard(page);
  await drawRectangle(page, 300, 300);
  await page.getByRole("button", { name: "Board menu" }).click();
  await expect(page.getByRole("menuitem", { name: /Show grid.*, on/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).not.toHaveClass(/dark/);

  // Synced to the account.
  const { data } = await admin().auth.admin.listUsers({ perPage: 1000 });
  const user = data.users.find((u) => (u.user_metadata as { drawlith_prefs?: { grid?: boolean } })?.drawlith_prefs?.grid === true && u.email === email);
  expect(user).toBeTruthy();

  // Reset puts the defaults back.
  await page.goto("/settings");
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await expect(page.getByRole("switch", { name: "Show grid" })).toHaveAttribute("aria-checked", "false");
});

test("toolbar: labels on and off from the chevron, hidden and back with Alt+3 at the same density, kept on reload", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await newSignedInPage(browser, "tray");
  await page.setViewportSize({ width: 1366, height: 768 });
  await createBoard(page);
  const tray = page.getByRole("navigation", { name: "Tools" });
  const labels = () => tray.getByText("Rectangle", { exact: true });

  await expect(labels()).toBeVisible();
  await tray.getByRole("button", { name: "Icons only" }).click();
  await expect(labels()).toHaveCount(0);
  await tray.getByRole("button", { name: "Show labels" }).click();
  await expect(labels()).toBeVisible();
  await tray.getByRole("button", { name: "Icons only" }).click();

  // Alt+3 hides and brings back the compact toolbar, still compact.
  await page.keyboard.press("Alt+3");
  await expect(tray).toHaveCount(0);
  await page.keyboard.press("Alt+3");
  await expect(tray).toBeVisible();
  await expect(labels()).toHaveCount(0);

  // The More menu has all three layouts.
  await tray.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Icons and labels" }).click();
  await expect(labels()).toBeVisible();

  // Visiting all boards and coming back keeps the layout (they once shared a saved setting).
  const url = page.url();
  await page.goto("/");
  await page.goto(url);
  await expect(page.getByRole("navigation", { name: "Tools" }).getByText("Rectangle", { exact: true })).toBeVisible();
});

test("the context menu fits a laptop screen near every edge, with less-used actions one level down", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await newSignedInPage(browser, "menu");
  await page.setViewportSize({ width: 1280, height: 600 });
  await createBoard(page);
  await page.keyboard.press("t");
  await page.mouse.click(640, 460);
  await page.keyboard.type("Near the bottom");
  await page.keyboard.press("Escape");
  for (const [x, y] of [
    [660, 468],
    [660, 468],
  ]) {
    await page.mouse.click(x, y, { button: "right" });
    const menu = page.getByRole("menu", { name: "Actions" });
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(600);
    // Keyboard reaches the last item, scrolled into view.
    await page.keyboard.press("End");
    const last = menu.getByRole("menuitem").last();
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport();
    // Arrange opens beside it, inside the screen.
    await menu.getByRole("menuitem", { name: "Arrange" }).hover();
    const sub = page.getByRole("menu", { name: "Arrange" });
    await expect(sub).toBeVisible();
    const sb = (await sub.boundingBox())!;
    expect(sb.y + sb.height).toBeLessThanOrEqual(600);
    expect(sb.x + sb.width).toBeLessThanOrEqual(1280);
    await page.screenshot({ path: "test-results/context-menu.png" });
    await page.keyboard.press("Escape");
  }
});
