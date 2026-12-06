import { exportToBlob } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { supabase } from "@/lib/supabase/client";

let lastSignature = new Map<string, string>();

/** Renders a small WebP preview and stores it at "<sceneId>/thumbnail.webp". Skips if nothing changed. */
export async function uploadThumbnail(sceneId: string, api: ExcalidrawImperativeAPI) {
  const elements = api.getSceneElements();
  const appState = api.getAppState();
  const signature = `${elements.length}:${elements.reduce((s, e) => s + e.version, 0)}:${appState.viewBackgroundColor}`;
  if (lastSignature.get(sceneId) === signature) return;
  const blob = elements.length
    ? await exportToBlob({
        elements,
        files: api.getFiles(),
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
}
