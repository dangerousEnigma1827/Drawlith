import { expect, test, type Page } from "@playwright/test";
import { createBoard, drawRectangle, localElements, newSignedInPage, sceneIdFrom, serverElements, shareToken, waitForSaved, type LocalElement } from "./helpers";

const scene = async (page: Page) => {
  await page.waitForTimeout(400);
  return localElements(page, sceneIdFrom(page));
};
const rects = async (page: Page) => (await scene(page)).filter((e) => e.type === "rectangle" && !e.customData).map((e) => e.backgroundColor);
const kind = (e: LocalElement) => (e.customData as { drawlithShape?: { kind: string } } | undefined)?.drawlithShape?.kind;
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
const deselect = async (page: Page) => {
  await page.mouse.click(760, 640);
  await page.waitForTimeout(200);
};

test("a fill given to one shape never becomes the fill of the next", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page } = await newSignedInPage(browser, "pen");
  await page.setViewportSize({ width: 1280, height: 860 });
  await createBoard(page);
  const panel = page.getByRole("complementary", { name: "Properties" });

  // Styled in the panel, then deselected: the next rectangle is unfilled.
  await drawRectangle(page, 100, 150, 200, 140);
  await panel.getByRole("group", { name: "Fill colour", exact: true }).getByRole("button", { name: "Red", exact: true }).click();
  await panel.getByRole("group", { name: "Fill", exact: true }).getByRole("button", { name: "Semi" }).click();
  await deselect(page);
  await drawRectangle(page, 400, 150);
  expect(await rects(page)).toEqual(["#e0313159", "transparent"]);

  // The engine's hidden eyedropper (I) once copied a clicked shape's fill into every new shape.
  await deselect(page);
  await page.keyboard.press("i");
  await page.mouse.click(200, 220);
  await deselect(page);
  await page.keyboard.press("Shift+S");
  await page.mouse.click(200, 220);
  await deselect(page);
  await drawRectangle(page, 650, 150);
  expect((await rects(page)).slice(2)).toEqual(["transparent"]);
  expect((await scene(page)).filter((e) => e.type === "rectangle").at(-1)!.strokeColor).toBe("#1b1d23");

  // "Next shape" still sets the fill of what you draw next, on purpose.
  await deselect(page);
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  const bar = page.getByRole("toolbar", { name: "Style of the next shape" });
  await bar.getByRole("button", { name: "Fill" }).click();
  await page.getByRole("dialog", { name: "Fill" }).getByRole("group", { name: "Fill colour" }).getByRole("button", { name: "Green", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.mouse.move(100, 450);
  await page.mouse.down();
  await page.mouse.move(220, 530, { steps: 5 });
  await page.mouse.up();
  expect((await rects(page)).at(-1)).toBe("#2f9e44");

  // A reload and another board start from the defaults again.
  await waitForSaved(page);
  await page.reload();
  await expect(page.locator("canvas.interactive")).toBeVisible();
  await drawRectangle(page, 400, 450);
  expect((await rects(page)).at(-1)).toBe("transparent");
  await createBoard(page);
  await drawRectangle(page, 400, 450);
  expect(await rects(page)).toEqual(["transparent"]);
});

for (const theme of ["light", "dark"] as const) {
  test(`fill modes: none, semi, solid and pattern, each in its own colour (${theme})`, async ({ browser }) => {
    test.setTimeout(150_000);
    const { page } = await newSignedInPage(browser, `modes-${theme}`);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/");
    await page.evaluate((t) => localStorage.setItem("drawlith:theme", t), theme);
    await createBoard(page);
    const panel = page.getByRole("complementary", { name: "Properties" });
    const modes = panel.getByRole("group", { name: "Fill", exact: true });
    const colours = panel.getByRole("group", { name: "Fill colour", exact: true });
    const board = theme === "dark" ? "#121212" : "#ffffff";
    await drawRectangle(page, 200, 200, 240, 160);
    const fill = async () => (await scene(page)).find((e) => e.type === "rectangle")!;

    await expect(modes.getByRole("button", { name: "None" })).toHaveAttribute("aria-pressed", "true");
    await colours.getByRole("button", { name: "Blue", exact: true }).click();
    expect(await fill()).toMatchObject({ backgroundColor: "#1971c2", fillStyle: "solid" });
    expect(await pixel(page, 320, 280)).toBe("#1971c2");
    await expect(modes.getByRole("button", { name: "Solid" })).toHaveAttribute("aria-pressed", "true");

    await modes.getByRole("button", { name: "Semi" }).click();
    expect(await fill()).toMatchObject({ backgroundColor: "#1971c259", fillStyle: "solid" });
    const semi = await pixel(page, 320, 280);
    expect(semi).not.toBe("#1971c2");
    expect(semi).not.toBe(board);
    await page.screenshot({ path: `test-results/fill-semi-${theme}.png` });

    // A new colour keeps the mode; opacity is its own setting.
    await colours.getByRole("button", { name: "Red", exact: true }).click();
    expect(await fill()).toMatchObject({ backgroundColor: "#e0313159", opacity: 100 });

    await modes.getByRole("button", { name: "Pattern" }).click();
    expect(await fill()).toMatchObject({ backgroundColor: "#e03131", fillStyle: "hachure" });
    await panel.getByRole("group", { name: "Pattern" }).getByRole("button", { name: "Cross-hatched" }).click();
    expect(await fill()).toMatchObject({ backgroundColor: "#e03131", fillStyle: "cross-hatch" });
    await page.screenshot({ path: `test-results/fill-pattern-${theme}.png` });

    await modes.getByRole("button", { name: "Solid" }).click();
    expect(await fill()).toMatchObject({ backgroundColor: "#e03131", fillStyle: "solid" });
    expect(await pixel(page, 320, 280)).toBe("#e03131");

    await modes.getByRole("button", { name: "None" }).click();
    expect((await fill()).backgroundColor).toBe("transparent");
    expect(await pixel(page, 320, 280)).toBe(board);

    // Undo walks back through the modes.
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await fill()).backgroundColor).toBe("#e03131");
    await page.screenshot({ path: `test-results/fill-panel-${theme}.png` });
  });
}

test("every shape in the library draws, fills, groups, duplicates, undoes and reaches a collaborator", async ({ browser }) => {
  test.setTimeout(300_000);
  const owner = await newSignedInPage(browser, "library");
  const { page } = owner;
  await page.setViewportSize({ width: 1440, height: 900 });
  const id = await createBoard(page);
  const picker = page.getByRole("dialog", { name: "Shapes" });
  await page.getByRole("button", { name: "More shapes" }).click();
  for (const group of ["Basic", "Arrows", "Flowchart", "Callouts and more"]) await expect(picker.getByRole("group", { name: group })).toBeVisible();
  await page.screenshot({ path: "test-results/shape-picker.png" });
  // Everything fits without a scrollbar.
  expect(await picker.evaluate((d) => d.scrollHeight <= d.clientHeight + 1)).toBe(true);
  const names = await picker.getByRole("group").filter({ hasNot: page.getByText("Recent") }).getByRole("button").evaluateAll((bs) => [...new Set(bs.map((b) => b.getAttribute("aria-label")!))].filter((n) => !/favourites$/.test(n)));
  await page.keyboard.press("Escape");
  expect(names).toEqual(expect.arrayContaining(["Rectangle", "Circle", "Triangle", "Diamond", "Star", "Pentagon", "Hexagon", "Octagon", "Parallelogram", "Trapezoid", "Ellipse", "Terminator", "Slanted quadrilateral", "Left arrow", "Up arrow", "Down arrow", "Right arrow", "Cloud", "Crossed box", "Checked box", "Heart"]));

  // Draw every shape on a grid, at half zoom so none overlap.
  await page.keyboard.press("Alt+5");
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Zoom out" }).click();
  await expect(page.getByRole("button", { name: "Zoom 50%" })).toBeVisible();
  const cols = 10;
  for (const [i, name] of names.entries()) {
    await page.getByRole("button", { name: "More shapes" }).click();
    await picker.getByRole("group").getByRole("button", { name, exact: true }).first().click();
    const [x, y] = [70 + (i % cols) * 108, 110 + Math.floor(i / cols) * 150];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 40, { steps: 3 });
    await page.mouse.move(x + 80, y + 80, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.press("Escape");
  }
  await page.mouse.click(1300, 860);
  const placed = await scene(page);
  await page.screenshot({ path: "test-results/shapes-placed.png" });
  expect(placed.filter((e) => e.type !== "text" && !(e.customData as { drawlithHidden?: boolean } | undefined)?.drawlithHidden && !(e.customData as { drawlithShapePart?: boolean } | undefined)?.drawlithShapePart).length).toBe(names.length);
  await page.screenshot({ path: "test-results/shapes-sketched.png" });

  // All at once: semi yellow, then clean.
  await page.keyboard.press("Control+a");
  const panel = page.getByRole("complementary", { name: "Properties" });
  await panel.getByRole("group", { name: "Fill colour", exact: true }).getByRole("button", { name: "Yellow", exact: true }).click();
  await panel.getByRole("group", { name: "Fill", exact: true }).getByRole("button", { name: "Semi" }).click();
  await panel.getByRole("group", { name: "Character" }).getByRole("button", { name: "Clean" }).click();
  await page.screenshot({ path: "test-results/shapes-semi-clean.png" });
  await panel.getByRole("group", { name: "Fill", exact: true }).getByRole("button", { name: "Pattern" }).click();
  await page.screenshot({ path: "test-results/shapes-pattern.png" });
  await panel.getByRole("group", { name: "Fill", exact: true }).getByRole("button", { name: "Solid" }).click();
  await page.screenshot({ path: "test-results/shapes-solid.png" });
  let els = await scene(page);
  const heart = els.find((e) => kind(e) === "heart")!;
  expect(heart).toMatchObject({ type: "line", backgroundColor: "#f2b705", fillStyle: "solid", roughness: 0 });
  // Decoration is never filled; the text boxes stay invisible.
  for (const e of els.filter((x) => (x.customData as { drawlithShapePart?: boolean } | undefined)?.drawlithShapePart && x.type === "line")) expect(e.backgroundColor).toBe("transparent");
  for (const e of els.filter((x) => (x.customData as { drawlithHidden?: boolean } | undefined)?.drawlithHidden)) expect([e.strokeColor, e.backgroundColor]).toEqual(["transparent", "transparent"]);

  // Undo the last fill change, redo it.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await scene(page)).find((e) => kind(e) === "heart")!.fillStyle).toBe("hachure");
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await scene(page)).find((e) => kind(e) === "heart")!.fillStyle).toBe("solid");

  // Duplicate the heart; it comes as its own group, filled the same.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const count = (await scene(page)).filter((e) => kind(e) === "heart").length;
  els = await scene(page);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+d");
  await expect.poll(async () => (await scene(page)).filter((e) => kind(e) === "heart").length).toBe(count * 2);
  const hearts = (await scene(page)).filter((e) => kind(e) === "heart");
  expect(new Set(hearts.map((h) => (h.groupIds as string[])[0])).size).toBe(2);
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await scene(page)).filter((e) => kind(e) === "heart").length).toBe(count);

  // Saved to the server and drawn live for a collaborator.
  await waitForSaved(page);
  await expect.poll(async () => (await serverElements(id)).filter((r) => (r.data as { customData?: { drawlithShape?: { kind: string } } }).customData?.drawlithShape?.kind === "heart").length).toBe(1);
  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("button", { name: "Create edit link" }).click();
  await page.keyboard.press("Escape");
  const guest = await (await browser.newContext()).newPage();
  await guest.setViewportSize({ width: 1440, height: 900 });
  await guest.goto(`/join#${await shareToken(id, "editor")}`);
  await guest.getByLabel("Your name").fill("Robin");
  await guest.getByRole("button", { name: "Open board" }).click();
  await guest.waitForURL(/\/board\?id=/);
  await expect.poll(async () => (await localElements(guest, id)).filter((e) => kind(e) === "heart").length).toBe(1);
  await guest.waitForTimeout(800);
  await guest.screenshot({ path: "test-results/shapes-collaborator.png" });
  expect(els.length).toBeGreaterThan(0);
});
