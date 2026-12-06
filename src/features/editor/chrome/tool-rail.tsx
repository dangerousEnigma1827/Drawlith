"use client";

import type { PressEvent } from "react-aria-components";
import type { IconName } from "@/ui/icons";
import { IconButton } from "@/ui/button";

type Tool = { type: string; icon: IconName; label: string; key: string };

const DRAWING: (Tool | "|")[] = [
  { type: "selection", icon: "select", label: "Select", key: "V" },
  { type: "hand", icon: "hand", label: "Pan", key: "H" },
  "|",
  { type: "rectangle", icon: "rectangle", label: "Rectangle", key: "R" },
  { type: "diamond", icon: "diamond", label: "Diamond", key: "D" },
  { type: "ellipse", icon: "ellipse", label: "Ellipse", key: "O" },
  { type: "arrow", icon: "arrow", label: "Arrow", key: "A" },
  { type: "line", icon: "line", label: "Line", key: "L" },
  { type: "freedraw", icon: "draw", label: "Draw", key: "P" },
  { type: "text", icon: "text", label: "Text", key: "T" },
  { type: "sticky", icon: "sticky", label: "Sticky note", key: "N" },
  { type: "frame", icon: "frame", label: "Frame", key: "F" },
  { type: "image", icon: "image", label: "Image", key: "9" },
  "|",
  { type: "eraser", icon: "eraser", label: "Eraser", key: "E" },
  { type: "laser", icon: "laser", label: "Laser pointer", key: "K" },
];

const VIEWING: Tool[] = [
  { type: "hand", icon: "hand", label: "Pan", key: "H" },
  { type: "laser", icon: "laser", label: "Laser pointer", key: "K" },
];

/** The tool rail: down the left edge on wide screens, along the bottom on narrow ones. */
export function ToolRail({
  tool,
  locked,
  canEdit,
  narrow,
  penDetected,
  penMode,
  onTool,
  onLock,
  onPenMode,
}: {
  tool: string;
  locked: boolean;
  canEdit: boolean;
  narrow: boolean;
  penDetected: boolean;
  penMode: boolean;
  onTool(type: string, e: PressEvent): void;
  onLock(e: PressEvent): void;
  onPenMode(e: PressEvent): void;
}) {
  const tip = narrow ? "top" : "right";
  const tools = canEdit ? DRAWING : VIEWING;
  return (
    <nav
      aria-label="Tools"
      className={
        narrow
          ? "flex items-center gap-0.5 overflow-x-auto border-t border-rule bg-bed px-2 py-1.5 [scrollbar-width:none]"
          : "flex flex-col items-center gap-0.5 overflow-y-auto border-r border-rule bg-bed px-1.5 py-2 [scrollbar-width:none]"
      }
    >
      {tools.map((t, i) =>
        t === "|" ? (
          <span key={i} aria-hidden="true" className={narrow ? "mx-1 h-5 w-px shrink-0 bg-rule" : "my-1.5 h-px w-5 shrink-0 bg-rule"} />
        ) : (
          <IconButton
            key={t.type}
            icon={t.icon}
            label={t.label}
            shortcut={t.key}
            tooltip={tip}
            size={36}
            on={tool === t.type}
            onPress={(e) => onTool(t.type, e)}
          />
        ),
      )}
      {canEdit && (
        <div className={narrow ? "ml-auto flex shrink-0 gap-0.5 pl-2" : "mt-auto flex flex-col gap-0.5 pt-2"}>
          {penDetected && (
            <IconButton icon="pen" label={penMode ? "Pen only: on" : "Pen only: off"} tooltip={tip} size={36} on={penMode} onPress={onPenMode} />
          )}
          <IconButton
            icon={locked ? "lock" : "unlock"}
            label={locked ? "Keep tool after drawing: on" : "Keep tool after drawing: off"}
            shortcut="Q"
            tooltip={tip}
            size={36}
            on={locked}
            onPress={onLock}
          />
        </div>
      )}
    </nav>
  );
}
