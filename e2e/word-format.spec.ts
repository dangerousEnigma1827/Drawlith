import { expect, test } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, sceneIdFrom } from "./helpers";

test.use({ viewport: { width: 1360, height: 800 } });

test("selected words take any colour from the panel, several changes in a row, and stay selected", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "word-format");
  await createBoard(page);
  await page.keyboard.press("t");
  await page.mouse.click(400, 300);
  const editor = page.locator("textarea.excalidraw-wysiwyg");
  await editor.waitFor();
  await page.keyboard.type("one two three");
  const panel = page.getByRole("complementary", { name: "Selected words" });
  await expect(panel).toBeHidden();
  await editor.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(4, 7));
  await expect(panel).toBeVisible();

  await panel.getByRole("textbox", { name: "Text colour, hex value" }).fill("#123456");
  await page.keyboard.press("Enter");
  await panel.getByRole("group", { name: "Highlight", exact: true }).getByRole("button", { name: "Yellow", exact: true }).click();
  await expect(editor).toBeFocused();
  await panel.getByRole("button", { name: "Bold" }).click();
  expect(await editor.evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd])).toEqual([4, 7]);

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const runs = async () => {
    await page.waitForTimeout(500);
    const t = (await localElements(page, sceneIdFrom(page))).find((e) => e.type === "text")!;
    return (t.customData as { drawlithFx?: { text?: { runs?: unknown } } } | undefined)?.drawlithFx?.text?.runs;
  };
  expect(await runs()).toEqual([{ from: 4, to: 7, mark: { c: "#123456", h: "#ffe58a", b: true } }]);
});
