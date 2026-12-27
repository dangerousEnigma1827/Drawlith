import { expect, test, type Locator, type Page } from "@playwright/test";
import { drawRectangle } from "./helpers";

/** A guest's draft lives in the browser, so these need no account and no server. */
async function openDraft(page: Page) {
  await page.addInitScript(() => {
    const user = { id: "00000000-0000-4000-8000-000000000001", is_anonymous: true, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
    const session = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user };
    localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
  });
  await page.goto(`/board?id=${crypto.randomUUID()}&new=1`);
  await expect(page.locator("canvas.interactive")).toBeVisible({ timeout: 60_000 });
}

/** Wholly inside what is seen, also when the page itself is zoomed. */
const onScreen = (l: Locator) =>
  expect
    .poll(() =>
      l.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const v = visualViewport!;
        return r.width > 0 && r.left >= v.offsetLeft && r.top >= v.offsetTop && r.right <= v.offsetLeft + v.width && r.bottom <= v.offsetTop + v.height;
      }),
    )
    .toBe(true);

const panelOf = (page: Page) => page.getByRole("complementary", { name: "Properties" });
const barOf = (page: Page) => page.getByRole("toolbar", { name: "Style of the selection" });

test("a pinch over the panel never zooms the page, and a page that arrives zoomed can be zoomed out", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDraft(page);
  await drawRectangle(page, 400, 300);
  await onScreen(panelOf(page));
  const cdp = await page.context().newCDPSession(page);
  const pinch = (x: number, y: number, scaleFactor: number) => cdp.send("Input.synthesizePinchGesture", { x, y, scaleFactor, relativeSpeed: 800, gestureSourceType: "mouse" });
  const scale = () => page.evaluate(() => visualViewport!.scale);
  // The panel, the tray and the board's name.
  for (const [x, y] of [[1290, 300], [720, 860], [80, 30]]) {
    await pinch(x, y, 2);
    expect(await scale()).toBe(1);
  }
  await onScreen(panelOf(page));

  await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
  await expect.poll(scale).toBe(2);
  await pinch(300, 200, 0.4);
  await expect.poll(scale).toBe(1);
  await onScreen(panelOf(page));
});

test("the panel stays on screen and scrolls inside, at every size with room for it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDraft(page);
  await drawRectangle(page, 400, 300);
  // 1152 and 960 are a 1440 screen at 125% and 150% browser zoom.
  for (const [width, height] of [[1920, 1080], [1280, 600], [1152, 720], [960, 600], [900, 400]]) {
    await page.setViewportSize({ width, height });
    await onScreen(panelOf(page));
    await onScreen(barOf(page));
    const last = panelOf(page).getByRole("button").last();
    await last.scrollIntoViewIfNeeded();
    await onScreen(last);
  }
});

test("the style bar never leaves the screen or slides under a side panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDraft(page);
  await drawRectangle(page, 960, 300);
  const clear = async () => {
    const bar = (await barOf(page).boundingBox())!;
    const panel = (await panelOf(page).boundingBox())!;
    return bar.x + bar.width <= panel.x;
  };
  await expect.poll(clear).toBe(true);
  // The selection scrolled away above the top.
  await page.mouse.move(600, 600);
  await page.mouse.wheel(0, 900);
  await onScreen(barOf(page));
  await onScreen(panelOf(page));
});
