import { expect, test, type Page } from "@playwright/test";
import { admin, createBoard, drawRectangle, newSignedInPage, serverElements, waitForSaved, addPage } from "./helpers";

const navigator = (page: Page) => page.getByRole("dialog", { name: "Pages" });
async function openNavigator(page: Page) {
  await page.getByRole("button", { name: /^Page: .*Show all pages$/ }).click();
  await expect(navigator(page)).toBeVisible();
}
const pageId = (page: Page) => new URL(page.url()).searchParams.get("page");

test("a board holds several canvas pages you can add, nest, rename, trash and share alone", async ({ browser }) => {
  test.setTimeout(120_000);
  const { page } = await newSignedInPage(browser, "pages");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const boardId = await createBoard(page);

  // An existing board is its own first page, a canvas.
  await drawRectangle(page, 300, 300);
  await waitForSaved(page);
  await expect(page.getByRole("button", { name: "Page: Canvas. Show all pages" })).toBeVisible();

  // Add a second canvas page; it opens, empty, and keeps its own drawing.
  await openNavigator(page);
  await addPage(page, "canvas");
  const second = pageId(page)!;
  await expect(page.getByRole("button", { name: "Page: Untitled canvas. Show all pages" })).toBeVisible();
  await drawRectangle(page, 500, 300);
  await drawRectangle(page, 700, 300);
  // "Saved" can still be showing from the first shape when the second is drawn: wait for the server.
  await expect.poll(async () => (await serverElements(second)).length).toBe(2);
  expect((await serverElements(boardId)).length).toBe(1);

  // Rename it in the navigator.
  await openNavigator(page);
  await navigator(page).getByRole("button", { name: "Untitled canvas actions" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await navigator(page).getByLabel("Page name").fill("Wireframes");
  await page.keyboard.press("Enter");
  await expect(navigator(page).getByRole("link", { name: "Wireframes" })).toBeVisible();

  // A page inside it.
  await navigator(page).getByRole("button", { name: "Wireframes actions" }).click();
  await page.getByRole("menuitem", { name: "Add a page inside" }).click();
  await page.getByRole("menuitem", { name: "Canvas", exact: true }).click();
  // Named first, in place; Enter keeps the suggested name and opens it.
  await expect(navigator(page).getByLabel("Page name")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL((u) => u.searchParams.get("page") !== second);
  const child = pageId(page)!;
  const rows = await admin().from("scenes").select("id, board_id, parent_page_id, title").eq("board_id", boardId);
  expect(rows.data?.find((r) => r.id === child)?.parent_page_id).toBe(second);

  // Ctrl+Alt+↑ steps back through the pages in order; the board's own page is first.
  await page.locator("canvas.interactive").click({ position: { x: 900, y: 600 } });
  await page.keyboard.press("Control+Alt+ArrowUp");
  await expect.poll(() => pageId(page)).toBe(second);
  await page.keyboard.press("Control+Alt+ArrowUp");
  await expect.poll(() => pageId(page)).toBe(null);
  await expect(page.getByRole("button", { name: "Page: Canvas. Show all pages" })).toBeVisible();

  // Ctrl+P finds a page by name.
  await page.keyboard.press("Control+p");
  await navigator(page).getByPlaceholder("Find a page").fill("wire");
  await page.keyboard.press("Enter");
  await expect.poll(() => pageId(page)).toBe(second);

  // Trash takes the nested page along, and restoring brings both back.
  await openNavigator(page);
  await navigator(page).getByRole("button", { name: "Wireframes actions" }).click();
  await page.getByRole("menuitem", { name: "Move to trash" }).click();
  await expect.poll(() => pageId(page)).toBe(null);
  await openNavigator(page);
  await expect(navigator(page).getByRole("link", { name: "Wireframes" })).toHaveCount(0);
  await navigator(page).getByRole("button", { name: /Recently deleted/ }).click();
  await navigator(page).getByRole("button", { name: "Restore" }).click();
  await expect(navigator(page).getByRole("link", { name: "Wireframes" })).toBeVisible();
  await expect(navigator(page).getByRole("link", { name: "Untitled canvas" })).toBeVisible();
  await page.keyboard.press("Escape");

  // The dashboard still lists one board, not its pages.
  await page.goto("/");
  await expect(page.getByRole("link", { name: "All boards 1" })).toBeVisible();

  // Share only the Wireframes page: a guest sees that page and nothing else of the board.
  await page.goto(`/board?id=${boardId}&page=${second}`);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("radio", { name: "Only Wireframes" }).click();
  await page.getByRole("button", { name: "Create view link" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  const { data: link } = await admin().from("share_links").select("token, scene_id").eq("scene_id", second).single();
  expect(link?.scene_id).toBe(second);

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/join#${link!.token}`);
  await guest.getByLabel("Your name").fill("Robin");
  await guest.getByRole("button", { name: "Open board" }).click();
  await guest.waitForURL(/\/board\?id=/);
  await expect(guest.getByRole("button", { name: "Page: Wireframes. Show all pages" })).toBeVisible();
  await guest.getByRole("button", { name: "Page: Wireframes. Show all pages" }).click();
  await expect(navigator(guest).getByRole("link")).toHaveCount(1);
  // Opening the board's first page directly is refused by the server.
  await guest.goto(`/board?id=${boardId}`);
  await expect(guest.getByText("This board isn't available")).toBeVisible();

  expect(errors).toEqual([]);
});

test("naming: a new board and a new page are named in place, and F2 renames a page in Pages", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await newSignedInPage(browser, "naming");
  await page.goto("/");
  await page.getByRole("button", { name: "New board" }).first().click();
  await page.waitForURL(/\/board\?id=/);
  // The name is selected: typing replaces it, Enter keeps it.
  const name = page.getByRole("textbox", { name: "Board name" });
  await expect(name).toBeFocused();
  await page.keyboard.type("Roadmap");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Board name: Roadmap. Rename" })).toBeVisible();
  const boardId = new URL(page.url()).searchParams.get("id")!;
  await expect.poll(async () => (await admin().from("scenes").select("name").eq("id", boardId).single()).data?.name).toBe("Roadmap");

  // A new page: named first, typed name kept.
  await openNavigator(page);
  await navigator(page).getByRole("button", { name: "New canvas" }).click();
  await expect(navigator(page).getByLabel("Page name")).toBeFocused();
  await page.keyboard.type("Q1");
  await page.keyboard.press("Enter");
  await page.waitForURL(/&page=/);
  await expect(page.getByRole("button", { name: "Page: Q1. Show all pages" })).toBeVisible();

  // F2 in Pages renames the page under the pointer.
  await openNavigator(page);
  await navigator(page).getByRole("link", { name: "Q1" }).hover();
  await page.keyboard.press("F2");
  await expect(navigator(page).getByLabel("Page name")).toBeFocused();
  await page.keyboard.type("Q1 plan");
  await page.keyboard.press("Enter");
  await expect(navigator(page).getByRole("link", { name: "Q1 plan" })).toBeVisible();
});
