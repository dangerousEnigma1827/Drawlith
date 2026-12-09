import { expect, test } from "@playwright/test";
import { admin, enterCode, localElements, sceneIdFrom, serverElements, uniqueEmail } from "./helpers";

test("a visitor draws on the landing page, keeps it as a guest board, and signs in to save it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Draw it out, together." })).toBeVisible();

  // Draw on the demo sheet; the stroke comes along.
  const sheet = page.getByRole("img", { name: /A board called Launch plan/ });
  const box = (await sheet.boundingBox())!;
  await page.mouse.move(box.x + 80, box.y + box.height - 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + box.height - 160, { steps: 6 });
  await page.mouse.move(box.x + 240, box.y + box.height - 110, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByText("Your sketch comes with you.")).toBeVisible();

  await page.getByRole("button", { name: "Start drawing" }).click();
  await page.waitForURL(/\/board\?id=/);
  await expect(page.locator("canvas.interactive")).toBeVisible();
  const id = sceneIdFrom(page);
  await expect.poll(async () => (await localElements(page, id)).map((e) => e.type)).toEqual(["freedraw"]);
  // A guest's board stays on this device until they sign in.
  await expect(page.getByRole("status").filter({ hasText: "Saved on this device" })).toBeVisible();
  expect(await serverElements(id)).toHaveLength(0);

  // Coming back to the front page offers the same board.
  await page.goto("/");
  await page.getByRole("button", { name: "Continue drawing" }).click();
  await page.waitForURL(`**/board?id=${id}`);
  await expect(page.locator("canvas.interactive")).toBeVisible();

  // Signing in moves it into the account, back on the same board, and it syncs.
  const email = uniqueEmail("landing");
  await page.getByRole("link", { name: "Sign in to save" }).click();
  await expect(page.getByText("What you drew on this device comes with you.")).toBeVisible();
  await enterCode(page, email);
  await page.waitForURL(`**/board?id=${id}`);
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await serverElements(id)).map((r) => (r.data as { type: string }).type)).toEqual(["freedraw"]);
  const { data: scene } = await admin().from("scenes").select("owner_id").eq("id", id).single();
  const { data: users } = await admin().auth.admin.listUsers({ perPage: 1000 });
  expect(scene?.owner_id).toBe(users.users.find((u) => u.email === email)?.id);

  // Signed in, the front page is your boards, with this one on it.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "All boards" })).toBeVisible();
});
