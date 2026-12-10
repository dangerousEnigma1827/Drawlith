import { expect, test, type Page } from "@playwright/test";
import { admin, createBoard, newSignedInPage, serverElements, waitForSaved } from "./helpers";

const blocks = (page: Page) => page.getByRole("textbox", { name: "Rich text block" });
type Row = { data: { type: string; customData?: { drawlithRich?: { text: string } } } };
const texts = async (id: string) =>
  ((await serverElements(id)) as unknown as Row[]).filter((r) => r.data.type === "embeddable").map((r) => r.data.customData?.drawlithRich?.text ?? "");

test("rich text blocks on the canvas: write, undo, duplicate, share, export", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "rich");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const boardId = await createBoard(page);

  // M makes a block and starts writing in it; tool keys (r, n, b, t…) are just letters while writing.
  await page.keyboard.press("m");
  await expect(blocks(page)).toHaveAttribute("contenteditable", "true");
  await page.keyboard.type("# Launch plan");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ship the **pages** first, then rename notes");
  await page.keyboard.press("Enter");
  await page.keyboard.type("[] docs");
  await expect(blocks(page).locator("h1")).toHaveText("Launch plan");
  await expect(blocks(page).locator("strong")).toHaveText("pages");
  await expect(blocks(page).locator("ul[data-type=taskList] li")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(blocks(page)).toHaveAttribute("contenteditable", "false");
  await waitForSaved(page);
  await expect.poll(async () => (await serverElements(boardId)).length).toBe(1);
  await expect.poll(() => texts(boardId)).toEqual(["Launch plan\nShip the pages first, then rename notes\ndocs"]);

  // Its height followed the writing.
  const h = (await serverElements(boardId))[0].data as { height: number };
  expect(h.height).toBeGreaterThan(120);

  // Undo on the canvas takes back the last writing, and redo brings it back. Each pause in typing
  // is a step, so how many steps the list took depends on typing speed: undo until it is gone.
  const list = blocks(page).locator("ul[data-type=taskList]");
  let steps = 0;
  while (steps < 8) {
    await page.keyboard.press("Control+z");
    steps++;
    // Give each undo time to show before deciding on another, or a slow one is undone twice.
    if (await list.waitFor({ state: "detached", timeout: 2000 }).then(() => true, () => false)) break;
  }
  await expect(list).toHaveCount(0);
  for (let i = 0; i < steps; i++) await page.keyboard.press("Control+Shift+z");
  await expect(blocks(page).locator("ul[data-type=taskList] li")).toHaveCount(1);

  // Duplicate makes a second block with the same writing.
  await page.keyboard.press("Control+d");
  await expect(blocks(page)).toHaveCount(2);
  await waitForSaved(page);
  await expect.poll(async () => (await texts(boardId)).length).toBe(2);

  // Double-click to write again.
  const box = (await blocks(page).first().boundingBox())!;
  // Empty board above the block (below it is the toolbar).
  await page.mouse.click(box.x + box.width / 2, box.y - 120);
  await page.mouse.dblclick(box.x + 40, box.y + 20);
  await expect(page.locator(".rich-block [contenteditable=true]")).toHaveCount(1);

  // A second person sees it, rendered as rich text.
  await page.keyboard.press("Escape");
  const { page: other } = await newSignedInPage(browser, "rich2");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Create edit link" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await page.keyboard.press("Escape");
  const token = (await admin().from("share_links").select("token").eq("scene_id", boardId).eq("role", "editor").single()).data!.token;
  await other.goto(`/join#${token}`);
  await other.waitForURL(/\/board\?id=/);
  await expect(blocks(other).first().locator("h1")).toHaveText("Launch plan");

  // Reload keeps it; exports draw it as text.
  await page.reload();
  await expect(blocks(page).first().locator("h1")).toHaveText("Launch plan");
  await page.keyboard.press("Control+Shift+e");
  const dialog = page.getByRole("dialog", { name: /Export/ });
  await expect(dialog.locator("svg text").filter({ hasText: "Launch plan" }).first()).toBeAttached();

  expect(errors).toEqual([]);
});
