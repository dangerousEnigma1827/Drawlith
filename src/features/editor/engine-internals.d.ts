import type { ElementsMap, ExcalidrawElement, ExcalidrawFrameLikeElement, ExcalidrawTextElement, NonDeletedSceneElementsMap } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";

type Handle = "n" | "s" | "w" | "e" | "nw" | "ne" | "sw" | "se";

declare module "@excalidraw/excalidraw" {
  /** The engine's own helpers, exported by scripts/patch-excalidraw.mjs. They change elements in place. */
  export const drawlithEngine: {
    Fonts: {
      register(
        family: string,
        metadata: { metrics: { unitsPerEm: number; ascender: number; descender: number; lineHeight: number } },
        ...faces: { uri: string; descriptors: { unicodeRange: string } }[]
      ): unknown;
    };
    resizeSingleElement(
      width: number,
      height: number,
      latest: ExcalidrawElement,
      original: ExcalidrawElement,
      map: ElementsMap,
      originals: ElementsMap,
      handle: Handle,
      options?: { shouldInformMutation?: boolean; shouldMaintainAspectRatio?: boolean; shouldResizeFromCenter?: boolean },
    ): void;
    resizeMultipleElements(
      selected: readonly ExcalidrawElement[],
      map: NonDeletedSceneElementsMap,
      handle: Handle,
      scene: unknown,
      originals: ElementsMap,
      options?: { shouldMaintainAspectRatio?: boolean; nextWidth?: number; nextHeight?: number },
    ): void;
    updateBoundElements(changed: ExcalidrawElement, map: ElementsMap, options?: { simultaneouslyUpdated?: readonly ExcalidrawElement[]; newSize?: { width: number; height: number } }): void;
    redrawTextBoundingBox(text: ExcalidrawTextElement, container: ExcalidrawElement | null, map: ElementsMap, inform?: boolean): void;
    updateFrameMembershipOfSelectedElements<T extends readonly ExcalidrawElement[]>(all: T, appState: AppState, app: unknown): T;
    getElementsInResizingFrame(all: readonly ExcalidrawElement[], frame: ExcalidrawFrameLikeElement, appState: AppState, map: ElementsMap): ExcalidrawElement[];
    replaceAllElementsInFrame(all: readonly ExcalidrawElement[], next: readonly ExcalidrawElement[], frame: ExcalidrawFrameLikeElement, app: unknown): ExcalidrawElement[];
  };
}
