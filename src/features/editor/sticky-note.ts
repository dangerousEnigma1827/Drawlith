import { CaptureUpdateAction, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

const SIZE = 200;

/** A sticky note is a solid yellow rectangle with a bound, centred text label. */
export function insertStickyNote(api: ExcalidrawImperativeAPI) {
  const { scrollX, scrollY, zoom, width, height } = api.getAppState();
  const x = width / 2 / zoom.value - scrollX - SIZE / 2 + (Math.random() - 0.5) * 24;
  const y = height / 2 / zoom.value - scrollY - SIZE / 2 + (Math.random() - 0.5) * 24;
  const created = convertToExcalidrawElements([
    {
      type: "rectangle",
      x,
      y,
      width: SIZE,
      height: SIZE,
      backgroundColor: "#ffec99",
      strokeColor: "#e0b400",
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 0,
      roundness: { type: 3 },
      label: { text: " ", fontSize: 20, textAlign: "center", verticalAlign: "middle", strokeColor: "#1e1e1e" },
    },
  ]);
  const note = created[0];
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...created],
    appState: { selectedElementIds: { [note.id]: true } } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}
