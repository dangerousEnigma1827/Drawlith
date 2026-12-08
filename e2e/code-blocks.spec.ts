import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage } from "./helpers";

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
  await page.getByRole("button", { name: "New document" }).click();
  await page.waitForURL(/&page=/);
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
  await code(page).getByLabel("Language").selectOption("javascript");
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
  await expect(code(page, 1).getByLabel("Language")).toHaveValue("python");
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
  await expect(code(page, 2).getByLabel("Language")).toHaveValue("sql");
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
  await expect(code(page).getByLabel("Language")).toHaveValue("javascript");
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
  await block.getByLabel("Language").selectOption("c");
  await expect(block.locator(".hljs-keyword").first()).toHaveText("if");
  await page.keyboard.press("Escape");
  // Only the block: no tool shortcut turned a keystroke into a shape.
  await page.waitForTimeout(800);
  const els = await localElements(page, boardId);
  expect(els.map((e) => e.type)).toEqual(["embeddable"]);
  const rich = (els[0].customData as { drawlithRich: { doc: { content: { type: string; attrs: { language: string } }[] } } }).drawlithRich;
  expect(rich.doc.content[0]).toMatchObject({ type: "codeBlock", attrs: { language: "c" } });
});
