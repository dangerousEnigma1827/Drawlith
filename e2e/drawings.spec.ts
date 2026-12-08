import { expect, test, type Page } from "@playwright/test";
import { admin, createBoard, drawRectangle, newSignedInPage, serverElements, waitForSaved } from "./helpers";

const doc = (page: Page) => page.getByRole("textbox", { name: "Document" });
const block = (page: Page, n = 0) => doc(page).locator(".drawing-block").nth(n);
/** Shapes drawn in a block's live preview (Excalidraw's SVG draws each shape as a group of paths). */
const shapes = (page: Page, n = 0) => block(page, n).locator("svg g[stroke-linecap]");

test("drawings in documents: new ones belong to the document, linked canvases stay live", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "drawings");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const boardId = await createBoard(page);
  await drawRectangle(page, 400, 300);
  await waitForSaved(page);

  // A document with a new drawing.
  await page.getByRole("button", { name: /^Page: / }).click();
  await page.getByRole("button", { name: "New document" }).click();
  await page.waitForURL(/&page=/);
  const docId = new URL(page.url()).searchParams.get("page")!;
  await page.getByLabel("Page title").fill("Design notes");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/drawing");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /New drawing/ }).click();
  await expect(block(page)).toContainText("An empty drawing");

  // Edit it in the full canvas editor, then come back: the block shows what was drawn.
  await block(page).getByRole("button", { name: "Edit drawing" }).click();
  const overlay = page.getByRole("dialog", { name: "Edit drawing" });
  await expect(overlay.locator("canvas.interactive")).toBeVisible();
  await drawRectangle(page, 500, 400);
  await drawRectangle(page, 700, 400);
  await waitForSaved(page);
  await overlay.getByRole("button", { name: "Back to Design notes" }).click();
  await expect(overlay).toHaveCount(0);
  await expect(shapes(page)).toHaveCount(2);

  // That drawing belongs to the document: it is not listed as a page of the board.
  const inline = (await admin().from("scenes").select("id, embedded_in").eq("board_id", boardId).not("embedded_in", "is", null)).data!;
  expect(inline).toHaveLength(1);
  expect(inline[0].embedded_in).toBe(docId);
  expect((await serverElements(inline[0].id)).length).toBe(2);
  await page.getByRole("button", { name: /^Page: / }).click();
  await expect(page.getByRole("dialog", { name: "Pages" }).getByRole("link")).toHaveCount(2);
  await page.keyboard.press("Escape");

  // Link the board's own canvas below it.
  await doc(page).locator("p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/drawing");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Canvas", exact: true }).click();
  await expect(block(page, 1)).toContainText("Linked canvas");
  await expect(shapes(page, 1)).toHaveCount(1);

  // Height follows the handle, and is kept in the document.
  const handle = block(page, 1).getByRole("separator", { name: "Drawing height" });
  await handle.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(handle).toHaveAttribute("aria-valuenow", "420");

  // Someone draws on the linked canvas elsewhere: the block follows live.
  const { page: other } = await newSignedInPage(browser, "drawings2");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("radio", { name: "Whole board" }).click();
  await page.getByRole("button", { name: "Create edit link" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await page.keyboard.press("Escape");
  const token = (await admin().from("share_links").select("token").eq("scene_id", boardId).eq("role", "editor").single()).data!.token;
  await other.goto(`/join#${token}`);
  await other.waitForURL(/\/board\?id=/);
  await expect(other.locator("canvas.interactive")).toBeVisible();
  await drawRectangle(other, 800, 500);
  await waitForSaved(other);
  await expect(shapes(page, 1)).toHaveCount(2, { timeout: 20_000 });

  // Pan and zoom in place.
  await block(page, 1).getByRole("button", { name: "Zoom in" }).click();
  await expect(block(page, 1).getByRole("button", { name: "Fit the drawing" })).not.toHaveText("Fit");

  expect(errors).toEqual([]);
});
