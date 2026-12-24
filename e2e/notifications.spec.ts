import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, newSignedInPage } from "./helpers";

async function board(browser: Parameters<typeof newSignedInPage>[0], tag: string) {
  const { page } = await newSignedInPage(browser, tag);
  await createBoard(page);
  await expect(page.getByRole("button", { name: "Rectangle", exact: true })).toBeVisible();
  return page;
}

const paste = (page: Page, text: string) =>
  page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData("text/plain", t);
    document.querySelector("canvas.interactive")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);

/** Keeps panning the board until the toast goes (every engine render used to restart its timer). Returns how long it lasted. */
async function lifetime(page: Page, limit = 12_000) {
  const toast = page.locator(".engine .Toast");
  await expect(toast).toBeVisible();
  const start = Date.now();
  for (let i = 0; Date.now() - start < limit && (await toast.count()); i++) {
    await page.mouse.wheel(0, i % 2 ? 20 : -20);
    await page.waitForTimeout(60);
  }
  return Date.now() - start;
}

test("the paste hint leaves by itself while you keep working, and on Escape", async ({ browser }) => {
  const page = await board(browser, "toast");
  await page.mouse.move(500, 300);
  await paste(page, "one\ntwo");
  const ms = await lifetime(page);
  expect(ms).toBeLessThan(3500);

  // Ctrl+Alt+C copies styles and says so; repeating it doesn't keep the message up.
  await page.keyboard.press("Escape");
  await drawRectangle(page, 400, 450);
  await page.keyboard.press("Control+Alt+c");
  const toast = page.locator(".engine .Toast");
  await expect(toast).toBeVisible();
  await page.waitForTimeout(1500);
  await page.keyboard.press("Control+Alt+c");
  await page.waitForTimeout(2200);
  await expect(toast).toHaveCount(0, { timeout: 100 });

  await page.keyboard.press("Control+Alt+c");
  await expect(toast).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toast).toHaveCount(0, { timeout: 500 });
});

test("a file that can't be opened stays said until dismissed", async ({ browser }) => {
  const page = await board(browser, "toast-error");
  await page.locator('input[type="file"][accept*=".excalidraw"]').setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("nope") });
  const toast = page.locator(".engine .Toast");
  await expect(toast).toContainText("bad.json");
  await page.waitForTimeout(6000);
  await page.keyboard.press("Escape");
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "close" }).click();
  await expect(toast).toHaveCount(0);
});

test("a link's tooltip goes when the pointer leaves the board", async ({ browser }) => {
  const page = await board(browser, "toast-link");
  await drawRectangle(page, 400, 300);
  await page.keyboard.press("Control+k");
  const input = page.locator(".excalidraw-hyperlinkContainer input");
  await input.fill("https://example.com");
  await input.press("Enter");
  await page.keyboard.press("Escape");
  await page.mouse.click(800, 550);
  const tip = page.locator(".excalidraw-tooltip--visible");
  // The link icon sits just off the shape's top right corner.
  for (let x = 515; x < 545 && !(await tip.count()); x += 4)
    for (let y = 280; y < 305 && !(await tip.count()); y += 4) {
      await page.mouse.move(x, y);
      await page.waitForTimeout(350);
    }
  await expect(tip).toBeVisible();
  await page.getByRole("button", { name: "Rectangle", exact: true }).hover();
  await expect(tip).toBeHidden({ timeout: 1000 });
});

test("on the boards page an error stays until dismissed, and a toolbar tooltip leaves with the pointer", async ({ browser }) => {
  const page = await board(browser, "toast-dash");
  const tool = page.getByRole("button", { name: "Rectangle", exact: true });
  await page.mouse.move(500, 300);
  const box = (await tool.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20, { steps: 10 });
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.mouse.move(500, 300);
  await expect(page.getByRole("tooltip")).toHaveCount(0, { timeout: 500 });

  await page.goto("/");
  const card = page.locator('[data-rename^="s:"]').first();
  await expect(card).toBeVisible();
  // Saves fail, loading still works.
  await page.route("**/rest/v1/**", (r) => (["PATCH", "DELETE"].includes(r.request().method()) || /trash/.test(r.request().url()) ? r.fulfill({ status: 500, json: { message: "no" } }) : r.fallback()));
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Move to trash" }).last().click();
  const alert = page.getByRole("alert").filter({ hasText: "That didn't work" });
  await expect(alert).toBeVisible();
  await page.waitForTimeout(4000);
  await expect(alert).toBeVisible();
  await alert.getByRole("button", { name: "Dismiss" }).click();
  await expect(alert).toHaveCount(0);
});
