import { exportToCanvas } from "@excalidraw/excalidraw";
import type { ExcalidrawFrameLikeElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { flattenRichBlocks } from "@/features/docs/rich-flatten";
import { slidesOf } from "./frames";

/** Longest page side in pixels. High enough to print sharply at A3. */
const MAX_SIDE = 4000;

/**
 * One page per frame, in the order Present shows them (or only the `chosen` frames), or the whole board on one page when there are no frames.
 * shortcut: pages are rasterised (exact rendering incl. hand-drawn fonts) rather than vector,
 * because svg2pdf cannot embed Excalidraw's WOFF2 fonts. Switch to vector if that changes.
 */
export async function exportPdf(api: ExcalidrawImperativeAPI, name: string, chosen?: ReadonlySet<string>) {
  const { jsPDF } = await import("jspdf");
  const elements = flattenRichBlocks(api.getSceneElements());
  if (!elements.length) return;
  const appState = { ...api.getAppState(), exportBackground: true, exportWithDarkMode: false };
  const files = api.getFiles();
  const frames = slidesOf(elements).filter((f) => !chosen?.size || chosen.has(f.id));
  const targets: (ExcalidrawFrameLikeElement | null)[] = frames.length ? frames : [null];

  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const frame of targets) {
    const canvas = await exportToCanvas({
      elements,
      appState,
      files,
      exportingFrame: frame,
      exportPadding: frame ? 0 : 24,
      getDimensions: (w: number, h: number) => {
        const scale = Math.min(3, MAX_SIDE / Math.max(w, h));
        return { width: Math.round(w * scale), height: Math.round(h * scale), scale };
      },
    });
    // Page size follows the content's aspect ratio, in points at 96 dpi of the unscaled size.
    const ratio = canvas.width / canvas.height;
    const pageW = ratio >= 1 ? 842 : 842 * ratio;
    const pageH = ratio >= 1 ? 842 / ratio : 842;
    const orientation = ratio >= 1 ? "landscape" : "portrait";
    if (!pdf) pdf = new jsPDF({ orientation, unit: "pt", format: [pageW, pageH], compress: true });
    else pdf.addPage([pageW, pageH], orientation);
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, pageW, pageH, undefined, "FAST");
  }
  pdf?.save(`${name || "board"}.pdf`);
}
