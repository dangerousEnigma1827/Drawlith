import { expect, test, type Page } from "@playwright/test";
import { admin, createBoard, newSignedInPage, waitForSaved } from "./helpers";

const doc = (page: Page) => page.getByRole("textbox", { name: "Document" });

async function newDocument(page: Page, title: string) {
  await page.getByRole("button", { name: /^Page: / }).click();
  await page.getByRole("button", { name: "New document" }).click();
  await page.waitForURL(/&page=/);
  await page.getByLabel("Page title").fill(title);
  await page.keyboard.press("Enter");
  await expect(doc(page)).toBeFocused();
  return new URL(page.url()).searchParams.get("page")!;
}

test("documents: blocks, shortcuts, find and replace, persistence and live co-editing", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "docs");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const boardId = await createBoard(page);
  const docId = await newDocument(page, "Field notes");
  const k = page.keyboard;

  // Markdown shortcuts make blocks as you type.
  await k.type("# Plan");
  await k.press("Enter");
  await k.type("- first");
  await k.press("Enter");
  await k.type("second");
  await k.press("Enter");
  await k.press("Enter");
  await k.type("[ ] call the venue");
  await k.press("Enter");
  await k.press("Enter");
  await k.type("> a quote");
  await k.press("Enter");
  await k.press("Enter");
  await k.type("Some **bold** and *italic* and `code`.");
  await k.press("Enter");
  await expect(doc(page).locator("h1")).toHaveText("Plan");
  await expect(doc(page).locator("ul:not([data-type]) > li")).toHaveCount(2);
  await expect(doc(page).locator('ul[data-type="taskList"] li > div')).toHaveText("call the venue");
  await expect(doc(page).locator("blockquote")).toHaveText("a quote");
  await expect(doc(page).locator("strong")).toHaveText("bold");
  await expect(doc(page).locator("em")).toHaveText("italic");
  await expect(doc(page).locator("p code")).toHaveText("code");

  // Slash menu: a table, an equation, a callout you can leave with Enter, a toggle.
  await k.type("/table");
  await k.press("Enter");
  await expect(doc(page).locator("table tr")).toHaveCount(3);
  await page.getByRole("button", { name: "Delete table" }).click();
  await expect(doc(page).locator("table")).toHaveCount(0);
  await k.type("/equation");
  await k.press("Enter");
  await page.getByLabel("LaTeX").fill("E = mc^2");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(doc(page).locator(".katex").first()).toBeVisible();
  await doc(page).locator("p").last().click();
  await k.press("End");
  await k.type("/callout");
  await k.press("Enter");
  await k.type("Bring the projector");
  await k.press("Enter");
  await k.press("Enter");
  await k.type("After the callout");
  await expect(doc(page).locator("aside.callout")).toHaveText("Bring the projector");

  // Undo takes back typing; redo puts it back.
  await k.press("Control+z");
  await expect(doc(page)).not.toContainText("After the callout");
  await k.press("Control+Shift+z");
  await expect(doc(page)).toContainText("After the callout");

  // Find and replace.
  await k.press("Control+f");
  await page.getByRole("searchbox", { name: "Find" }).or(page.getByLabel("Find", { exact: true })).fill("venue");
  await expect(page.getByText("1 of 1")).toBeVisible();
  await page.getByLabel("Replace with").fill("hall");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(doc(page).locator('ul[data-type="taskList"] li > div')).toHaveText("call the hall");
  await page.getByRole("button", { name: "Close find" }).click();

  // Saved to the server, searchable, and back after a reload.
  await waitForSaved(page);
  await expect.poll(async () => (await admin().from("doc_updates").select("seq").eq("scene_id", docId)).data?.length ?? 0).toBeGreaterThan(0);
  const row = await admin().from("scenes").select("search_text, kind, board_id").eq("id", docId).single();
  expect(row.data?.kind).toBe("doc");
  expect(row.data?.board_id).toBe(boardId);
  expect(row.data?.search_text).toContain("call the hall");
  await page.reload();
  await expect(doc(page).locator("h1")).toHaveText("Plan");
  await expect(doc(page).locator("aside.callout")).toHaveText("Bring the projector");

  // Live co-editing: an editor joins through a link and both type at once; both end up with everything.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Create edit link" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await page.keyboard.press("Escape");
  const token = (await admin().from("share_links").select("token").eq("scene_id", boardId).eq("role", "editor").single()).data!.token;
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/join#${token}`);
  await guest.getByLabel("Your name").fill("Robin");
  await guest.getByRole("button", { name: "Open board" }).click();
  await guest.waitForURL(/\/board\?id=/);
  await guest.goto(`/board?id=${boardId}&page=${docId}`);
  await expect(doc(guest).locator("h1")).toHaveText("Plan");

  await doc(page).locator("h1").click();
  await page.keyboard.press("End");
  await doc(guest).locator("blockquote p").click();
  await guest.keyboard.press("End");
  await Promise.all([page.keyboard.type(" for Friday", { delay: 30 }), guest.keyboard.type(" from Robin", { delay: 30 })]);
  for (const p of [page, guest]) {
    // (Contained, not exact: the other person's caret label sits inside the line they are on.)
    await expect(doc(p).locator("h1")).toContainText("Plan for Friday");
    await expect(doc(p).locator("blockquote")).toContainText("a quote from Robin");
  }
  // Each sees the other's caret, with a name.
  await expect(doc(page).locator(".collaboration-carets__label", { hasText: "Robin" })).toBeVisible();

  // Offline edits are kept and merged when the connection returns.
  await guest.context().setOffline(true);
  await doc(guest).locator("h1").click();
  await guest.keyboard.press("End");
  await guest.keyboard.type("!");
  await guest.context().setOffline(false);
  await expect(doc(page).locator("h1")).toContainText("Plan for Friday!", { timeout: 20_000 });

  expect(errors).toEqual([]);
});

test("a viewer reads a document but cannot change it", async ({ browser }) => {
  test.setTimeout(120_000);
  const { page } = await newSignedInPage(browser, "docview");
  const boardId = await createBoard(page);
  const docId = await newDocument(page, "Read only");
  await page.keyboard.type("Visible to viewers");
  await waitForSaved(page);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Create view link" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  const token = (await admin().from("share_links").select("token").eq("scene_id", boardId).eq("role", "viewer").single()).data!.token;

  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(`/join#${token}`);
  await viewer.getByLabel("Your name").fill("Sam");
  await viewer.getByRole("button", { name: "Open board" }).click();
  await viewer.waitForURL(/\/board\?id=/);
  await viewer.goto(`/board?id=${boardId}&page=${docId}`);
  await expect(doc(viewer)).toContainText("Visible to viewers");
  await expect(doc(viewer)).toHaveAttribute("contenteditable", "false");
});
