import { exportToBlob, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import { flattenRichBlocks } from "@/features/docs/rich-flatten";
import { forgetThumb, idle } from "@/features/scenes/thumbnails";
import { SceneFiles } from "@/features/sync/files";
import { byIndex, wins, type SyncElement } from "@/features/sync/merge";
import { supabaseTransport } from "@/features/sync/supabase-transport";
import { kv, localUser, sceneStore } from "@/lib/local/db";
import { supabase } from "@/lib/supabase/client";
import { asShown, paperOf } from "./dark-canvas";
import { isHiddenLayer } from "./hidden";

export type SceneSnapshot = { elements: readonly ExcalidrawElement[]; appState: Pick<AppState, "viewBackgroundColor">; files: BinaryFiles };

/** One picture for each theme, beside the board's images in storage. */
const FILES = [
  { name: "thumbnail.webp", dark: false },
  { name: "thumbnail-dark.webp", dark: true },
];

/** The board as it looks in a theme: its own background and colours, the theme's default paper and ink. */
function picture({ elements, appState, files }: SceneSnapshot, dark: boolean) {
  const background = appState.viewBackgroundColor;
  return exportToBlob({
    elements: asShown(flattenRichBlocks(elements), background, dark) as ExcalidrawElement[],
    files,
    appState: { ...appState, viewBackgroundColor: paperOf(background, dark), exportBackground: true, exportWithDarkMode: false },
    mimeType: "image/webp",
    quality: 0.8,
    maxWidthOrHeight: 640,
  });
}

const store = () => supabase().storage.from("scenes");
async function upload(sceneId: string, name: string, blob: Blob) {
  const { error } = await store().upload(`${sceneId}/${name}`, blob, { upsert: true, contentType: "image/webp" });
  if (error) throw error;
}
// The home page may already be showing; tell it there is a fresh preview.
async function announce(sceneId: string) {
  await forgetThumb(sceneId);
  window.dispatchEvent(new CustomEvent("drawlith:thumbnail", { detail: sceneId }));
}

/** What was last sent from here, by file. Kept on this device, so opening a board to look at it sends nothing. */
type Sent = Record<string, string>;

let queue: Promise<unknown> = Promise.resolve();
/**
 * Renders small previews and stores them with the board. Skips what didn't change, and goes one at a time.
 * Takes a snapshot rather than the live editor, which is already empty while unmounting.
 */
export function uploadThumbnail(sceneId: string, scene: SceneSnapshot): Promise<void> {
  const elements = scene.elements.filter((e) => !e.isDeleted && !isHiddenLayer(e));
  const signature = `2:${elements.length}:${elements.reduce((s, e) => s + e.version, 0)}:${scene.appState.viewBackgroundColor}`;
  const user = localUser();
  const job = async () => {
    const key = `thumbnail:${sceneId}`;
    const sent: Sent = (await kv.get<Sent>(key)) ?? {};
    const due = FILES.filter((f) => sent[f.name] !== signature);
    if (!due.length) return;
    if (!elements.length) await store().remove(FILES.map((f) => `${sceneId}/${f.name}`));
    for (const { name, dark } of due) {
      // Drawing it takes the page's own time: wait for some to spare.
      await idle();
      // Someone else signed in meanwhile: it isn't theirs to send.
      if (localUser() !== user) return;
      if (elements.length) await upload(sceneId, name, await picture({ ...scene, elements }, dark));
      sent[name] = signature;
      await kv.set(key, sent);
    }
    await announce(sceneId);
  };
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
}

/**
 * Makes the dark preview of a board that has only the light one, without opening it: from this device's copy and
 * what the server has on top of it. Resolves to false when its pictures aren't here; opening the board makes it then.
 */
export async function addDarkThumbnail(sceneId: string, userId: string): Promise<boolean> {
  const local = await sceneStore.load(sceneId);
  const server = supabaseTransport(userId);
  const byId = new Map<string, SyncElement>(local?.elements.map((e) => [e.id, e]));
  const limit = 1000;
  const pull = async () => {
    let after = { seq: local?.cursor ?? 0, id: "" };
    for (;;) {
      const { elements, seqs } = await server.pull(sceneId, after, limit);
      for (const e of elements) {
        const here = byId.get(e.id);
        if (!here || wins(e, here)) byId.set(e.id, e);
      }
      if (elements.length < limit) return;
      after = { seq: seqs[seqs.length - 1], id: elements[elements.length - 1].id };
    }
  };
  const [settings] = await Promise.all([server.settings(sceneId), pull()]);
  const elements = restoreElements([...byId.values()].sort(byIndex) as never, null).filter((e) => !e.isDeleted && !isHiddenLayer(e));
  if (!elements.length) return false;
  const images = [...new Set(elements.flatMap((e) => (e.type === "image" && e.fileId ? [e.fileId as string] : [])))];
  const files = await new SceneFiles(sceneId, false).load(images, { deviceOnly: true });
  if (files.length < images.length) return false;
  const background = String(settings?.viewBackgroundColor ?? local?.appState.viewBackgroundColor ?? "#ffffff");
  const scene = { elements, appState: { viewBackgroundColor: background }, files: Object.fromEntries(files.map((f) => [f.id, f])) };
  await upload(sceneId, "thumbnail-dark.webp", await picture(scene, true));
  await announce(sceneId);
  return true;
}
