import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, shareToken, addPage } from "./helpers";

const doc = (page: Page) => page.getByRole("textbox", { name: "Document" });
const code = (page: Page, n = 0) => doc(page).locator(".code-block").nth(n);
const codeText = (page: Page, n = 0) => code(page, n).locator("pre code").evaluate((el) => el.textContent);

/** A paste as an editor like VS Code sends it: the text, plus its own data naming the language. */
const paste = (page: Page, text: string, vscodeMode?: string) =>
  doc(page).evaluate(
    (el, [t, mode]) => {
      const data = new DataTransfer();
      data.setData("text/plain", t!);
      if (mode) data.setData("vscode-editor-data", JSON.stringify({ mode }));
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    },
    [text, vscodeMode],
  );

test("code blocks in documents: indentation, languages, highlighting, paste, settings that persist", async ({ browser }) => {
  test.setTimeout(200_000);
  const { page, context } = await newSignedInPage(browser, "code");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await createBoard(page);
  await page.getByRole("button", { name: /^Page: / }).click();
  await addPage(page, "document");
  await page.getByLabel("Page title").fill("Notes");
  await page.keyboard.press("Enter");
  await expect(doc(page)).toBeFocused();

  // /code makes a block. Enter keeps indentation (deeper after "{"), Tab and Shift+Tab stay in the code.
  await page.keyboard.type("/code");
  await expect(page.getByRole("option", { name: /Code block/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(code(page)).toBeVisible();
  await page.keyboard.type("function total(xs) {");
  await page.keyboard.press("Enter");
  await page.keyboard.type("let sum = 0;");
  await page.keyboard.press("Enter");
  await page.keyboard.type("for (const x of xs) sum += x;");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("}");
  expect(await codeText(page)).toBe("function total(xs) {\n  let sum = 0;\n  for (const x of xs) sum += x;\n}");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Tab");
  expect(await codeText(page)).toBe("function total(xs) {\n    let sum = 0;\n    for (const x of xs) sum += x;\n}");
  await page.keyboard.press("Shift+Tab");
  expect(await codeText(page)).toBe("function total(xs) {\n  let sum = 0;\n  for (const x of xs) sum += x;\n}");
  await expect(doc(page)).toBeFocused();

  // Choosing a language highlights it.
  await code(page).getByRole("button", { name: /Language/ }).click();
  await page.getByRole("option", { name: "JavaScript" }).click();
  await expect(code(page).locator(".hljs-keyword").first()).toHaveText("function");

  // File name, line numbers, wrapping, copy.
  await code(page).getByLabel("File name").fill("total.js");
  await code(page).getByLabel("File name").press("Enter");
  await code(page).getByRole("button", { name: "Lines" }).click();
  await expect(code(page).locator(".code-gutter > div")).toHaveCount(4);
  await code(page).getByRole("button", { name: "Copy" }).click();
  await expect(code(page).getByRole("button", { name: "Copied" })).toBeVisible();
  // (The system clipboard on Windows hands lines back with CRLF.)
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.split(String.fromCharCode(13)).join("")).toBe(await codeText(page));
  await code(page).getByRole("button", { name: "Wrap" }).click();
  await expect(code(page)).toHaveAttribute("data-wrap", "");
  await expect(code(page).locator(".code-gutter")).toHaveCount(0);
  await code(page).getByRole("button", { name: "Wrap" }).click();

  // Leave the block (Enter on two blank lines at its end), then ``` starts another.
  await code(page).locator("pre code").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  expect(await codeText(page)).toBe("function total(xs) {\n  let sum = 0;\n  for (const x of xs) sum += x;\n}");
  await page.keyboard.type("```python ");
  await expect(code(page, 1)).toBeVisible();
  await expect(code(page, 1).getByRole("button", { name: /Language/ })).toHaveText("Python");
  await page.keyboard.type("def f(x):");
  await page.keyboard.press("Enter");
  await page.keyboard.type("return x");
  expect(await codeText(page, 1)).toBe("def f(x):\n    return x");

  // Pasting keeps indentation; a paste from VS Code becomes code in its language.
  await page.keyboard.press("Enter");
  await paste(page, "\nif x:\n    y = 1\n\tz = 2");
  expect(await codeText(page, 1)).toBe("def f(x):\n    return x\n    \nif x:\n    y = 1\n\tz = 2");
  await page.keyboard.press("Control+End");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  await paste(page, "SELECT id\n  FROM pages;", "sql");
  await expect(code(page, 2).getByRole("button", { name: /Language/ })).toHaveText("SQL");
  expect(await codeText(page, 2)).toBe("SELECT id\n  FROM pages;");

  // Undo takes typing back (a pause first: edits close together are one undo step).
  await page.waitForTimeout(800);
  await page.keyboard.type(" -- done");
  await page.keyboard.press("Control+z");
  expect(await codeText(page, 2)).toBe("SELECT id\n  FROM pages;");

  // Everything is in the document: it survives a reload.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(code(page)).toBeVisible();
  await expect(code(page).getByRole("button", { name: /Language/ })).toHaveText("JavaScript");
  await expect(code(page).getByLabel("File name")).toHaveValue("total.js");
  await expect(code(page).locator(".code-gutter > div")).toHaveCount(4);
  await expect(code(page).locator(".hljs-keyword").first()).toHaveText("function");
  expect(await codeText(page, 1)).toContain("def f(x):\n    return x");
  expect(errors).toEqual([]);
});

test("a code block on the canvas: from the text tools, indenting without leaving it", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "canvascode");
  const boardId = await createBoard(page);
  await page.getByRole("button", { name: "More text tools" }).click();
  await page.getByRole("menuitem", { name: "Code block" }).click();
  const block = page.locator(".rich-block .code-block");
  await expect(page.locator(".rich-block [contenteditable=true]")).toBeVisible();
  await page.keyboard.type("if (ok) {");
  await page.keyboard.press("Enter");
  await page.keyboard.type("go();");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("}");
  await page.keyboard.press("Tab");
  expect(await block.locator("pre code").evaluate((el) => el.textContent)).toBe("if (ok) {\n  go();\n}  ");
  await block.getByRole("button", { name: /Language/ }).click();
  await page.getByRole("option", { name: "C", exact: true }).click();
  await expect(block.locator(".hljs-keyword").first()).toHaveText("if");
  await page.keyboard.press("Escape");
  // Only the block: no tool shortcut turned a keystroke into a shape.
  await page.waitForTimeout(800);
  const els = await localElements(page, boardId);
  expect(els.map((e) => e.type)).toEqual(["embeddable"]);
  const rich = (els[0].customData as { drawlithRich: { doc: { content: { type: string; attrs: { language: string } }[] } } }).drawlithRich;
  expect(rich.doc.content[0]).toMatchObject({ type: "codeBlock", attrs: { language: "c" } });
});

test("a code block on the canvas: resized, duplicated, exported and edited by two people", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "codeshare");
  await page.setViewportSize({ width: 1280, height: 860 });
  const boardId = await createBoard(page);
  const blockCode = (p: Page) => p.locator(".rich-block pre code").allTextContents();
  const blocks = async () => (await localElements(page, boardId)).filter((e) => e.type === "embeddable");
  await page.getByRole("button", { name: "More text tools" }).click();
  await page.getByRole("menuitem", { name: "Code block" }).click();
  await expect(page.locator(".rich-block [contenteditable=true]")).toBeVisible();
  await page.keyboard.type("if (ok) {");
  await page.keyboard.press("Enter");
  await page.keyboard.type("go();");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("}");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  const [before] = await blocks();

  // Width is yours to drag; height stays with the code.
  const b = (await page.locator(".rich-block").first().boundingBox())!;
  await page.mouse.move(b.x + b.width + 1, b.y + b.height + 1);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width + 120, b.y + b.height + 200, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await blocks())[0].width)).toBeGreaterThan(Math.round(before.width) + 100);
  await expect.poll(async () => Math.abs((await blocks())[0].height - before.height)).toBeLessThan(2);

  // Exports draw the code panel with its indentation, in the code font.
  await page.keyboard.press("Control+Shift+e");
  const dialog = page.getByRole("dialog", { name: /Export/ });
  await expect(dialog.locator("svg text").filter({ hasText: "go();" })).toHaveText("  go();");
  expect(await dialog.locator("svg text").filter({ hasText: "go();" }).getAttribute("font-family")).toContain("Cascadia");
  for (const [format, name] of [["PNG", "Image (PNG)"], ["SVG", "Vector (SVG)"], ["PDF", "PDF"]]) {
    await dialog.getByText(name, { exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: `Download ${format}` }).click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`\.${format.toLowerCase()}$`));
    if (!(await dialog.isVisible())) await page.keyboard.press("Control+Shift+e");
  }
  await page.keyboard.press("Escape");

  // Duplicate copies the code.
  await page.mouse.click(b.x + 60, b.y + 60);
  await page.keyboard.press("Control+d");
  await expect.poll(() => blocks().then((x) => x.length)).toBe(2);
  expect(await blockCode(page)).toEqual(["if (ok) {\n  go();\n}", "if (ok) {\n  go();\n}"]);
  // Move the copy clear of the original, so each person can open their own.
  await page.mouse.move(b.x + 70, b.y + 70);
  await page.mouse.down();
  await page.mouse.move(b.x + 70, b.y + 320, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.press("Escape");

  // A second person edits one block while the first edits the other; each sees the other's code as it is typed.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Create edit link" }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await page.keyboard.press("Escape");
  const { page: other } = await newSignedInPage(browser, "codeshare2");
  await other.setViewportSize({ width: 1280, height: 860 });
  await other.goto(`/join#${await shareToken(boardId, "editor")}`);
  await other.waitForURL(/\/board\?id=/);
  await expect.poll(() => blockCode(other)).toHaveLength(2);
  const ob = (await other.locator(".rich-block").first().boundingBox())!;
  await other.mouse.dblclick(ob.x + 120, ob.y + 50);
  await expect(other.locator(".rich-block [contenteditable=true]")).toBeVisible();
  await other.keyboard.press("Control+End");
  await other.keyboard.type(" // theirs");
  await expect.poll(async () => (await blockCode(page)).join("|")).toContain("// theirs");
  const untouched = (await blockCode(page)).findIndex((t) => !t.includes("// theirs"));
  const pb = (await page.locator(".rich-block").nth(untouched).boundingBox())!;
  await page.mouse.dblclick(pb.x + 120, pb.y + 50);
  await expect(page.locator(".rich-block [contenteditable=true]")).toBeVisible();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" // mine");
  await expect.poll(async () => (await blockCode(other)).join("|")).toContain("// mine");
  expect((await blockCode(other)).join("|")).toContain("// theirs");
});
