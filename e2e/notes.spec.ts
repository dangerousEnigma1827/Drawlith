import { expect, test } from "@playwright/test";
import { createBoard, drawRectangle, newSignedInPage, serverElements, waitForSaved } from "./helpers";

type El = { type: string; text?: string; containerId?: string | null; backgroundColor: string; customData?: Record<string, unknown> };
const els = async (id: string) => (await serverElements(id)).map((r) => r.data as unknown as El);

test("text boxes, notes, list shortcuts, templates and the outline", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "notes");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const id = await createBoard(page);
  await expect(page.getByText("Some controls didn't start")).toHaveCount(0);

  // B: a text box, already being typed in; "- " becomes a bullet and Enter continues the list.
  await page.locator("canvas.interactive").click({ position: { x: 50, y: 300 } });
  await page.keyboard.press("b");
  await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
  await page.keyboard.type("Groceries");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- milk");
  await page.keyboard.press("Enter");
  await page.keyboard.type("bread");
  await page.keyboard.press("Escape");

  // N: a note, typed on straight away.
  await page.keyboard.press("n");
  await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
  await page.keyboard.type("Call Sam");
  await page.keyboard.press("Escape");
  await waitForSaved(page);

  let all = await els(id);
  const box = all.find((e) => e.customData?.drawlithTextBox);
  expect(box).toBeTruthy();
  expect(all.find((e) => e.type === "text" && e.text?.startsWith("Groceries"))?.text).toBe("Groceries\n• milk\n• bread");
  const sheet = all.find((e) => e.customData?.drawlithNote === "note");
  expect(sheet).toBeTruthy();
  expect(all.some((e) => e.type === "text" && e.text === "Call Sam")).toBe(true);

  // A fill picked for one shape does not carry over to the next.
  await drawRectangle(page, 700, 420);
  await page.getByRole("button", { name: "Fill" }).first().click();
  await page.getByRole("button", { name: "Blue, pale" }).last().click();
  await page.keyboard.press("Escape");
  await drawRectangle(page, 900, 420);
  await waitForSaved(page);
  all = await els(id);
  const rects = all.filter((e) => e.type === "rectangle" && !e.customData);
  expect(rects.map((r) => r.backgroundColor).sort()).toEqual(["#d0ebff", "transparent"].sort());

  // A template from the board menu, then the outline lists what is written.
  await page.getByRole("button", { name: "Board menu" }).click();
  await page.getByRole("menuitem", { name: "Templates…" }).click();
  await page.getByRole("button", { name: /Cornell notes/ }).click();
  await page.getByRole("button", { name: "Outline", exact: true }).click();
  const outline = page.getByRole("complementary", { name: "Outline" });
  await expect(outline.getByRole("button", { name: "Cornell notes" })).toBeVisible();
  await expect(outline.getByRole("button", { name: /Note: Call Sam/ })).toBeVisible();
  await outline.getByRole("textbox", { name: "Filter the outline" }).fill("milk");
  await expect(outline.getByRole("button", { name: /Text box: Groceries/ })).toBeVisible();
  await expect(outline.getByRole("button", { name: /Note: Call Sam/ })).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("mind-map arrows are bound to the idea and its branches", async ({ browser }) => {
  const { page } = await newSignedInPage(browser, "mindmap");
  const id = await createBoard(page);
  await page.getByRole("button", { name: "Board menu" }).click();
  await page.getByRole("menuitem", { name: "Templates…" }).click();
  await page.getByRole("button", { name: /Mind map/ }).click();
  await waitForSaved(page);
  type Bound = El & { id: string; startBinding?: { elementId: string } | null; endBinding?: { elementId: string } | null; boundElements?: { id: string }[] | null };
  const all = (await serverElements(id)).map((r) => r.data as unknown as Bound);
  const arrows = all.filter((e) => e.type === "arrow");
  expect(arrows).toHaveLength(4);
  for (const a of arrows) {
    const ends = [a.startBinding?.elementId, a.endBinding?.elementId];
    expect(ends.every(Boolean)).toBe(true);
    for (const end of ends) expect(all.find((e) => e.id === end)?.boundElements?.some((b) => b.id === a.id)).toBe(true);
  }
});
