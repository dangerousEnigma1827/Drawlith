import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, newSignedInPage } from "./helpers";

// The canvas itself is Excalidraw's; we check our own chrome around it.
const audit = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).exclude(".excalidraw canvas").analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
};

test("login, dashboard and board pass axe", async ({ browser }) => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/login");
  const found = { login: await audit(anon), dashboard: [] as string[], board: [] as string[] };

  const { page } = await newSignedInPage(browser, "a11y");
  found.dashboard = await audit(page);
  await createBoard(page);
  found.board = await audit(page);
  // With the properties panel and the outline open, then the templates dialog.
  await drawRectangle(page, 500, 300);
  await page.getByRole("button", { name: "Outline", exact: true }).click();
  const panels = await audit(page);
  await page.getByRole("button", { name: "Board menu" }).click();
  await page.getByRole("menuitem", { name: "Templates…" }).click();
  expect({ ...found, panels, templates: await audit(page) }).toEqual({ login: [], dashboard: [], board: [], panels: [], templates: [] });
});
