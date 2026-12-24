import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, localElements, newSignedInPage, pasteElements, sceneIdFrom, type LocalElement } from "./helpers";

test.use({ viewport: { width: 1360, height: 800 } });

const elements = async (page: Page) => {
  await page.waitForTimeout(500);
  return localElements(page, sceneIdFrom(page));
};
const field = (page: Page, name: string) => page.getByRole("complementary", { name: "Properties" }).getByRole("textbox", { name, exact: true });
async function set(page: Page, name: string, value: string) {
  await field(page, name).fill(value);
  await field(page, name).press("Enter");
}
const open = (page: Page) => page.getByRole("button", { name: "Position and size" }).click();
const of = (els: LocalElement[], type: string, nth = 0) => els.filter((e) => e.type === type)[nth];
type Arrow = LocalElement & { points: [number, number][]; endBinding: unknown };
const tip = (a: Arrow) => [a.x + a.points.at(-1)![0], a.y + a.points.at(-1)![1]];

test("exact place, size and angle; attached arrows, labels and undo keep up", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "position");
  await createBoard(page);
  await drawRectangle(page, 200, 200, 160, 90);
  await page.keyboard.type("");
  await page.keyboard.press("Escape");
  await drawRectangle(page, 600, 200, 160, 90);
  await page.keyboard.press("Escape");
  // An arrow from one to the other, attached at both ends.
  await page.keyboard.press("a");
  await page.mouse.move(362, 245);
  await page.mouse.down();
  await page.mouse.move(480, 250, { steps: 6 });
  await page.mouse.move(598, 245, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  let els = await elements(page);
  expect((of(els, "arrow") as Arrow).endBinding).toBeTruthy();
  const tipWas = tip(of(els, "arrow") as Arrow);

  await page.mouse.click(600, 260);
  await open(page);
  const x = Number(await field(page, "X, from the left").inputValue());
  await set(page, "X, from the left", String(x + 100));
  els = await elements(page);
  expect(of(els, "rectangle", 1).x).toBeCloseTo(x + 100, 0);
  expect(tip(of(els, "arrow") as Arrow)[0] - tipWas[0]).toBeGreaterThan(80);

  // Width with the ratio kept.
  await page.getByRole("button", { name: "Keep ratio" }).click();
  await set(page, "Width", "320");
  els = await elements(page);
  expect([of(els, "rectangle", 1).width, of(els, "rectangle", 1).height]).toEqual([320, 180]);

  // Arrow keys step by 1, with Shift by 10; holding one is a single undo step.
  await field(page, "Angle").focus();
  await page.keyboard.down("Shift");
  for (let i = 0; i < 3; i++) await page.keyboard.down("ArrowUp");
  await page.keyboard.up("ArrowUp");
  await page.keyboard.up("Shift");
  els = await elements(page);
  expect((of(els, "rectangle", 1).angle as number) * (180 / Math.PI)).toBeCloseTo(30, 0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(of(await elements(page), "rectangle", 1).angle).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  els = await elements(page);
  expect(of(els, "rectangle", 1).width).toBe(160);
  await page.getByRole("button", { name: "Undo" }).click();
  els = await elements(page);
  expect(of(els, "rectangle", 1).x).toBeCloseTo(x, 0);
  expect(tip(of(els, "arrow") as Arrow)[0]).toBeCloseTo(tipWas[0], 0);

  // The attached arrow itself follows its shapes, and says so.
  await page.mouse.click(480, 246);
  await expect(field(page, "X, from the left")).toBeDisabled();
});

test("a frame brings its contents, a note its text and shadow, a locked shape stays", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "position-parts");
  await createBoard(page);
  const at = { angle: 0, version: 1, strokeColor: "#1b1d23", backgroundColor: "transparent" };
  await pasteElements(page, [
    { ...at, id: "in", type: "rectangle", x: 40, y: 60, width: 100, height: 60, frameId: "f" },
    { ...at, id: "f", type: "frame", x: 0, y: 0, width: 300, height: 200, name: "One" },
  ]);
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  await page.mouse.click(560 - 150, 380 - 60);
  await open(page);
  let els = await elements(page);
  const [f, inner] = [of(els, "frame"), of(els, "rectangle")];
  await set(page, "Y, from the top", String(f.y + 50));
  els = await elements(page);
  expect(of(els, "rectangle").y - inner.y).toBeCloseTo(50, 0);
  await set(page, "Width", "500");
  els = await elements(page);
  expect([of(els, "frame").width, of(els, "rectangle").width]).toEqual([500, 100]);
  await expect(field(page, "Angle")).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");

  await page.keyboard.press("n");
  await page.keyboard.type("Turn me");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Sticky note" })).toBeVisible();
  await set(page, "Angle", "20");
  await set(page, "Width", "300");
  els = await elements(page);
  const parts = els.filter((e) => e.type === "rectangle");
  const part = (name: string) => parts.find((e) => (e.customData as { drawlithNote?: string } | undefined)?.drawlithNote === name)!;
  const [sheet, shadow] = [part("note"), part("shadow")];
  expect(sheet.width).toBeCloseTo(300, 0);
  for (const k of ["width", "height", "angle"] as const) expect(shadow[k] as number).toBeCloseTo(sheet[k] as number, 1);
  expect(Math.abs(shadow.x - sheet.x) + Math.abs(shadow.y - sheet.y)).toBeLessThan(6);
  expect(of(els, "text").angle as number).toBeCloseTo(sheet.angle as number, 3);

  await page.getByRole("button", { name: "Lock in place" }).click();
  await expect(field(page, "X, from the left")).toBeDisabled();
});

test("spacing: an exact gap, one undo, and Tidy up treats a note as one piece", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "spacing");
  await createBoard(page);
  const at = { type: "rectangle", angle: 0, version: 1, strokeColor: "#1b1d23", backgroundColor: "#d0ebff", fillStyle: "solid", width: 100, height: 60 };
  await pasteElements(page, [
    { ...at, id: "a", x: 0, y: 0 },
    { ...at, id: "b", x: 130, y: 8 },
    { ...at, id: "c", x: 300, y: 0 },
    { ...at, id: "d", x: 6, y: 100, groupIds: ["g"] },
    { ...at, id: "e", x: 26, y: 120, groupIds: ["g"] },
  ]);
  const gaps = (els: LocalElement[]) => {
    const [a, b, c] = els;
    return [b.x - a.x - a.width, c.x - b.x - b.width].map(Math.round);
  };
  await page.waitForTimeout(400);
  let els = await elements(page);
  expect(gaps(els)).toEqual([30, 70]);
  await field(page, "Space across").focus();
  await expect(page.getByText("70", { exact: true })).toBeVisible();
  await set(page, "Space across", "24");
  expect(gaps(await elements(page))).toEqual([24, 24]);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(gaps(await elements(page))).toEqual([30, 70]);

  await page.getByRole("button", { name: "Tidy up" }).click();
  els = await elements(page);
  const [a, b, c, d, e] = els;
  expect([b.y, c.y]).toEqual([a.y, a.y]);
  expect(d.x).toBeCloseTo(a.x, 1);
  // The two grouped shapes kept their places next to each other.
  expect([e.x - d.x, e.y - d.y].map(Math.round)).toEqual([20, 20]);
});
