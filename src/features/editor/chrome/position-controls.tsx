"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useState } from "react";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";
import type { Caps } from "../capabilities";
import { geometryOf, LOCKED } from "../geometry";
import { NumberField, Section, type Run } from "./panel-parts";

function Dial({ angle }: { angle: number }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 10V4.5" stroke="var(--cobalt)" strokeWidth="2.2" transform={`rotate(${angle} 10 10)`} />
    </svg>
  );
}

/** Exact size, place and angle of the selection: the fields it has. What is locked shows them, and why they are still. */
export function PositionControls({ selected, all, caps, run }: { selected: readonly ExcalidrawElement[]; all: readonly ExcalidrawElement[]; caps: Caps; run: Run }) {
  const [keep, setKeep] = useState<boolean | null>(null);
  const g = geometryOf(selected, all);
  if (!g) return null;
  const open = (reason: string | undefined) => !reason || reason === LOCKED;
  const width = caps.can("w") && open(g.width);
  const height = caps.can("h") && open(g.height);
  const proportions = caps.can("ratio") && width && height;
  const ratio = proportions && (keep ?? g.image);
  const angle = caps.can("angle") && open(g.rotate);
  const place = open(g.move);
  if (!width && !height && !angle && !place) return null;
  const move = (axis: "x" | "y") => (value: number, done: boolean) => run("drawlith:move", { axis, value, done });
  const size = (side: "w" | "h") => (value: number, done: boolean) => run("drawlith:size", { side, value, ratio, done });
  return (
    <Section title="Size and position">
      <div className="grid grid-cols-2 gap-2">
        {width && <NumberField label="Width" mark="W" min={1} value={g.w} disabled={g.width} onChange={size("w")} />}
        {height && <NumberField label="Height" mark="H" min={1} value={g.h} disabled={g.height} onChange={size("h")} />}
        {place && <NumberField label="X, from the left" mark="X" value={g.x} disabled={g.move} onChange={move("x")} />}
        {place && <NumberField label="Y, from the top" mark="Y" value={g.y} disabled={g.move} onChange={move("y")} />}
        {angle && <NumberField label="Angle" mark={<Dial angle={g.angle ?? 0} />} unit="°" value={g.angle} disabled={g.rotate} onChange={(value, done) => run("drawlith:rotate", { value, done })} />}
        {proportions && <TooltipTrigger delay={350} closeDelay={0}>
          <AriaButton
            aria-pressed={ratio}
            isDisabled={g.locked}
            onPress={() => setKeep(!ratio)}
            className={`flex h-9 items-center justify-center gap-2 rounded-[8px] text-[13px] font-medium data-[disabled]:opacity-40 ${
              ratio ? "bg-cobalt-soft text-cobalt" : "bg-paper-2 data-[hovered]:bg-paper-3"
            }`}
          >
            <Icon name="link" size={16} />
            Keep ratio
          </AriaButton>
          <Tip placement="top" title="Keep ratio" hint="Changing the width changes the height with it, and the other way round." />
        </TooltipTrigger>}
      </div>
    </Section>
  );
}
