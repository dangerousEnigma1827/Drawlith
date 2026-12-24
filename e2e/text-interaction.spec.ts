import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, localElements, newSignedInPage, sceneIdFrom, waitForSaved, type LocalElement } from "./helpers";

type Text = LocalElement & { text: string; originalText: string; fontSize: number; fontFamily: number; lineHeight: number; textAlign: string; angle: number };
const editor = (page: Page) => page.locator("textarea.excalidraw-wysiwyg");
const panel = (page: Page) => page.getByRole("complementary", { name: "Properties" });
const EMPTY = [1000, 700] as const;

async function scene(page: Page) {
  await page.waitForTimeout(450);
  return localElements(page, sceneIdFrom(page));
}
async function textEl(page: Page, includes = "bravo") {
  const t = (await scene(page)).find((e) => e.type === "text" && String(e.originalText).includes(includes));
  if (!t) throw new Error(`no text with "${includes}"`);
  return t as Text;
}
const caret = (page: Page) => editor(page).evaluate((t: HTMLTextAreaElement) => ({ start: t.selectionStart, end: t.selectionEnd, value: t.value, focused: document.activeElement === t }));

/** Where a character of a (wrapped) line is on the board, measured with the font it is drawn in. */
async function pointAt(page: Page, t: Text, line: number, col: number) {
  const { before, width } = await page.evaluate(
    ([text, size, i, n]) => {
      const c = document.createElement("canvas").getContext("2d")!;
      c.font = `${size}px Excalifont, Xiaolai, "Segoe UI Emoji"`;
      const l = (text as string).split("\n")[i as number];
      return { before: c.measureText(l.slice(0, n as number)).width, width: c.measureText(l).width };
    },
    [t.text, t.fontSize, line, col] as const,
  );
  const left = t.textAlign === "center" ? (t.width - width) / 2 : t.textAlign === "right" ? t.width - width : 0;
  return [t.x + left + before, t.y + (line + 0.5) * t.fontSize * t.lineHeight] as const;
}

/** Every kind of text on the board, holding the same words. */
const KINDS: { name: string; heading: string; make(page: Page): Promise<void> }[] = [
  {
    name: "plain text",
    heading: "Text",
    make: async (page) => {
      await page.keyboard.press("t");
      await page.mouse.click(420, 320);
      await editor(page).waitFor();
      await page.keyboard.type("alpha bravo charlie");
    },
  },
  {
    name: "sticky note",
    heading: "Sticky note",
    make: async (page) => {
      await page.keyboard.press("n");
      await expect(editor(page)).toBeFocused();
      await page.keyboard.type("alpha bravo charlie");
    },
  },
  {
    name: "text box",
    heading: "Text box",
    make: async (page) => {
      await page.keyboard.press("b");
      await expect(editor(page)).toBeFocused();
      await page.keyboard.type("alpha bravo charlie");
    },
  },
  {
    name: "rectangle label",
    heading: "Rectangle",
    make: async (page) => {
      await drawRectangle(page, 400, 260, 260, 140);
      await page.keyboard.press("Enter");
      await editor(page).waitFor();
      await page.keyboard.type("alpha bravo charlie");
    },
  },
  {
    name: "arrow label",
    heading: "Arrow",
    make: async (page) => {
      await page.keyboard.press("a");
      await page.mouse.move(350, 330);
      await page.mouse.down();
      await page.mouse.move(850, 330, { steps: 8 });
      await page.mouse.up();
      await page.keyboard.press("Enter");
      await editor(page).waitFor();
      await page.keyboard.type("alpha bravo charlie");
    },
  },
];

test.describe.configure({ timeout: 120_000 });

for (const kind of KINDS)
  test(`${kind.name}: click selects, double-click places the caret, Ctrl+A, Escape, click outside`, async ({ browser }) => {
    const { page } = await newSignedInPage(browser, "textint");
    await page.setViewportSize({ width: 1320, height: 860 });
    await createBoard(page);
    await kind.make(page);
    const heading = panel(page).getByRole("heading", { name: kind.heading, exact: true });

    // Escape keeps the words and leaves the element selected.
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
    await expect.soft(heading, "Escape keeps it selected").toBeVisible({ timeout: 3000 });
    await page.mouse.click(...EMPTY);
    await expect.soft(panel(page), "click on the empty board deselects").toHaveCount(0, { timeout: 3000 });

    // One click selects. Another, however much later, starts writing in a text, note or text box; the
    // label of a shape or arrow still takes a double-click.
    const t = await textEl(page);
    const line = t.text.split("\n").findIndex((l) => l.includes("bravo"));
    const col = t.text.split("\n")[line].indexOf("bravo") + 3;
    const at = await pointAt(page, t, line, col);
    await page.mouse.click(...at);
    await expect.soft(heading, "one click selects").toBeVisible({ timeout: 3000 });
    await expect.soft(editor(page)).toHaveCount(0);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/selected-${kind.name.replace(" ", "-")}.png` });
    await page.mouse.click(...at);
    await page.waitForTimeout(400);
    const label = kind.name.endsWith("label");
    await expect.soft(editor(page), "a second, slow click").toHaveCount(label ? 0 : 1);
    if (!label) {
      const c = await caret(page);
      expect.soft([c.focused, c.end - c.start], "with a caret, nothing selected").toEqual([true, 0]);
    }
    await page.mouse.click(...EMPTY);
    await page.waitForTimeout(500);

    // A double-click puts the caret where you clicked and selects nothing.
    await page.mouse.dblclick(...at);
    await expect(editor(page)).toBeFocused();
    const index = t.originalText.indexOf("bravo") + 3;
    let c = await caret(page);
    expect.soft([c.start, c.end], "caret at the click").toEqual([index, index]);

    // The caret stays there as the editor settles; a word can then be selected with a double-click.
    await page.waitForTimeout(300);
    c = await caret(page);
    expect.soft([c.start, c.end], "caret stays").toEqual([index, index]);
    await page.mouse.dblclick(...at);
    c = await caret(page);
    expect.soft(c.value.slice(c.start, c.end).trim(), "double-click while editing selects a word").toBe("bravo");

    // Ctrl+A is the words being written, nothing else on the board.
    await page.keyboard.press("Control+a");
    c = await caret(page);
    expect.soft([c.start, c.end, c.focused], "Ctrl+A selects the text").toEqual([0, c.value.length, true]);
    await page.keyboard.type("delta echo");

    // A click outside saves and deselects.
    await page.mouse.click(...EMPTY);
    await expect.soft(editor(page)).toHaveCount(0);
    await page.waitForTimeout(600);
    await expect.soft(panel(page), "click outside deselects").toHaveCount(0);
    expect.soft((await textEl(page, "delta")).originalText).toBe("delta echo");

    // Undo takes the edit back, redo returns it.
    await page.keyboard.press("Control+z");
    expect.soft((await textEl(page, "a")).originalText).toBe("alpha bravo charlie");
    await page.keyboard.press("Control+Shift+z");
    expect.soft((await textEl(page, "a")).originalText).toBe("delta echo");
  });

/**
 * Opens an element's text with Enter and says where one of its characters is on screen, from the
 * editor's own box and transform (so zoom, scroll and rotation are included).
 */
async function spotInEditor(page: Page, line: number, col: number) {
  return editor(page).evaluate(
    (t: HTMLTextAreaElement, [line, col]) => {
      const s = getComputedStyle(t);
      const c = document.createElement("canvas").getContext("2d")!;
      c.font = s.font;
      const l = t.value.split("\n")[line];
      const width = c.measureText(l).width;
      const left = s.textAlign === "center" ? (t.offsetWidth - width) / 2 : s.textAlign === "right" ? t.offsetWidth - width : 0;
      const dx = left + c.measureText(l.slice(0, col)).width - t.offsetWidth / 2;
      const dy = (line + 0.5) * parseFloat(s.lineHeight) - t.offsetHeight / 2;
      const m = new DOMMatrix(s.transform);
      const r = t.getBoundingClientRect();
      return { x: (r.left + r.right) / 2 + m.a * dx + m.c * dy, y: (r.top + r.bottom) / 2 + m.b * dx + m.d * dy };
    },
    [line, col] as const,
  );
}

for (const [name, angle, textAlign] of [
  ["left-aligned lines", 0, "left"],
  ["right-aligned lines", 0, "right"],
  ["rotated, centred lines", 0.6, "center"],
] as const)
  test(`the caret lands where you double-click: ${name}, zoomed`, async ({ browser }) => {
    const { page } = await newSignedInPage(browser, "textcaret");
    await page.setViewportSize({ width: 1320, height: 860 });
    await createBoard(page);
    const text = "first line here\nthe second one is longer\nthird";
    const el = { id: "t1", type: "text", x: 300, y: 300, width: 230, height: 75, angle, text, originalText: text, fontSize: 20, fontFamily: 5, textAlign, verticalAlign: "top", lineHeight: 1.25, autoResize: true, strokeColor: "#1b1d23", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, containerId: null };
    await page.locator("input[type=file][accept*=excalidraw]").setInputFiles({ name: "t.excalidraw", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ type: "excalidraw", version: 2, source: "e2e", elements: [el], appState: {}, files: {} })) });
    await expect.poll(async () => (await scene(page)).length).toBe(1);
    await page.waitForTimeout(500);
    for (let i = 0; i < 4; i++) await page.keyboard.press("Control+=");
    await page.keyboard.press("Control+a");
    await expect(panel(page)).toBeVisible(); // Enter acts on the selection once it has rendered
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeFocused();
    // Opened from the keyboard, the caret is at the end and nothing is selected.
    expect(await caret(page)).toMatchObject({ start: text.length, end: text.length });
    const scale = await editor(page).evaluate((t) => { const m = new DOMMatrix(getComputedStyle(t).transform); return Math.hypot(m.a, m.b); });
    expect(scale).toBeGreaterThan(1.2);
    const spot = await spotInEditor(page, 1, 10);
    await page.keyboard.press("Escape");
    await page.mouse.dblclick(spot.x, spot.y);
    await expect(editor(page)).toBeFocused();
    const want = text.indexOf("\n") + 1 + 10;
    expect(await caret(page)).toMatchObject({ start: want, end: want });
    await page.screenshot({ path: `test-results/caret-${textAlign}.png` });
  });

test("a wrapped note, its blank paper, a second text in a box, a library shape", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "textmore");
  await page.setViewportSize({ width: 1320, height: 860 });
  await createBoard(page);

  // The first key replaces a new note's placeholder; its text has no stray space.
  await page.keyboard.press("n");
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("alpha bravo charlie delta echo foxtrot golf hotel india juliet");
  await page.keyboard.press("Escape");
  const t = await textEl(page);
  expect(t.originalText.startsWith("alpha")).toBe(true);
  const lines = t.text.split("\n");
  expect(lines.length).toBeGreaterThan(1);

  // The note is selected already: a double-click on its second line still lands there.
  const at = await pointAt(page, t, 1, 4);
  await page.mouse.dblclick(...at);
  await expect(editor(page)).toBeFocused();
  const want = t.originalText.indexOf(lines[1].trim()) + 4;
  expect(await caret(page)).toMatchObject({ start: want, end: want });
  // On the blank paper under the words, the caret goes to the last line.
  await page.keyboard.press("Escape");
  await page.mouse.dblclick(t.x + 180, t.y + t.height + 30);
  await expect(editor(page)).toBeFocused();
  const c = await caret(page);
  expect(c.start).toBe(c.end);
  expect(c.start).toBeGreaterThanOrEqual(t.originalText.indexOf(lines.at(-1)!.trim()));

  // Straight from writing to another object: the words are kept and that object is selected.
  await page.keyboard.press("Escape");
  await page.mouse.click(...EMPTY);
  await drawRectangle(page, 160, 160, 160, 100);
  await page.mouse.click(...EMPTY);
  await page.mouse.dblclick(...at);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("kept");
  await page.mouse.click(161, 210);
  await expect(editor(page)).toHaveCount(0);
  await expect(panel(page).getByRole("heading", { name: "Rectangle", exact: true })).toBeVisible();
  expect((await textEl(page, "kept")).originalText).toBe("kept");

  // Ctrl+A then Delete while writing empties the words only: the other objects stay.
  const before = (await scene(page)).filter((e) => e.type === "rectangle").length;
  const kept = await textEl(page, "kept");
  await page.mouse.dblclick(kept.x + 10, kept.y + 10);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await expect(editor(page)).toHaveValue("");
  await page.keyboard.type("again");
  await page.keyboard.press("Escape");
  expect((await scene(page)).filter((e) => e.type === "rectangle")).toHaveLength(before);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");

  // A text box's second text.
  await page.keyboard.press("b");
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("title");
  await page.keyboard.press("Escape");
  await panel(page).getByRole("button", { name: "Add text" }).click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("alpha bravo charlie");
  await page.keyboard.press("Escape");
  const second = await textEl(page);
  await page.mouse.dblclick(...(await pointAt(page, second, 0, 9)));
  await expect(editor(page)).toHaveValue("alpha bravo charlie");
  expect(await caret(page)).toMatchObject({ start: 9, end: 9 });
  await page.keyboard.press("Escape");
  await expect(panel(page).getByRole("heading", { name: "Text box" })).toBeVisible();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");

  // A library shape's label, in its hidden box.
  await page.getByRole("button", { name: "More shapes" }).click();
  await page.getByRole("dialog", { name: "Shapes" }).getByRole("button", { name: "Hexagon", exact: true }).click();
  await page.mouse.move(400, 260);
  await page.mouse.down();
  await page.mouse.move(720, 500, { steps: 8 });
  await page.mouse.up();
  await page.mouse.dblclick(560, 380);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("alpha bravo");
  await page.keyboard.press("Escape");
  await page.mouse.click(...EMPTY);
  const label = await textEl(page);
  await page.mouse.dblclick(...(await pointAt(page, label, 0, 8)));
  await expect(editor(page)).toBeFocused();
  await expect.poll(() => caret(page)).toMatchObject({ start: 8, end: 8 });
});

test("the style bar appears beside the text, never sliding over it under a double-click", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "textbar");
  await page.setViewportSize({ width: 1320, height: 860 });
  await createBoard(page);
  await KINDS[0].make(page);
  await page.keyboard.press("Escape");
  const t = await textEl(page);
  await page.mouse.click(...EMPTY);

  // Follow the bar's real box through its entrance.
  await page.evaluate(() => {
    const tops: number[] = [];
    (window as unknown as { tops: number[] }).tops = tops;
    const look = () => {
      const bar = document.querySelector('[role=toolbar][aria-label="Style of the selection"]');
      if (bar) tops.push(bar.getBoundingClientRect().top);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.mouse.click(t.x + 50, t.y + 12);
  await page.waitForTimeout(500);
  const tops = await page.evaluate(() => (window as unknown as { tops: number[] }).tops);
  expect(tops.length).toBeGreaterThan(3);
  expect.soft(Math.min(...tops), "the bar's highest point stays below the text").toBeGreaterThan(t.y + t.height);

  // Double-clicks at the pace of a hand, each on an unselected text, only ever open it.
  for (const gap of [60, 90, 120, 60, 90, 120]) {
    await page.mouse.click(...EMPTY);
    await page.waitForTimeout(600);
    await page.mouse.move(t.x + 50, t.y + 12);
    await page.mouse.down({ clickCount: 1 });
    await page.mouse.up({ clickCount: 1 });
    await page.waitForTimeout(gap);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await expect.soft(editor(page), `opens with ${gap} ms between clicks`).toHaveValue("alpha bravo charlie", { timeout: 1500 });
    await page.keyboard.press("Escape");
  }
  expect((await scene(page)).map((e) => e.originalText)).toEqual(["alpha bravo charlie"]);
});

test("a text drags as before, and a live edit elsewhere leaves your caret alone", async ({ browser }) => {
  const { page, context } = await newSignedInPage(browser, "textlive");
  await page.setViewportSize({ width: 1320, height: 860 });
  const id = await createBoard(page);
  await KINDS[0].make(page);
  await page.keyboard.press("Escape");
  await page.mouse.click(...EMPTY);
  const t0 = await textEl(page);
  await page.mouse.move(t0.x + 60, t0.y + 12);
  await page.mouse.down();
  await page.mouse.move(t0.x + 160, t0.y + 92, { steps: 8 });
  await page.mouse.up();
  await expect(editor(page)).toHaveCount(0);
  const t = await textEl(page);
  expect(Math.round(t.x - t0.x)).toBe(100);
  expect(Math.round(t.y - t0.y)).toBe(80);
  await waitForSaved(page);

  // The same account in another browser, on the same board.
  const other = await (await browser.newContext({ storageState: await context.storageState() })).newPage();
  await other.setViewportSize({ width: 1320, height: 860 });
  await other.goto(`/board?id=${id}`);
  await expect.poll(async () => (await localElements(other, id)).length).toBe(1);
  await page.mouse.click(...EMPTY);
  await page.mouse.dblclick(...(await pointAt(page, t, 0, 9)));
  await expect(editor(page)).toBeFocused();
  await drawRectangle(other, 150, 150, 100, 80);
  await expect.poll(async () => (await localElements(page, id)).length, { timeout: 20_000 }).toBe(2);
  expect(await caret(page)).toMatchObject({ start: 9, end: 9, focused: true });
  await page.keyboard.type("XX");
  await page.mouse.click(...EMPTY);
  await expect.poll(async () => (await localElements(other, id)).find((e) => e.type === "text")?.originalText, { timeout: 20_000 }).toBe("alpha braXXvo charlie");
});
