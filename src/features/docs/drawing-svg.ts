import type { DrawingData } from "./drawing-source";
import { flattenRichBlocks } from "./rich-flatten";

/** A canvas, or one frame of it, as a picture. Null when there is nothing to show, or the frame is gone. */
export async function drawingSvg({ elements, files, appState }: DrawingData, frameId: string | null) {
  const frame = frameId ? elements.find((e) => e.id === frameId) : undefined;
  if (!elements.length || (frameId && !frame)) return null;
  const [{ exportToSvg }, { installEffects }] = await Promise.all([import("@excalidraw/excalidraw"), import("@/features/editor/draw-effects")]);
  installEffects();
  return exportToSvg({
    elements: flattenRichBlocks(elements as never),
    files: Object.fromEntries(files.map((f) => [f.id, f])),
    appState: { viewBackgroundColor: (appState.viewBackgroundColor as string) ?? "#ffffff", exportBackground: false, exportWithDarkMode: false },
    // A frame is shown as its own page, without its outline or name.
    ...(frame ? { exportingFrame: frame as never, exportPadding: 0 } : { exportPadding: 24 }),
  });
}
