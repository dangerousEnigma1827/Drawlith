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

/** A deployed site's codes go through real email, which fake test addresses must never receive. */
const HOSTED = !SUPABASE_URL.includes("127.0.0.1");

/** Hosted only: a real code from the Auth admin API, for the email the send step was stubbed out of. */
async function hostedCode(email: string): Promise<string> {
  await admin().auth.admin.createUser({ email, email_confirm: true });
  const { data, error } = await admin().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  return data.properties.email_otp;
}

/** Signs in through the real one-time-code flow. */
export async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await enterCode(page, email);
  await expect(page.getByRole("heading", { name: "All boards" })).toBeVisible();
}

/** The sign-in form, from whatever login page is open. */
export async function enterCode(page: Page, email: string) {
  if (HOSTED) await page.route("**/auth/v1/otp*", (route) => route.fulfill({ json: {} }));
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByLabel("Code").fill(HOSTED ? await hostedCode(email) : await latestCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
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
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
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

/** Elements this browser has stored locally (IndexedDB) for a scene, excluding deletions. */
export async function localElementCount(page: Page, sceneId: string): Promise<number> {
  return (await localElements(page, sceneId)).length;
}

export type LocalElement = Record<string, unknown> & { id: string; type: string; x: number; y: number; width: number; height: number; containerId?: string | null };
/** The scene as this browser has stored it locally (IndexedDB), excluding deletions. */
export async function localElements(page: Page, sceneId: string): Promise<LocalElement[]> {
  return page.evaluate(async (id) => {
    const dbs = await indexedDB.databases();
    for (const info of dbs) {
      if (!info.name?.startsWith("drawlith:")) continue;
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open(info.name!);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      if (!db.objectStoreNames.contains("scenes")) continue;
      const scene = await new Promise<{ elements: (LocalElement & { isDeleted?: boolean })[] } | undefined>((res) => {
        const req = db.transaction("scenes").objectStore("scenes").get(id);
        req.onsuccess = () => res(req.result);
        req.onerror = () => res(undefined);
      });
      if (scene) return scene.elements.filter((e) => !e.isDeleted);
    }
    return [];
  }, sceneId);
}

export async function createBoard(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "New board" }).first().click();
  await page.waitForURL(/\/board\?id=/);
  await expect(page.locator("canvas.interactive")).toBeVisible();
  // A new board opens with its name ready to type; keep "Untitled" and go back to the board.
  const name = page.getByRole("textbox", { name: "Board name" });
  await name.waitFor({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(name).toHaveCount(0);
  return sceneIdFrom(page);
}

export async function shareToken(sceneId: string, role: "viewer" | "editor") {
  const { data, error } = await admin().from("share_links").select("token").eq("scene_id", sceneId).eq("role", role).single();
  if (error) throw error;
  return data.token as string;
}

/**
 * Adds a page from the open Pages panel. A new page is named first (its name field opens,
 * selected); Enter keeps the suggested name and opens the page.
 */
export async function addPage(page: Page, kind: "document" | "canvas") {
  await page.getByRole("button", { name: `New ${kind}` }).click();
  const name = page.getByRole("textbox", { name: "Page name" });
  await expect(name).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL(/&page=/);
}

/** Pastes elements around a point of the board, keeping their places relative to each other. */
export async function pasteElements(page: Page, elements: Record<string, unknown>[], at: [number, number] = [560, 380], files: Record<string, unknown> = {}) {
  await page.mouse.move(...at);
  await page.evaluate(
    ([els, f]) => {
      const data = new DataTransfer();
      data.setData("text/plain", JSON.stringify({ type: "excalidraw/clipboard", elements: els, files: f }));
      document.querySelector("canvas.interactive")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    },
    [elements, files] as const,
  );
}
