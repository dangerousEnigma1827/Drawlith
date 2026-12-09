import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, newSignedInPage } from "./helpers";

// The canvas itself is Excalidraw's; we check our own chrome around it.
const audit = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).exclude(".excalidraw canvas").analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
};

test("landing, login, dashboard and board pass axe", async ({ browser }) => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/");
  await expect(anon.getByRole("heading", { name: "Draw it out, together." })).toBeVisible();
  const landing = await audit(anon);
  await anon.goto("/login");
  const found = { landing, login: await audit(anon), dashboard: [] as string[], board: [] as string[] };

  const { page } = await newSignedInPage(browser, "a11y");
  found.dashboard = await audit(page);
  await createBoard(page);
  found.board = await audit(page);
  // With the properties panel and the outline open, then the shortcuts dialog.
  await drawRectangle(page, 500, 300);
  await page.getByRole("button", { name: "Outline", exact: true }).click();
  const panels = await audit(page);
  await page.keyboard.press("Escape");
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect({ ...found, panels, dialog: await audit(page) }).toEqual({ landing: [], login: [], dashboard: [], board: [], panels: [], dialog: [] });
});

test("the page navigator and a document pass axe", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "a11ydoc");
  // The word count once read a torn-down editor and took the whole page down.
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await createBoard(page);
  await page.getByRole("button", { name: /^Page: / }).click();
  const navigator = await audit(page);
  await page.getByRole("button", { name: "New document" }).click();
  await page.waitForURL(/&page=/);
  await page.getByLabel("Page title").fill("Notes");
  await page.keyboard.press("Enter");
  await page.keyboard.type("# Heading");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Some words to select");
  await page.keyboard.press("Shift+Home");
  await expect(page.getByRole("toolbar", { name: "Format text" })).toBeVisible();
  const doc = await audit(page);
  await page.keyboard.press("End");
  await page.keyboard.press("Control+f");
  const find = await audit(page);
  expect({ navigator, doc, find, errors }).toEqual({ navigator: [], doc: [], find: [], errors: [] });
});
