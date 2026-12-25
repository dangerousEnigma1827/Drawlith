import { expect, test, type Locator, type Page } from "@playwright/test";
import { addPage, createBoard, localElements, newSignedInPage, sceneIdFrom, shareToken, waitForSaved, type LocalElement } from "./helpers";

// Restyling one element must never restyle the next one drawn: every new element starts from the
// defaults, whatever was done to the elements before it.

const STYLE = ["strokeColor", "backgroundColor", "fillStyle", "strokeWidth", "strokeStyle", "roughness", "opacity", "roundness", "elbowed", "startArrowhead", "endArrowhead", "fontSize", "fontFamily", "textAlign"];
const styleOf = (e: LocalElement) => Object.fromEntries(STYLE.filter((k) => k in e).map((k) => [k, e[k]]));
const scene = async (page: Page) => {
  await page.waitForTimeout(400);
  // A board's other pages are scenes of their own, named in the address.
  const id = new URL(page.url()).searchParams.get("page") ?? sceneIdFrom(page);
  return (await localElements(page, id)).filter((e) => !e.customData);
};
const ofType = async (page: Page, type: string) => (await scene(page)).filter((e) => e.type === type);
const path = (e: LocalElement) => (e.elbowed ? "elbow" : e.roundness ? "round" : "sharp");
const deselect = async (page: Page) => {
  await page.mouse.click(760, 640);
  await page.waitForTimeout(200);
};

async function drag(page: Page, x: number, y: number, w = 160, h = 60) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + w / 2, y + h / 2, { steps: 5 });
  await page.mouse.move(x + w, y + h, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(150);
}

type Tool = { key: string; type: string; draw(page: Page, x: number, y: number): Promise<void>; restyle(panel: Locator, page: Page): Promise<void> };

const pick = (panel: Locator, group: string, option: string) => panel.getByRole("group", { name: group, exact: true }).getByRole("button", { name: option, exact: true }).click();
/** Opens a folded group of the properties panel, unless it already is. */
async function unfold(panel: Locator, title: string) {
  const b = panel.getByRole("button", { name: new RegExp(`^${title}`) });
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
}
async function lineStyle(panel: Locator, page: Page) {
  await pick(panel, "Stroke colour", "Red");
  await pick(panel, "Weight", "Heavy");
  await unfold(panel, "Line style");
  await pick(panel, "Style", "Dotted");
  await pick(panel, "Character", "Rough");
  await panel.getByRole("slider", { name: "Opacity" }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
}
async function shapeStyle(panel: Locator, page: Page, corners: boolean) {
  await lineStyle(panel, page);
  await pick(panel, "Fill colour", "Blue");
  await pick(panel, "Fill", "Pattern");
  if (corners) {
    // A radius for shapes with sides to round, a choice of two for the rest.
    const radius = panel.getByRole("textbox", { name: "Corner radius" });
    if (await radius.count()) {
      await radius.fill("20");
      await page.keyboard.press("Enter");
    } else await pick(panel, "Corners", "Rounded");
  }
}

const TOOLS: Tool[] = [
  { key: "r", type: "rectangle", draw: (p, x, y) => drag(p, x, y), restyle: (panel, p) => shapeStyle(panel, p, true) },
  { key: "o", type: "ellipse", draw: (p, x, y) => drag(p, x, y), restyle: (panel, p) => shapeStyle(panel, p, false) },
  { key: "d", type: "diamond", draw: (p, x, y) => drag(p, x, y), restyle: (panel, p) => shapeStyle(panel, p, true) },
  {
    key: "a",
    type: "arrow",
    draw: (p, x, y) => drag(p, x, y),
    restyle: async (panel, p) => {
      await lineStyle(panel, p);
      await pick(panel, "Path", "Elbow");
      await pick(panel, "Start of arrow", "Dot");
      await pick(panel, "End of arrow", "Bar");
    },
  },
  { key: "l", type: "line", draw: (p, x, y) => drag(p, x, y), restyle: (panel, p) => lineStyle(panel, p) },
  {
    key: "p",
    type: "freedraw",
    draw: async (p, x, y) => {
      await drag(p, x, y, 160, 0);
      // The pen stays in hand after a stroke; pick the stroke up to style it.
      await p.keyboard.press("Escape");
      await p.keyboard.press("v");
      await p.mouse.click(x + 80, y);
    },
    restyle: async (panel) => {
      await pick(panel, "Stroke colour", "Red");
      await pick(panel, "Weight", "Heavy");
    },
  },
  {
    key: "t",
    type: "text",
    draw: async (p, x, y) => {
      await p.mouse.click(x, y);
      await expect(p.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
      await p.keyboard.type("Hello");
      await p.keyboard.press("Escape");
    },
    restyle: async (panel) => {
      await pick(panel, "Text colour", "Red");
      await pick(panel, "Typeface", "Mono");
      await pick(panel, "Size", "Heading");
      await pick(panel, "Align", "Right");
    },
  },
];

for (const theme of ["light", "dark"] as const) {
  test(`every new element starts from the defaults, whatever was done to the ones before it (${theme})`, async ({ browser }) => {
    test.setTimeout(300_000);
    const { page } = await newSignedInPage(browser, `defaults-${theme}`);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/");
    await page.evaluate((t) => localStorage.setItem("drawlith:theme", t), theme);
    await createBoard(page);
    const panel = page.getByRole("complementary", { name: "Properties" });

    const defaults: Record<string, Record<string, unknown>> = {};
    for (const [i, tool] of TOOLS.entries()) {
      const y = 90 + i * 70;
      // 1–2. Drawn with the defaults, then restyled.
      await page.keyboard.press(tool.key);
      await tool.draw(page, 120, y);
      const [first] = await ofType(page, tool.type);
      defaults[tool.type] = styleOf(first);
      await tool.restyle(panel, page);
      const styled = styleOf((await ofType(page, tool.type))[0]);
      expect(styled, `${tool.type} was restyled`).not.toEqual(defaults[tool.type]);
      // 3–6. Deselected; the next one is drawn with the defaults, the first keeps its style.
      await deselect(page);
      await page.keyboard.press(tool.key);
      await tool.draw(page, 360, y);
      let all = await ofType(page, tool.type);
      expect(styleOf(all[1]), `second ${tool.type}`).toEqual(defaults[tool.type]);
      expect(styleOf(all[0]), `first ${tool.type} keeps its style`).toEqual(styled);
      // 7–8. Another tool in between, then a third in a row.
      await deselect(page);
      await page.keyboard.press(TOOLS[(i + 1) % TOOLS.length].key);
      await page.keyboard.press("v");
      await page.keyboard.press(tool.key);
      await tool.draw(page, 580, y);
      all = await ofType(page, tool.type);
      expect(styleOf(all[2]), `third ${tool.type}`).toEqual(defaults[tool.type]);
      await deselect(page);
    }
    expect(path((await ofType(page, "arrow"))[1])).toBe("round");

    // The default ink reads on the theme's board: dark on light, light on dark (second rectangle's left edge).
    const [lo, hi] = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.static")!;
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      const d = c.getContext("2d")!.getImageData((350 - r.left) * k, (120 - r.top) * k, 20 * k, 1).data;
      const lum: number[] = [];
      for (let i = 0; i < d.length; i += 4) lum.push((d[i] + d[i + 1] + d[i + 2]) / 3);
      return [Math.min(...lum), Math.max(...lum)];
    });
    if (theme === "light") expect([lo < 90, hi > 200]).toEqual([true, true]);
    else expect([lo < 60, hi > 150]).toEqual([true, true]);

    // Undo, redo and duplicate change the elements they act on, never the next one.
    await page.keyboard.press("r");
    await drag(page, 120, 600, 100, 40);
    await pick(panel, "Stroke colour", "Green");
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+Shift+z");
    await page.keyboard.press("Control+d");
    await deselect(page);
    await page.keyboard.press("r");
    await drag(page, 360, 600, 100, 40);
    const rects = await ofType(page, "rectangle");
    expect(rects.filter((e) => e.strokeColor === "#2f9e44")).toHaveLength(2); // the restyled one and its copy
    expect(styleOf(rects.at(-1)!)).toEqual(defaults.rectangle);
    await deselect(page);

    // Pressing A again with the arrow in hand once cycled the path for every arrow after it.
    await page.keyboard.press("a");
    await page.keyboard.press("a");
    await page.keyboard.press("a");
    await drag(page, 580, 600, 100, 40);
    expect(styleOf((await ofType(page, "arrow")).at(-1)!)).toEqual(defaults.arrow);
    await deselect(page);

    // A size picked while typing new text sizes that text, not the next.
    await page.keyboard.press("t");
    await page.mouse.click(780, 200);
    await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.type("Big");
    await page.getByRole("toolbar", { name: /^Style of the/ }).getByRole("button", { name: "Text", exact: true }).click();
    await pick(page.getByRole("dialog", { name: "Text" }), "Size", "Title");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await deselect(page);
    await page.keyboard.press("t");
    await page.mouse.click(780, 280);
    await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.type("Plain");
    await page.keyboard.press("Escape");
    const texts = await ofType(page, "text");
    expect(texts.at(-2)!.fontSize).toBeGreaterThan(defaults.text.fontSize as number);
    expect(styleOf(texts.at(-1)!)).toEqual(defaults.text);
    await deselect(page);

    // "Next shape" is still the way to choose the style of what you draw next, from the bar too.
    await page.keyboard.press("a");
    const bar = page.getByRole("toolbar", { name: "Style of the next shape" });
    await bar.getByRole("button", { name: "Arrow" }).click();
    await pick(page.getByRole("dialog", { name: "Arrow" }), "Path", "Straight");
    await page.keyboard.press("Escape");
    await drag(page, 780, 360, 100, 40);
    expect(path((await ofType(page, "arrow")).at(-1)!)).toBe("sharp");
    await deselect(page);

    // A reload starts from the defaults again; what was drawn keeps its own style.
    await waitForSaved(page);
    const before = (await scene(page)).map(styleOf);
    await page.reload();
    await expect(page.locator("canvas.interactive")).toBeVisible();
    expect((await scene(page)).map(styleOf)).toEqual(before);
    await page.keyboard.press("a");
    await drag(page, 780, 440, 100, 40);
    expect(styleOf((await ofType(page, "arrow")).at(-1)!)).toEqual(defaults.arrow);
  });
}

// With nothing selected, the "Next shape" bar holds the choices for the next element.
async function next(page: Page, pop: string, group: string, option: string) {
  await page.getByRole("toolbar", { name: "Style of the next shape" }).getByRole("button", { name: pop, exact: true }).click();
  await pick(page.getByRole("dialog", { name: pop }), group, option);
  await page.keyboard.press("Escape");
}
async function shown(page: Page, pop: string, group: string) {
  await page.getByRole("toolbar", { name: "Style of the next shape" }).getByRole("button", { name: pop, exact: true }).click();
  const on = page.getByRole("dialog", { name: pop }).getByRole("group", { name: group, exact: true }).locator('[aria-pressed="true"]');
  const name = await on.getAttribute("aria-label");
  await page.keyboard.press("Escape");
  return name;
}

test("a \"Next shape\" choice is for exactly one element, made and kept", async ({ browser }) => {
  test.setTimeout(300_000);
  const { page } = await newSignedInPage(browser, "one-shot");
  await page.setViewportSize({ width: 1280, height: 860 });
  await createBoard(page);
  const shape = (kind: string) => localElements(page, sceneIdFrom(page)).then((els) => els.filter((e) => (e.customData as { drawlithShape?: { kind: string } } | undefined)?.drawlithShape?.kind === kind));

  // The defaults, from one of each drawn untouched.
  await page.keyboard.press("a");
  await drag(page, 100, 90);
  await deselect(page);
  await page.keyboard.press("r");
  await drag(page, 320, 90);
  await deselect(page);
  await page.keyboard.press("t");
  await page.mouse.click(560, 100);
  await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
  await page.keyboard.type("Plain");
  await page.keyboard.press("Escape");
  await deselect(page);
  const arrowDefault = styleOf((await ofType(page, "arrow"))[0]);
  const rectDefault = styleOf((await ofType(page, "rectangle"))[0]);
  const textDefault = styleOf((await ofType(page, "text"))[0]);
  expect(path((await ofType(page, "arrow"))[0])).toBe("round");

  // Arrow: an elbow, red and heavy for the next one; the one after is curved and plain again.
  await page.keyboard.press("a");
  await next(page, "Arrow", "Path", "Elbow");
  await next(page, "Stroke colour", "Stroke colour", "Red");
  await next(page, "Line", "Weight", "Heavy");
  await drag(page, 100, 180);
  let arrows = await ofType(page, "arrow");
  expect([path(arrows[1]), arrows[1].strokeColor, arrows[1].strokeWidth]).toEqual(["elbow", "#e03131", 4]);
  await deselect(page);
  // The page may still be starting when its canvas shows.
  await expect(async () => {
    await page.keyboard.press("a");
    await expect(page.getByRole("toolbar", { name: "Style of the next shape" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  expect(await shown(page, "Arrow", "Path")).toBe("Curved");
  await drag(page, 100, 260);
  arrows = await ofType(page, "arrow");
  expect(styleOf(arrows[2])).toEqual(arrowDefault);
  expect(path(arrows[1])).toBe("elbow");
  await deselect(page);

  // An arrow clicked point by point is one element: the choice holds through every bend, then ends.
  await page.keyboard.press("a");
  await next(page, "Arrow", "Path", "Straight");
  await page.mouse.click(100, 360);
  await page.mouse.move(180, 400, { steps: 4 });
  await page.mouse.click(180, 400);
  await page.mouse.move(260, 360, { steps: 4 });
  await page.mouse.click(260, 360);
  await page.keyboard.press("Escape");
  arrows = await ofType(page, "arrow");
  expect([path(arrows[3]), (arrows[3] as unknown as { points: unknown[] }).points.length]).toEqual(["sharp", 3]);
  await deselect(page);
  await page.keyboard.press("a");
  await drag(page, 100, 440);
  expect(styleOf((await ofType(page, "arrow"))[4])).toEqual(arrowDefault);
  await deselect(page);

  // Rectangle: a click that draws nothing is cancelled, so the choice waits for the one that is drawn.
  await page.keyboard.press("r");
  await next(page, "Fill", "Fill colour", "Blue");
  await page.mouse.click(400, 300);
  await page.waitForTimeout(200);
  expect(await ofType(page, "rectangle")).toHaveLength(1);
  await page.keyboard.press("r");
  await drag(page, 320, 260);
  let rects = await ofType(page, "rectangle");
  expect(rects[1].backgroundColor).toBe("#1971c2");
  await deselect(page);
  await page.keyboard.press("r");
  await drag(page, 320, 360);
  rects = await ofType(page, "rectangle");
  expect(styleOf(rects[2])).toEqual(rectDefault);
  await deselect(page);

  // Text: a text left empty is no text, so the size waits for one that is written; the next is plain.
  await page.keyboard.press("t");
  await next(page, "Text", "Size", "Heading");
  await page.mouse.click(560, 200);
  await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
  await page.keyboard.press("Escape");
  await deselect(page);
  await page.keyboard.press("t");
  expect(await shown(page, "Text", "Size")).toBe("Heading");
  await page.mouse.click(560, 280);
  await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
  await page.keyboard.type("Big");
  await page.keyboard.press("Escape");
  await deselect(page);
  await page.keyboard.press("t");
  await page.mouse.click(560, 360);
  await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
  await page.keyboard.type("Plain");
  await page.keyboard.press("Escape");
  const texts = await ofType(page, "text");
  expect(texts.map((e) => e.fontSize)).toEqual([20, 28, 20]);
  expect(styleOf(texts[2])).toEqual(textDefault);
  await deselect(page);

  // A library shape: red for the next star, the default ink for the one after.
  const picker = page.getByRole("dialog", { name: "Shapes" });
  await page.getByRole("button", { name: "More shapes" }).click();
  await picker.getByRole("group").getByRole("button", { name: "Star", exact: true }).first().click();
  await next(page, "Stroke colour", "Stroke colour", "Red");
  // Escape put the star down; nothing was made, so the choice waits for the star picked again.
  await page.getByRole("button", { name: "More shapes" }).click();
  await picker.getByRole("group").getByRole("button", { name: "Star", exact: true }).first().click();
  await drag(page, 800, 90, 100, 100);
  await page.keyboard.press("Escape");
  await deselect(page);
  await page.getByRole("button", { name: "More shapes" }).click();
  await picker.getByRole("group").getByRole("button", { name: "Star", exact: true }).first().click();
  await drag(page, 800, 260, 100, 100);
  await page.keyboard.press("Escape");
  const stars = await shape("star");
  expect(stars.map((e) => e.strokeColor)).toEqual(["#e03131", "#1b1d23"]);
  await deselect(page);

  // Duplicate, copy and paste, undo and redo keep each element as it was made.
  const before = styleOf((await ofType(page, "arrow"))[1]);
  await page.keyboard.press("v");
  await page.mouse.click(180, 200);
  await page.keyboard.press("Control+d");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+Shift+z");
  await deselect(page);
  arrows = await ofType(page, "arrow");
  expect(arrows.filter((e) => JSON.stringify(styleOf(e)) === JSON.stringify(before)).length).toBe(3);
  await page.keyboard.press("a");
  await drag(page, 100, 520);
  expect(styleOf((await ofType(page, "arrow")).at(-1)!)).toEqual(arrowDefault);
});

test("boards and pages each start from the defaults, and keep their own elements' styles", async ({ browser }) => {
  test.setTimeout(240_000);
  const { page } = await newSignedInPage(browser, "switching");
  await page.setViewportSize({ width: 1280, height: 860 });
  const first = await createBoard(page);
  const panel = page.getByRole("complementary", { name: "Properties" });

  // A restyled arrow, and an elbow chosen for a next arrow that is never drawn.
  await page.keyboard.press("a");
  await drag(page, 120, 120);
  await pick(panel, "Path", "Elbow");
  await pick(panel, "Stroke colour", "Red");
  await deselect(page);
  await page.keyboard.press("a");
  await next(page, "Arrow", "Path", "Elbow");
  await waitForSaved(page);
  const styled = styleOf((await ofType(page, "arrow"))[0]);

  // Another canvas page of the same board.
  await page.getByRole("button", { name: /^Page: / }).click();
  await addPage(page, "canvas");
  await page.keyboard.press("Escape");
  await expect(page.locator("canvas.interactive")).toBeVisible();
  // The page may still be starting when its canvas shows.
  await expect(async () => {
    await page.keyboard.press("a");
    await expect(page.getByRole("toolbar", { name: "Style of the next shape" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  expect(await shown(page, "Arrow", "Path")).toBe("Curved");
  await drag(page, 120, 220);
  const onPage = await ofType(page, "arrow");
  expect(onPage.map(path)).toEqual(["round"]);
  expect(onPage[0].strokeColor).toBe("#1b1d23");
  await deselect(page);

  // Another board.
  await createBoard(page);
  await page.keyboard.press("a");
  await drag(page, 120, 220);
  const other = await ofType(page, "arrow");
  expect([path(other[0]), other[0].strokeColor]).toEqual(["round", "#1b1d23"]);

  // Back on the first board, its arrow is as it was, and the next is the default.
  await page.goto(`/board?id=${first}`);
  await expect(page.locator("canvas.interactive")).toBeVisible();
  expect(styleOf((await ofType(page, "arrow"))[0])).toEqual(styled);
  await page.keyboard.press("a");
  await drag(page, 120, 320);
  expect((await ofType(page, "arrow")).map(path)).toEqual(["elbow", "round"]);
});

test("in a shared board, one person's styling never sets another's next shape", async ({ browser }) => {
  test.setTimeout(240_000);
  const owner = await newSignedInPage(browser, "collab-owner");
  const page = owner.page;
  await page.setViewportSize({ width: 1280, height: 860 });
  const sceneId = await createBoard(page);
  const panel = page.getByRole("complementary", { name: "Properties" });
  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("button", { name: "Create edit link" }).click();
  await page.keyboard.press("Escape");
  await deselect(page); // keys go to the board again
  const guestCtx = await browser.newContext();
  const guest = await guestCtx.newPage();
  await guest.setViewportSize({ width: 1280, height: 860 });
  await guest.goto(`/join#${await shareToken(sceneId, "editor")}`);
  await guest.getByLabel("Your name").fill("Robin");
  await guest.getByRole("button", { name: "Open board" }).click();
  await guest.waitForURL(/\/board\?id=/);
  await expect(guest.locator("canvas.interactive")).toBeVisible();
  await deselect(guest);
  const arrowsOn = async (p: Page) => (await localElements(p, sceneId)).filter((e) => e.type === "arrow").sort((a, b) => a.y - b.y);

  // The owner draws an arrow and makes it an elbow, in red.
  await page.keyboard.press("a");
  await drag(page, 120, 120);
  await pick(panel, "Path", "Elbow");
  await pick(panel, "Stroke colour", "Red");
  await deselect(page);
  await expect.poll(async () => (await arrowsOn(guest)).map((e) => [path(e), e.strokeColor])).toEqual([["elbow", "#e03131"]]);

  // The guest's next arrow is curved and plain; their own choice of straight lasts one arrow.
  await guest.keyboard.press("a");
  expect(await shown(guest, "Arrow", "Path")).toBe("Curved");
  await drag(guest, 120, 240);
  await deselect(guest);
  await guest.keyboard.press("a");
  await next(guest, "Arrow", "Path", "Straight");
  await drag(guest, 120, 360);
  await deselect(guest);
  await guest.keyboard.press("a");
  await drag(guest, 120, 480);
  await deselect(guest);
  await expect.poll(async () => (await arrowsOn(guest)).map(path)).toEqual(["elbow", "round", "sharp", "round"]);

  // None of that reaches the owner's next arrow; everyone's arrows arrive as they were made.
  await expect.poll(async () => (await arrowsOn(page)).map(path)).toEqual(["elbow", "round", "sharp", "round"]);
  await page.keyboard.press("a");
  await drag(page, 120, 600, 160, 40);
  await expect.poll(async () => (await arrowsOn(guest)).map(path)).toEqual(["elbow", "round", "sharp", "round", "round"]);
  await guestCtx.close();
});
