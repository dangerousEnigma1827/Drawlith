import { expect, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const MAILPIT = "http://127.0.0.1:54324";

/** Service-role client for assertions against what actually reached the server. */
export function admin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for e2e tests (see .env.example)");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false } });
}

async function latestCode(email: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const list = (await res.json()) as { messages?: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string; HTML: string };
      const code = (msg.Text || msg.HTML).match(/\b(\d{6})\b/)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No sign-in code arrived for ${email}`);
}

export function uniqueEmail(tag: string) {
  return `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;
}

/** Signs in through the real one-time-code flow. */
export async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByLabel("Code").fill(await latestCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "All boards" })).toBeVisible();
}

export async function newSignedInPage(browser: Browser, tag: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = uniqueEmail(tag);
  await signIn(page, email);
  return { context, page, email };
}

/** Draws a rectangle by dragging on the canvas. */
export async function drawRectangle(page: Page, x: number, y: number, w = 120, h = 80) {
  await page.getByTitle(/^Rectangle/).click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + w / 2, y + h / 2, { steps: 4 });
  await page.mouse.move(x + w, y + h, { steps: 4 });
  await page.mouse.up();
}

export async function waitForSaved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 20_000 });
}

export function sceneIdFrom(page: Page) {
  const id = new URL(page.url()).searchParams.get("id");
  if (!id) throw new Error(`Not on a board: ${page.url()}`);
  return id;
}

export async function serverElements(sceneId: string) {
  const { data, error } = await admin().from("scene_elements").select("element_id, is_deleted, data").eq("scene_id", sceneId);
  if (error) throw error;
  return (data ?? []).filter((r) => !r.is_deleted);
}
