import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, pasteElements, sceneIdFrom } from "./helpers";

test.use({ viewport: { width: 1360, height: 800 } });

const all = async (page: Page) => {
  await page.waitForTimeout(500);
  return localElements(page, sceneIdFrom(page));
};
const rects = async (page: Page) => (await all(page)).filter((e) => e.type === "rectangle" && !e.customData).sort((a, b) => a.x - b.x);
const base = { type: "rectangle", angle: 0, version: 1, strokeWidth: 2, roughness: 0, fillStyle: "solid", strokeStyle: "solid", y: 0, width: 120, height: 90 };

test("the roller, the keys and saved styles restyle other shapes, one undo each", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "copy-style");
  await createBoard(page);
  await pasteElements(page, [
    { ...base, id: "a", x: 0, strokeColor: "#4a2bb3", backgroundColor: "#e5dbff", roundness: { type: 3, value: 12 }, opacity: 90 },
    { ...base, id: "b", x: 180, strokeColor: "#1b1d23", backgroundColor: "transparent", roundness: null, opacity: 100 },
    { ...base, id: "c", x: 360, strokeColor: "#1b1d23", backgroundColor: "transparent", roundness: null, opacity: 100 },
  ]);
  await page.waitForTimeout(400);
  const middle = (i: number): [number, number] => [560 - 240 + 60 + 180 * i, 380];
  await page.mouse.click(200, 650);
  await page.mouse.click(...middle(0));
  await page.getByRole("complementary", { name: "Properties" }).getByRole("button", { name: "Copy this style to others" }).click();
  await expect(page.getByText("Click a shape to give it this style")).toBeVisible();
  await page.mouse.click(...middle(1));
  const first = await rects(page);
  const a = first[0];
  let [, b, c] = first;
  for (const k of ["strokeColor", "backgroundColor", "opacity"]) expect(b[k]).toEqual(a[k]);
  expect(b.roundness).toEqual({ type: 3, value: 12 });
  expect(b.id).not.toBe(a.id);
  expect(c.backgroundColor).toBe("transparent");
  // Across several, then done.
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(800, 460, { steps: 4 });
  await page.mouse.up();
  [, , c] = await rects(page);
  expect(c.backgroundColor).toBe("#e5dbff");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Click a shape to give it this style")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  [, b, c] = await rects(page);
  expect([b.backgroundColor, c.backgroundColor]).toEqual(["#e5dbff", "transparent"]);

  // Saved under a name, then used from its picture.
  await page.mouse.click(...middle(0));
  await page.getByRole("button", { name: "Save style…" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Stage");
  await page.keyboard.press("Enter");
  await page.mouse.click(200, 650);
  await page.mouse.click(560 - 240 + 361, 340);
  await page.getByRole("button", { name: "Use the style Stage" }).click();
  [, , c] = await rects(page);
  expect(c.backgroundColor).toBe("#e5dbff");

  // On a note, by the keys: its paper changes, its shadow and its text do not lose themselves.
  await page.keyboard.press("Control+Alt+c");
  await expect(page.getByText("Style copied.")).toBeVisible();
  await page.mouse.click(200, 650);
  await page.keyboard.press("n");
  await page.keyboard.type("Idea");
  await page.keyboard.press("Escape");
  const before = (await all(page)).filter((e) => (e.customData as { drawlithNote?: string } | undefined)?.drawlithNote);
  await page.keyboard.press("Control+Alt+v");
  const after = (await all(page)).filter((e) => (e.customData as { drawlithNote?: string } | undefined)?.drawlithNote);
  const part = (list: typeof after, name: string) => list.find((e) => (e.customData as { drawlithNote: string }).drawlithNote === name)!;
  expect(part(after, "note").backgroundColor).toBe("#e5dbff");
  expect(part(after, "note").strokeColor).toBe("transparent");
  expect(part(after, "note").customData).toEqual(part(before, "note").customData);
  expect(part(after, "shadow").backgroundColor).toBe(part(before, "shadow").backgroundColor);
});
