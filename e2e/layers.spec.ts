import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, pasteElements, sceneIdFrom } from "./helpers";

test.use({ viewport: { width: 1360, height: 800 } });

const all = async (page: Page) => {
  await page.waitForTimeout(500);
  return localElements(page, sceneIdFrom(page));
};
const shape = (id: string, x: number, name: string) => ({
  id, type: "rectangle", x, y: 0, width: 120, height: 90, angle: 0, version: 1, strokeWidth: 2, roughness: 0, fillStyle: "solid", strokeStyle: "solid",
  strokeColor: "#1b1d23", backgroundColor: "#e5dbff", roundness: null, opacity: 100, customData: { drawlithName: name },
});
const names = (page: Page) => page.getByRole("treeitem").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

test("layers: named, reordered, hidden and locked, with undo and reload", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "layers");
  await createBoard(page);
  await pasteElements(page, [shape("a", 0, "Alpha"), shape("b", 180, "Beta"), shape("c", 360, "Gamma")]);
  await page.mouse.click(200, 650);
  await page.getByRole("button", { name: "Outline" }).click();
  await page.getByRole("tab", { name: "Layers" }).click();
  await expect.poll(() => names(page)).toEqual(["Gamma", "Beta", "Alpha"]);

  // Reorder by keys, then undo it.
  await page.getByRole("treeitem", { name: "Alpha" }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => names(page)).toEqual(["Gamma", "Alpha", "Beta"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => names(page)).toEqual(["Gamma", "Beta", "Alpha"]);

  // Drag Alpha to the top.
  const from = (await page.getByRole("treeitem", { name: "Alpha" }).boundingBox())!;
  const to = (await page.getByRole("treeitem", { name: "Gamma" }).boundingBox())!;
  await page.mouse.move(from.x + 90, from.y + 18);
  await page.mouse.down();
  await page.mouse.move(to.x + 90, to.y + 30, { steps: 4 });
  await page.mouse.move(to.x + 90, to.y + 4, { steps: 2 });
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(["Alpha", "Gamma", "Beta"]);

  await page.getByRole("treeitem", { name: "Beta" }).click();
  await page.keyboard.press("F2");
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Base");
  await page.keyboard.press("Enter");
  await expect.poll(() => names(page)).toEqual(["Alpha", "Gamma", "Base"]);

  // Hidden: kept in the data, but nothing to click on the board; locked: marked so.
  await page.getByRole("treeitem", { name: "Gamma" }).hover();
  await page.getByRole("button", { name: "Hide Gamma" }).click();
  await page.getByRole("treeitem", { name: "Base" }).hover();
  await page.getByRole("button", { name: "Lock Base" }).click();
  await expect.poll(() => names(page)).toEqual(["Alpha", "Gamma, hidden", "Base, locked"]);
  let els = await all(page);
  expect(els.filter((e) => !e.isDeleted)).toHaveLength(3);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect.poll(() => names(page), { timeout: 15_000 }).toEqual(["Alpha", "Gamma, hidden", "Base, locked"]);
  // Drawing something else must not lose what is hidden.
  await page.mouse.click(700, 650);
  await page.keyboard.press("r");
  await page.mouse.move(600, 560);
  await page.mouse.down();
  await page.mouse.move(700, 620, { steps: 3 });
  await page.mouse.up();
  els = await all(page);
  expect(els.filter((e) => !e.isDeleted)).toHaveLength(4);
  await page.getByRole("treeitem", { name: "Gamma" }).hover();
  await page.getByRole("button", { name: "Show Gamma" }).click();
  await expect.poll(async () => (await names(page)).slice(1)).toEqual(["Alpha", "Gamma", "Base, locked"]);
});

test("find and replace, frame sizes and presenting order", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "replace");
  page.setDefaultTimeout(10_000);
  await createBoard(page);
  const text = (id: string, y: number, t: string, locked = false) => ({
    id, type: "text", x: 0, y, width: 200, height: 25, angle: 0, version: 1, text: t, originalText: t, fontSize: 20, fontFamily: 6, lineHeight: 1.25,
    textAlign: "left", verticalAlign: "top", autoResize: true, containerId: null, strokeColor: "#1b1d23", backgroundColor: "transparent", locked,
  });
  await pasteElements(page, [text("t1", 0, "Cat and cat"), text("t2", 60, "One cat"), text("t3", 120, "Locked cat", true)]);
  await page.mouse.click(200, 650);
  await page.keyboard.press("Control+h");
  await page.getByRole("searchbox", { name: "Find words on this board" }).fill("cat");
  await page.getByRole("textbox", { name: "Replace with" }).fill("dog");
  await page.getByRole("button", { name: "Replace all" }).click();
  const words = async () => (await all(page)).filter((e) => e.type === "text").map((e) => e.originalText).sort();
  expect(await words()).toEqual(["Locked cat", "One dog", "dog and dog"].sort());
  await page.keyboard.press("Escape");
  await expect(page.getByRole("search")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await words()).toEqual(["Locked cat", "One cat", "Cat and cat"].sort());

  // Two slides side by side, then the second one first.
  const frames = async () => (await all(page)).filter((e) => e.type === "frame").sort((a, b) => a.x - b.x);
  await page.mouse.click(200, 650);
  await page.keyboard.press("f");
  const panel = page.getByRole("complementary", { name: "Properties" });
  await panel.getByRole("button", { name: /^Slide / }).click();
  await panel.getByRole("button", { name: "Add a frame after this" }).click();
  let [one, two] = await frames();
  expect([one.width, one.height, two.width, two.height]).toEqual([1920, 1080, 1920, 1080]);
  expect(two.x).toBeGreaterThanOrEqual(one.x + 1920);
  await panel.getByRole("button", { name: "Earlier" }).click();
  [one, two] = await frames();
  expect([one, two].map((f) => (f.customData as { drawlithSlide: number }).drawlithSlide)).toEqual([2, 1]);
});
