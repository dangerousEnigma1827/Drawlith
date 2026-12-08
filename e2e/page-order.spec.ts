import { expect, test, type Page } from "@playwright/test";
import { admin, createBoard, newSignedInPage } from "./helpers";

const nav = (page: Page) => page.getByRole("dialog", { name: "Pages" });
async function open(page: Page) {
  if (await nav(page).isVisible()) return;
  await page.getByRole("button", { name: /^Page: .*Show all pages$/ }).click();
  await expect(nav(page)).toBeVisible();
}
/** The outline as shown: titles in reading order, nested ones indented by "  ". */
async function outline(page: Page) {
  await open(page);
  return nav(page)
    .getByRole("listitem")
    .evaluateAll((lis) => lis.map((li) => `${" ".repeat((parseInt((li as HTMLElement).style.paddingLeft) - 16) / 8)}${li.querySelector("a")?.textContent ?? ""}`));
}
async function menu(page: Page, title: string, item: "Move up" | "Move down") {
  await open(page);
  await nav(page).getByRole("button", { name: `${title} actions` }).click();
  return page.getByRole("menuitem", { name: new RegExp(`^${item}`) });
}
async function move(page: Page, title: string, item: "Move up" | "Move down") {
  await (await menu(page, title, item)).click();
}

test("pages move up and down by menu and by dragging, across levels, and stay in order", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await newSignedInPage(browser, "order");
  const boardId = await createBoard(page);
  const { data: board } = await admin().from("scenes").select("owner_id").eq("id", boardId).single();
  const add = async (title: string, position: number, parent: string | null = null) => {
    const id = crypto.randomUUID();
    const { error } = await admin()
      .from("scenes")
      .insert({ id, owner_id: board!.owner_id, board_id: boardId, kind: "canvas", title, name: title, position, parent_page_id: parent });
    if (error) throw error;
    return id;
  };
  const a = await add("Alpha", 1);
  await add("Beta", 2);
  await add("Gamma", 3);
  await add("A one", 1, a);
  await add("A two", 2, a);
  await page.reload();
  expect(await outline(page)).toEqual(["Canvas", "Alpha", "  A one", "  A two", "Beta", "Gamma"]);

  // At the very ends the moves are unavailable, and say why.
  const up = await menu(page, "Alpha", "Move up");
  await expect(up).toBeDisabled();
  await expect(up).toContainText("Canvas always stays on top");
  await page.keyboard.press("Escape");
  await expect(await menu(page, "Gamma", "Move down")).toBeDisabled();
  await page.keyboard.press("Escape");

  // Siblings swap.
  await move(page, "Beta", "Move up");
  await expect.poll(() => outline(page)).toEqual(["Canvas", "Beta", "Alpha", "  A one", "  A two", "Gamma"]);
  await move(page, "Beta", "Move down");
  await expect.poll(() => outline(page)).toEqual(["Canvas", "Alpha", "  A one", "  A two", "Beta", "Gamma"]);

  // Nested: within the parent, then out past either end of it.
  await move(page, "A two", "Move up");
  await expect.poll(() => outline(page)).toEqual(["Canvas", "Alpha", "  A two", "  A one", "Beta", "Gamma"]);
  await move(page, "A two", "Move up");
  await expect.poll(() => outline(page)).toEqual(["Canvas", "A two", "Alpha", "  A one", "Beta", "Gamma"]);
  await move(page, "A one", "Move down");
  await expect.poll(() => outline(page)).toEqual(["Canvas", "A two", "Alpha", "A one", "Beta", "Gamma"]);

  // Dragging, both ways: Gamma up above Alpha, then A two down below Beta.
  const row = (t: string) => nav(page).getByRole("listitem").filter({ has: page.getByRole("link", { name: t, exact: true }) });
  await row("Gamma").dragTo(row("Alpha"), { targetPosition: { x: 60, y: 3 } });
  await expect.poll(() => outline(page)).toEqual(["Canvas", "A two", "Gamma", "Alpha", "A one", "Beta"]);
  await row("A two").dragTo(row("Beta"), { targetPosition: { x: 60, y: 33 } });
  await expect.poll(() => outline(page)).toEqual(["Canvas", "Gamma", "Alpha", "A one", "Beta", "A two"]);

  // The order is the server's, so it survives a reload.
  await page.reload();
  expect(await outline(page)).toEqual(["Canvas", "Gamma", "Alpha", "A one", "Beta", "A two"]);
});
