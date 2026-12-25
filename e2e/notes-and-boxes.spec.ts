import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, sceneIdFrom, type LocalElement } from "./helpers";

type El = LocalElement & { text?: string; strokeColor: string; fontSize?: number; groupIds: string[]; customData?: Record<string, unknown> };
const scene = async (page: Page) => {
  await page.waitForTimeout(450);
  return (await localElements(page, sceneIdFrom(page))).filter((e) => !e.isDeleted) as El[];
};
const editor = (page: Page) => page.locator("textarea.excalidraw-wysiwyg");
const note = (els: El[]) => els.find((e) => e.customData?.drawlithNote === "note")!;
const textIn = (els: El[], s: string) => els.find((e) => e.type === "text" && e.text?.replace(/\n/g, " ").includes(s))!;

test("a note: written straight away, edited with Enter, F2 or a double-click, resized freely, readable", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "note");
  await page.setViewportSize({ width: 1280, height: 860 });
  await createBoard(page);
  const panel = page.getByRole("complementary", { name: "Properties" });

  // N: a note, already being written.
  await page.keyboard.press("n");
  await expect(editor(page)).toBeVisible();
  await page.keyboard.type("Buy milk");
  // Escape keeps the words and leaves the note selected.
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "Sticky note" })).toBeVisible();
  let els = await scene(page);
  expect(textIn(els, "Buy milk")).toBeTruthy();

  // Enter edits the selected note; Delete inside the editor deletes text, not the note.
  await page.keyboard.press("Enter");
  await expect(editor(page)).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("k and eggs");
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("heading", { name: "Sticky note" })).toBeVisible();
  // F2 too, and the panel's Edit text.
  await page.keyboard.press("F2");
  await expect(editor(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Edit text" }).click();
  await expect(editor(page)).toBeVisible();
  await page.keyboard.press("Escape");
  els = await scene(page);
  expect(textIn(els, "Buy milk and eggs")).toBeTruthy();
  expect(els.filter((e) => e.type === "rectangle")).toHaveLength(2); // sheet and shadow, nothing deleted

  // Text colour applies to the words, not the paper or its edge.
  await panel.getByRole("group", { name: "Text colour", exact: true }).getByRole("button", { name: "Red", exact: true }).click();
  els = await scene(page);
  expect(textIn(els, "Buy milk").strokeColor).toBe("#e03131");
  expect(note(els).strokeColor).toBe("transparent");

  // Resizing the note resizes the paper: free in both directions, the text keeps its size and rewraps.
  const n0 = note(els);
  await page.mouse.click(n0.x + 40, n0.y + 150);
  await expect(editor(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  const right = n0.x + n0.width;
  const bottom = n0.y + n0.height + 3;
  await page.mouse.move(right + 5, bottom + 5);
  await page.mouse.down();
  await page.mouse.move(right + 120, bottom - 60, { steps: 10 });
  await page.mouse.move(right + 200, bottom - 100, { steps: 6 });
  await page.mouse.up();
  els = await scene(page);
  const n1 = note(els);
  expect(n1.width).toBeGreaterThan(n0.width + 150);
  expect(n1.height).toBeLessThan(n0.height - 60);
  expect(textIn(els, "Buy milk").fontSize).toBe(20);
  const shadow = els.find((e) => e.customData?.drawlithNote === "shadow")!;
  expect(shadow.width).toBeCloseTo(n1.width, 0);
  await expect(panel.getByRole("heading", { name: "Sticky note" })).toBeVisible();
  await page.screenshot({ path: "test-results/note-resized.png" });

  // Dark board: text written into the note is dark on its yellow paper.
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.getByRole("button", { name: "Menu" }).click().catch(() => {});
  await page.keyboard.press("Escape");
  await page.mouse.dblclick(n1.x + n1.width - 40, n1.y + n1.height - 20);
  await page.keyboard.press("Escape");
  await page.keyboard.press("t");
  await page.mouse.click(n1.x + 30, n1.y + n1.height - 40);
  await page.keyboard.type("Second thought");
  await page.keyboard.press("Escape");
  els = await scene(page);
  const second = textIn(els, "Second thought");
  expect(second.groupIds[0]).toBe(note(els).groupIds[0]);
  expect(second.strokeColor).toBe("#1e1e1e");
});

test("a text box: see-through, several texts that each edit on their own, moving and duplicating together", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "tbox");
  await page.setViewportSize({ width: 1280, height: 860 });
  await createBoard(page);
  const panel = page.getByRole("complementary", { name: "Properties" });

  await page.keyboard.press("b");
  await expect(editor(page)).toBeVisible();
  await page.keyboard.type("Binary search");
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("heading", { name: "Text box" })).toBeVisible();
  let els = await scene(page);
  const box0 = els.find((e) => e.customData?.drawlithTextBox)!;
  expect(box0.backgroundColor).toBe("transparent");

  // Add text: a second text, under the first, in the same box.
  await panel.getByRole("button", { name: "Add text" }).click();
  await expect(editor(page)).toBeVisible();
  await page.keyboard.type("Time: O(log n)");
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("heading", { name: "Text box" })).toBeVisible();
  await panel.getByRole("button", { name: "Add text" }).click();
  await page.keyboard.type("Space: O(1)");
  await page.keyboard.press("Escape");
  els = await scene(page);
  let box = els.find((e) => e.customData?.drawlithTextBox)!;
  const time = textIn(els, "Time: O(log n)");
  const space = textIn(els, "Space: O(1)");
  expect(time.groupIds[0]).toBe(box.groupIds[0]);
  expect(space.groupIds[0]).toBe(box.groupIds[0]);
  expect(time.y).toBeGreaterThan(textIn(els, "Binary search").y + 10);
  expect(space.y).toBeGreaterThan(time.y + 10);
  // The box takes in every text, with room around it.
  expect(box.y + box.height).toBeGreaterThanOrEqual(space.y + space.height + 8);

  // Each text has its own style: the heading large, the rest as they were.
  await page.mouse.dblclick(textIn(els, "Binary search").x + 20, textIn(els, "Binary search").y + 10);
  await expect(editor(page)).toHaveValue(/Binary search/);
  await page.keyboard.press("Escape");
  await page.mouse.dblclick(time.x + 20, time.y + 10);
  await expect(editor(page)).toHaveValue(/Time: O\(log n\)/);
  await page.keyboard.press("Escape");

  // Fill and border, as on any rectangle; the texts keep their colour.
  await panel.getByRole("group", { name: "Fill", exact: true }).getByRole("button", { name: "Semi" }).click();
  await panel.getByRole("group", { name: "Border", exact: true }).getByRole("button", { name: "Blue", exact: true }).click();
  els = await scene(page);
  box = els.find((e) => e.customData?.drawlithTextBox)!;
  expect(box.backgroundColor).toMatch(/^#[0-9a-f]{6}59$/);
  expect(textIn(els, "Binary search").strokeColor).not.toBe(box.strokeColor);

  // Moving the box brings its texts; duplicating copies them; undo takes the copy away.
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 102, box.y + box.height / 2 + 80, { steps: 10 });
  await page.mouse.up();
  els = await scene(page);
  expect(textIn(els, "Space: O(1)").x).toBeCloseTo(space.x + 100, 0);
  await page.keyboard.press("Control+d");
  els = await scene(page);
  expect(els.filter((e) => e.customData?.drawlithTextBox)).toHaveLength(2);
  expect(els.filter((e) => e.type === "text" && e.text?.includes("Space"))).toHaveLength(2);
  await page.keyboard.press("Control+z");
  els = await scene(page);
  expect(els.filter((e) => e.customData?.drawlithTextBox)).toHaveLength(1);

  // An unrelated text dropped on the box stays its own.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("t");
  await page.mouse.click(900, 650);
  await page.keyboard.type("Loose note");
  await page.keyboard.press("Escape");
  els = await scene(page);
  expect(textIn(els, "Loose note").groupIds).toEqual([]);

  // After a reload everything is where it was.
  await page.reload();
  await expect(page.locator("canvas.interactive")).toBeVisible();
  els = await scene(page);
  expect(textIn(els, "Space: O(1)").groupIds[0]).toBe(els.find((e) => e.customData?.drawlithTextBox)!.groupIds[0]);
  await page.screenshot({ path: "test-results/textbox.png" });
});

test("leaving a note and going straight on to a text box writes in the box", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "nextbox");
  await createBoard(page);
  await page.keyboard.press("n");
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("First");
  // Escape holds the note selected for a moment; a click and B right after must still win.
  await page.keyboard.press("Escape");
  await page.mouse.click(300, 250);
  await page.keyboard.press("b");
  await expect(editor(page)).toBeFocused({ timeout: 300 });
  await page.keyboard.type("Second");
  await page.keyboard.press("Escape");
  const els = await scene(page);
  const box = els.find((e) => e.customData?.drawlithTextBox)!;
  expect(els.find((e) => e.type === "text" && e.text === "Second")?.containerId).toBe(box.id);
  expect(els.filter((e) => e.type === "text" && !e.containerId)).toHaveLength(0);

  // Both export with their writing: the preview has it, and every format downloads.
  await page.mouse.click(200, 150);
  await page.keyboard.press("Control+Shift+e");
  const dialog = page.getByRole("dialog", { name: /Export/ });
  await expect(dialog.locator("svg text").filter({ hasText: "First" })).toHaveCount(1);
  await expect(dialog.locator("svg text").filter({ hasText: "Second" })).toHaveCount(1);
  for (const [format, name] of [["PNG", "Image (PNG)"], ["SVG", "Vector (SVG)"], ["PDF", "PDF"]]) {
    await dialog.getByText(name, { exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: `Download ${format}` }).click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`\.${format.toLowerCase()}$`));
    if (!(await dialog.isVisible())) await page.keyboard.press("Control+Shift+e");
  }
});
