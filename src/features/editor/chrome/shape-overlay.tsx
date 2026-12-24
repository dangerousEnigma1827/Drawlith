"use client";

import { CaptureUpdateAction, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useState } from "react";
import { previewPath, shapeElements, type ShapeDef } from "../shapes";

type Drag = { x0: number; y0: number; x1: number; y1: number; keep: boolean };

/** Client rectangle of a drag; Shift keeps the shape's usual proportions. */
function rectOf(d: Drag, def: ShapeDef) {
  let w = Math.abs(d.x1 - d.x0);
  let h = Math.abs(d.y1 - d.y0);
  if (d.keep) {
    const ratio = def.size[1] / def.size[0];
    if (h / w > ratio) w = h / ratio;
    else h = w * ratio;
  }
  return { x: d.x1 < d.x0 ? d.x0 - w : d.x0, y: d.y1 < d.y0 ? d.y0 - h : d.y0, w, h };
}

/**
 * Drawing a library shape: drag over the board for its size (Shift keeps its proportions), or click
 * for its usual size. The outline follows the pointer as you drag; the shape lands as one undo step.
 */
export function ShapeOverlay({ def, api, onPlaced, onDone }: { def: ShapeDef; api: ExcalidrawImperativeAPI; onPlaced(): void; onDone(): void }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const st = api.getAppState();
  const zoom = st.zoom.value;

  const place = (d: Drag) => {
    const s = api.getAppState();
    const r = rectOf(d, def);
    let x: number, y: number, w: number, h: number;
    if (r.w < 6 && r.h < 6) {
      const c = viewportCoordsToSceneCoords({ clientX: d.x0, clientY: d.y0 }, s);
      [w, h] = def.size;
      [x, y] = [c.x - w / 2, c.y - h / 2];
    } else {
      const a = viewportCoordsToSceneCoords({ clientX: r.x, clientY: r.y }, s);
      [x, y, w, h] = [a.x, a.y, r.w / s.zoom.value, r.h / s.zoom.value];
    }
    const added = shapeElements(def, x, y, w, h, s);
    const group = added[0].groupIds[0];
    api.updateScene({
      elements: [...api.getSceneElementsIncludingDeleted(), ...added],
      appState: {
        selectedElementIds: Object.fromEntries(added.map((e) => [e.id, true])),
        selectedGroupIds: group ? { [group]: true } : {},
      } as never,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    onPlaced();
    // "Keep tool after drawing" keeps the shape in hand.
    if (!s.activeTool.locked) onDone();
  };

  const r = drag && rectOf(drag, def);
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 z-[4] cursor-crosshair touch-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, keep: e.shiftKey });
      }}
      onPointerMove={(e) => drag && setDrag({ ...drag, x1: e.clientX, y1: e.clientY, keep: e.shiftKey })}
      onPointerUp={(e) => {
        if (!drag) return;
        setDrag(null);
        place({ ...drag, x1: e.clientX, y1: e.clientY, keep: e.shiftKey });
      }}
      onPointerCancel={() => setDrag(null)}
      // Zooming and scrolling still reach the board.
      onWheel={(e) => e.currentTarget.parentElement?.querySelector("canvas.interactive")?.dispatchEvent(new WheelEvent("wheel", e.nativeEvent))}
    >
      {r && r.w > 2 && r.h > 2 && (
        <svg className="pointer-events-none fixed overflow-visible" style={{ left: r.x, top: r.y, width: r.w, height: r.h }}>
          <path
            d={previewPath(def, r.w, r.h)}
            fill="none"
            stroke="var(--cobalt)"
            strokeWidth={Math.max(1.5, st.currentItemStrokeWidth * zoom)}
            strokeLinejoin="round"
            strokeDasharray="6 4"
          />
        </svg>
      )}
    </div>
  );
}
