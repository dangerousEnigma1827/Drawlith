import { expect, test, type Page } from "@playwright/test";
import { createBoard, localElements, newSignedInPage, type LocalElement } from "./helpers";

/** The board as stored on this device, once the last change has been written. */
async function scene(page: Page) {
  await page.waitForTimeout(400);
  return localElements(page, new URL(page.url()).searchParams.get("id")!);
}
const rect = (els: LocalElement[]) => els.find((e) => e.type === "rectangle")!;
/** The colour drawn on the canvas at a point of the page. */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => {
      const c = document.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.static")!;
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      const [red, g, b] = c.getContext("2d")!.getImageData((px - r.left) * k, (py - r.top) * k, 1, 1).data;
      return `#${[red, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    },
    [x, y],
  );

async function draw(page: Page, tool: "r" | "l", x: number, y: number, w: number, h: number) {
  await page.keyboard.press(tool);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + w / 2, y + h / 2, { steps: 5 });
  await page.mouse.move(x + w, y + h, { steps: 5 });
  await page.mouse.up();
}

test("new shapes are sketched, solid, medium and opaque, text handwritten, even after a dotted style was saved before", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "defaults");
  await page.goto("/");
  // What older versions kept across boards: a dotted, thin, faded pen.
  await page.evaluate(() => localStorage.setItem("drawlith:pen", JSON.stringify({ strokeStyle: "dotted", strokeWidth: 1, opacity: 40 })));
  await createBoard(page);
  await draw(page, "r", 300, 250, 160, 100);
  await page.keyboard.press("Escape");
  await draw(page, "l", 600, 250, 150, 80);
  await page.keyboard.press("Escape");
  await page.keyboard.press("t");
  await page.mouse.click(300, 500);
  await page.locator("textarea.excalidraw-wysiwyg").waitFor();
  await page.keyboard.type("Hello");
  await page.keyboard.press("Escape");
  const els = await scene(page);
  expect(els.map((e) => [e.type, e.strokeStyle, e.strokeWidth, e.opacity, e.roughness])).toEqual([
    ["rectangle", "solid", 2, 100, 1],
    ["line", "solid", 2, 100, 1],
    ["text", "solid", 2, 100, 1],
  ]);
  expect(els.find((e) => e.type === "text")!.fontFamily).toBe(5); // Excalifont, the handwritten face
});

test("text written in a rectangle is a thing of its own: selected, moved, coloured and deleted apart", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "apart");
  await createBoard(page);
  await draw(page, "r", 400, 300, 200, 160);
  const drawn = rect(await scene(page));
  const textOf = async () => (await scene(page)).find((e) => e.type === "text")!;

  await page.mouse.dblclick(500, 380);
  await page.keyboard.type("Words");
  // The formatting is there while writing, and using it leaves the text open.
  const panel = page.getByRole("complementary", { name: "Properties" });
  await expect(panel.getByRole("heading", { name: "Text", exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Centre", exact: true }).click();
  await page.keyboard.type(" that are too long for one line of it");
  await page.keyboard.press("Escape");
  const text = await textOf();
  expect(text).toMatchObject({ containerId: null });
  expect(text.width).toBeLessThanOrEqual(200);
  expect(rect(await scene(page))).toMatchObject({ x: drawn.x, y: drawn.y, width: drawn.width, height: drawn.height });

  // Dragging the text leaves the rectangle; dragging the rectangle leaves the text.
  await page.mouse.click(1000, 600);
  await page.mouse.move(500, 380);
  await page.mouse.down();
  await page.mouse.move(500, 420, { steps: 6 });
  await page.mouse.up();
  const moved = await textOf();
  expect(moved.y - text.y).toBeGreaterThan(20);
  expect(rect(await scene(page)).y).toBe(drawn.y);
  await page.mouse.click(1000, 600);
  await page.mouse.move(400, 320);
  await page.mouse.down();
  await page.mouse.move(300, 320, { steps: 6 });
  await page.mouse.up();
  expect(rect(await scene(page)).x).toBeLessThan(drawn.x - 50);
  expect((await textOf()).x).toBe(moved.x);

  // The rectangle is selected: its panel is its own, and deleting it keeps the text.
  await expect(panel.getByRole("heading", { name: "Rectangle", exact: true })).toBeVisible();
  await page.keyboard.press("Delete");
  expect((await scene(page)).map((e) => e.type)).toEqual(["text"]);
});

for (const theme of ["light", "dark"] as const) {
  test(`fill colours draw exactly as picked (${theme})`, async ({ browser }) => {
    const { page } = await newSignedInPage(browser, `fill-${theme}`);
    await page.goto("/");
    await page.evaluate((t) => localStorage.setItem("drawlith:theme", t), theme);
    await createBoard(page);
    await draw(page, "r", 300, 250, 200, 140);
    const panel = page.getByRole("complementary", { name: "Properties" });
    const fill = panel.getByRole("group", { name: "Fill colour", exact: true });
    await fill.getByRole("button", { name: "Red", exact: true }).click();
    let r = rect(await scene(page));
    expect([r.backgroundColor, r.fillStyle, r.opacity]).toEqual(["#e03131", "solid", 100]);
    expect(await pixel(page, 400, 320)).toBe("#e03131");
    // The board itself is dark in dark mode, and the default ink is light on it.
    expect(await pixel(page, 900, 600)).toBe(theme === "dark" ? "#121212" : "#ffffff");
    const edge = await Promise.all([246, 247, 248, 249, 250, 251, 252, 253, 254].map((y) => pixel(page, 400, y)));
    // Anti-aliasing greys the edge either way, so look for the ink's own end: dark on white, light on dark.
    const red = (hex: string) => parseInt(hex.slice(1, 3), 16);
    if (theme === "dark") expect(Math.max(...edge.map(red))).toBeGreaterThan(150);
    else expect(Math.min(...edge.map(red))).toBeLessThan(100);
    // Picking a colour gives the keyboard back to the board: shortcuts still work.
    await page.keyboard.press("o");
    await expect(page.getByRole("button", { name: "Ellipse", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await page.mouse.click(400, 320);

    // A custom hex is drawn as typed.
    await panel.getByLabel("Fill colour, hex value").fill("#0000ff");
    await panel.getByLabel("Fill colour, hex value").press("Enter");
    r = rect(await scene(page));
    expect(r.backgroundColor).toBe("#0000ff");
    expect(await pixel(page, 400, 320)).toBe("#0000ff");
  });
}
