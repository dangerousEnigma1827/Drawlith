import { exportToBlob } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import { supabase } from "@/lib/supabase/client";
import { flattenRichBlocks } from "@/features/docs/rich-flatten";
import { isHiddenLayer } from "./hidden";

let lastSignature = new Map<string, string>();

export type SceneSnapshot = { elements: readonly ExcalidrawElement[]; appState: AppState; files: BinaryFiles };

/**
 * Renders a small WebP preview and stores it at "<sceneId>/thumbnail.webp". Skips if nothing
 * changed. Takes a snapshot rather than the live editor, which is already empty while unmounting.
 */
export async function uploadThumbnail(sceneId: string, scene: SceneSnapshot) {
  const elements = scene.elements.filter((e) => !e.isDeleted && !isHiddenLayer(e));
  const { appState } = scene;
  const signature = `${elements.length}:${elements.reduce((s, e) => s + e.version, 0)}:${appState.viewBackgroundColor}`;
  if (lastSignature.get(sceneId) === signature) return;
  const blob = elements.length
    ? await exportToBlob({
        elements: flattenRichBlocks(elements),
        files: scene.files,
        appState: { ...appState, exportBackground: true, exportWithDarkMode: false },
        mimeType: "image/webp",
        quality: 0.8,
        maxWidthOrHeight: 640,
      })
    : null;
  const path = `${sceneId}/thumbnail.webp`;
  if (!blob) {
    await supabase().storage.from("scenes").remove([path]);
  } else {
    const { error } = await supabase().storage.from("scenes").upload(path, blob, { upsert: true, contentType: "image/webp" });
    if (error) throw error;
  }
  lastSignature = new Map(lastSignature).set(sceneId, signature);
  // The home page may already be showing; tell it there is a fresh preview.
  window.dispatchEvent(new Event("drawlith:thumbnail"));
}
