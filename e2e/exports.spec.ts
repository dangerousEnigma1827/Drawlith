import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createBoard, newSignedInPage, pasteElements } from "./helpers";

test.use({ viewport: { width: 1360, height: 800 } });

const base = { angle: 0, version: 1, strokeWidth: 1, roughness: 0, fillStyle: "solid", strokeColor: "transparent" };
const frame = (id: string, x: number, name: string) => ({ ...base, id, type: "frame", x, y: 0, width: 240, height: 160, name });
const card = (id: string, x: number, frameId: string | null, backgroundColor: string) => ({ ...base, id, type: "rectangle", x, y: 40, width: 100, height: 60, frameId, backgroundColor });

async function download(page: Page, format: RegExp, press: RegExp) {
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.getByRole("dialog", { name: "Export" });
  await dialog.getByText(format).click();
  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: press }).click()]);
  return (await readFile(await file.path())).toString("latin1");
}

test("a selected frame exports as itself, with its contents and nothing else", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "exports");
  await createBoard(page);
  // Stacked with the right frame first, so stacking order and reading order differ.
  await pasteElements(page, [card("b", 340, "f2", "#2f9e44"), frame("f2", 300, "Second"), card("a", 40, "f1", "#e03131"), frame("f1", 0, "First")]);
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  await page.mouse.click(560 - 270 + 10, 380 - 79);

  const svg = await download(page, /^Vector/, /Download SVG/);
  expect(svg).toContain("#e03131");
  expect(svg).not.toContain("#2f9e44");
  expect(svg).toMatch(/viewBox="0 0 240 160"/);

  // The selected frame alone, then every frame: one page each.
  const pages = (pdf: string) => pdf.match(/\/Type \/Page\b(?!s)/g)?.length;
  expect(pages(await download(page, /^PDF/, /Download PDF/))).toBe(1);
  await page.mouse.click(200, 700);
  expect(pages(await download(page, /^PDF/, /Download PDF/))).toBe(2);
});

test("a picture can't go in the library, and Drawlith says why", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "library-image");
  await createBoard(page);
  const dataURL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await pasteElements(page, [{ ...base, id: "i", type: "image", x: 0, y: 0, width: 120, height: 120, fileId: "f0", status: "saved", scale: [1, 1] }], [560, 380], {
    f0: { id: "f0", mimeType: "image/png", dataURL, created: 1 },
  });
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Add to library" }).click();
  await expect(page.getByText("Images and rich text can't go in the library yet.")).toBeVisible();
  await expect(page.getByText(/coming soon/)).toHaveCount(0);
});
