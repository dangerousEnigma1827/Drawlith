"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useState } from "react";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { geometryOf } from "../geometry";
import { NumberField, type Run } from "./panel-parts";

const OPEN_KEY = "drawlith:position-open";

function Dial({ angle }: { angle: number }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 10V4.5" stroke="var(--cobalt)" strokeWidth="2.2" transform={`rotate(${angle} 10 10)`} />
    </svg>
  );
}

/** Exact place, size and angle of the selection. Folded away until you want it; it stays as you leave it. */
export function PositionControls({ selected, all, run }: { selected: readonly ExcalidrawElement[]; all: readonly ExcalidrawElement[]; run: Run }) {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === "on");
  const [keep, setKeep] = useState<boolean | null>(null);
  const g = geometryOf(selected, all);
  if (!g) return null;
  const ratio = keep ?? g.image;
  const move = (axis: "x" | "y") => (value: number, done: boolean) => run("drawlith:move", { axis, value, done });
  const size = (side: "w" | "h") => (value: number, done: boolean) => run("drawlith:size", { side, value, ratio, done });
  return (
    <section>
      <h3>
        <AriaButton
          aria-expanded={open}
          onPress={() => {
            localStorage.setItem(OPEN_KEY, open ? "off" : "on");
            setOpen(!open);
          }}
          className="-mx-2 flex h-8 w-[calc(100%+16px)] items-center justify-between rounded-[7px] px-2 text-[13px] font-semibold outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2"
        >
          Position and size
          <Icon name="down" size={16} className={`text-muted ${open ? "rotate-180" : ""}`} />
        </AriaButton>
      </h3>
      {open && (
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <NumberField label="X, from the left" mark="X" value={g.x} disabled={g.move} onChange={move("x")} />
          <NumberField label="Y, from the top" mark="Y" value={g.y} disabled={g.move} onChange={move("y")} />
          <NumberField label="Width" mark="W" min={1} value={g.w} disabled={g.width} onChange={size("w")} />
          <NumberField label="Height" mark="H" min={1} value={g.h} disabled={g.height} onChange={size("h")} />
          <NumberField label="Angle" mark={<Dial angle={g.angle ?? 0} />} unit="°" value={g.angle} disabled={g.rotate} onChange={(value, done) => run("drawlith:rotate", { value, done })} />
          <TooltipTrigger delay={350} closeDelay={0}>
            <AriaButton
              aria-pressed={ratio}
              isDisabled={!!(g.width && g.height)}
              onPress={() => setKeep(!ratio)}
              className={`flex h-9 items-center justify-center gap-2 rounded-[8px] text-[13px] font-medium outline-none data-[disabled]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt ${
                ratio ? "bg-cobalt-soft text-cobalt shadow-[0_0_0_1.5px_var(--cobalt)]" : "bg-paper-2 data-[hovered]:bg-paper-3"
              }`}
            >
              <Icon name="link" size={16} />
              Keep ratio
            </AriaButton>
            <Tip placement="top" title="Keep ratio" hint="Changing the width changes the height with it, and the other way round." />
          </TooltipTrigger>
        </div>
      )}
    </section>
  );
}
