import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, type LocalElement, addPage } from "./helpers";

const scene = async (page: Page) => {
  await page.waitForTimeout(400);
  return localElements(page, new URL(page.url()).searchParams.get("id")!);
};
const highlights = (els: LocalElement[]) => els.filter((e) => (e.customData as { drawlithHighlight?: boolean } | undefined)?.drawlithHighlight);
async function stroke(page: Page, from: [number, number], to: [number, number], wobble = 0) {
  await page.mouse.move(...from);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    await page.mouse.move(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + Math.sin(t * 6) * wobble);
  }
  await page.mouse.up();
}

test("the highlighter: translucent freehand and straight strokes that behave like any element", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await newSignedInPage(browser, "marker");
  await createBoard(page);
  const panel = page.getByRole("complementary", { name: "Properties" });
  const marker = page.getByRole("button", { name: "Highlighter", exact: true });

  await page.keyboard.press("t");
  await page.mouse.click(300, 300);
  await page.locator("textarea.excalidraw-wysiwyg").waitFor();
  await page.keyboard.type("The part that matters");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // G picks the highlighter; the panel shows a marker, not a pen.
  await page.keyboard.press("g");
  await expect(marker).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("heading", { name: "Highlighter" })).toBeVisible();
  await expect(panel.getByRole("group", { name: "Fill" })).toHaveCount(0);
  await stroke(page, [295, 315], [520, 315], 3);
  let hl = highlights(await scene(page));
  expect(hl).toHaveLength(1);
  expect(hl[0]).toMatchObject({ type: "freedraw", strokeColor: "#ffd43b", strokeWidth: 5, opacity: 45, simulatePressure: false });

  // Straight, thick and green for the next stroke: a line. The highlighter stays in hand, and the
  // stroke after it is the default marker again.
  await panel.getByRole("button", { name: "Green", exact: true }).click();
  await panel.getByRole("button", { name: "Thick", exact: true }).click();
  await panel.getByRole("button", { name: "Straight", exact: true }).click();
  await stroke(page, [300, 420], [560, 420]);
  await expect(panel.getByRole("button", { name: "Yellow", exact: true })).toHaveAttribute("aria-pressed", "true");
  await stroke(page, [300, 480], [560, 480], 3);
  await expect(marker).toHaveAttribute("aria-pressed", "true");
  hl = highlights(await scene(page));
  expect(hl.map((e) => [e.type, e.strokeColor, e.strokeWidth])).toEqual([
    ["freedraw", "#ffd43b", 5],
    ["line", "#69db7c", 24],
    ["freedraw", "#ffd43b", 5],
  ]);

  // Putting it down gives back the pen you had.
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.keyboard.press("r");
  await stroke(page, [700, 250], [820, 340]);
  const rect = (await scene(page)).find((e) => e.type === "rectangle")!;
  expect([rect.strokeColor, rect.strokeWidth, rect.opacity, rect.roughness]).toEqual(["#1b1d23", 2, 100, 1]);
  await page.keyboard.press("Escape");

  // A highlight is selected and restyled as one.
  await page.keyboard.press("v");
  await page.mouse.click(430, 420);
  await expect(panel.getByRole("heading", { name: "Highlight" })).toBeVisible();
  await panel.getByRole("button", { name: "Pink", exact: true }).click();
  await panel.getByRole("button", { name: "Thin", exact: true }).click();
  hl = highlights(await scene(page));
  expect(hl.find((e) => e.y > 400 && e.y < 440)).toMatchObject({ strokeColor: "#f783ac", strokeWidth: 9 });

  // Erased like anything else, and undo brings it back.
  await page.keyboard.press("Escape");
  await page.keyboard.press("e");
  await stroke(page, [430, 460], [430, 500]);
  await expect.poll(async () => highlights(await scene(page)).length).toBe(2);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => highlights(await scene(page)).length).toBe(3);

  // Kept with the board.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect.poll(async () => highlights(await scene(page)).length).toBe(3);
});

test("highlighting words in a document and in a rich text block", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await newSignedInPage(browser, "markdoc");
  const boardId = await createBoard(page);

  // On the board: a rich text block has the same format bar.
  await page.keyboard.press("m");
  await expect(page.locator(".rich-block [contenteditable=true]")).toBeFocused();
  await page.keyboard.type("Remember this");
  await page.keyboard.press("Shift+Home");
  const bar = page.getByRole("toolbar", { name: "Format text" });
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: /^Highlight/ }).click();
  await expect(page.locator(".rich-block mark")).toHaveText("Remember this");
  await page.keyboard.press("Escape");
  await expect
    .poll(async () => JSON.stringify((await localElements(page, boardId)).find((e) => e.type === "embeddable")?.customData))
    .toContain('"type":"highlight"');

  // In a document: the bar's highlighter, a colour of choice, and the shortcut.
  await page.getByRole("button", { name: /^Page: / }).click();
  await addPage(page, "document");
  await page.getByLabel("Page title").fill("Notes");
  await page.keyboard.press("Enter");
  const doc = page.getByRole("textbox", { name: "Document" });
  await expect(doc).toBeFocused();
  await page.keyboard.type("Some words worth keeping");
  await page.keyboard.press("Shift+Home");
  await bar.getByRole("button", { name: /^Highlight/ }).click();
  await expect(doc.locator("mark")).toHaveText("Some words worth keeping");
  await bar.getByRole("button", { name: "Colour and highlight" }).click();
  await bar.getByRole("button", { name: "Pink highlight" }).click();
  await expect(doc.locator("mark")).toHaveAttribute("data-color", "#fcc2d7");
  await bar.getByRole("button", { name: "No highlight" }).click();
  await expect(doc.locator("mark")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+h");
  await expect(doc.locator("mark")).toHaveCount(1);
});
