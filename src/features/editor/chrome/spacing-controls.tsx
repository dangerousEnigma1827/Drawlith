"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useSyncExternalStore } from "react";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { gapOf, rowsOf, type Axis, type Box } from "../arrange";
import type { ViewStore } from "../editor-ui";
import { unitsOf } from "../geometry";
import { NumberField, Section, type Run } from "./panel-parts";

/** The exact space between the selected items, and one button that lines them all up. */
export function SpacingControls({ selected, editingGroup, run }: { selected: readonly ExcalidrawElement[]; editingGroup: string | null; run: Run }) {
  const units = unitsOf(selected, editingGroup);
  if (units.length < 2) return null;
  const locked = selected.some((e) => e.locked);
  const field = (axis: Axis, label: string, icon: "gapX" | "gapY", none: string) => {
    const gap = gapOf(units, axis);
    return (
      <NumberField
        label={label}
        mark={<Icon name={icon} size={18} />}
        unit="px"
        value={gap}
        disabled={locked ? "Something here is locked. Unlock it to move it." : gap === undefined ? none : undefined}
        onChange={(value, done) => run("drawlith:gap", { axis, value, done })}
        onFocus={() => run("drawlith:showGaps", axis)}
        onBlur={() => run("drawlith:showGaps", null)}
      />
    );
  };
  return (
    <Section title="Spacing">
      <div className="grid grid-cols-2 gap-2">
        {field("x", "Space across", "gapX", "Nothing here is side by side.")}
        {field("y", "Space down", "gapY", "Nothing here is one above the other.")}
        {units.length > 2 && (
          <TooltipTrigger delay={350} closeDelay={0}>
            <AriaButton
              isDisabled={locked}
              onPress={() => run("drawlith:tidy")}
              className="col-span-2 flex h-9 items-center justify-center gap-2 rounded-[8px] bg-paper-2 text-[14px] font-medium outline-none data-[disabled]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-3"
            >
              <Icon name="boards" size={18} />
              Tidy up
            </AriaButton>
            <Tip placement="top" title="Tidy up" hint="Lines these up in even rows and columns, in the order they read now." />
          </TooltipTrigger>
        )}
      </div>
    </Section>
  );
}

/** The gaps between the selected items, drawn on the board while their number is being changed. */
export function GapMarks({ selected, editingGroup, axis, view }: { selected: readonly ExcalidrawElement[]; editingGroup: string | null; axis: Axis; view: ViewStore }) {
  const v = useSyncExternalStore(view.subscribe, view.get, view.get);
  const rows = rowsOf(unitsOf(selected, editingGroup));
  const around = (items: readonly Box[]) => {
    const x = Math.min(...items.map((b) => b.x));
    const y = Math.min(...items.map((b) => b.y));
    return { x, y, r: Math.max(...items.map((b) => b.x + b.w)), b: Math.max(...items.map((b) => b.y + b.h)) };
  };
  const pairs = axis === "x" ? rows.flatMap((r) => r.slice(1).map((b, i) => [around([r[i]]), around([b])])) : rows.slice(1).map((r, i) => [around(rows[i]), around(r)]);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[4] overflow-hidden">
      {pairs.map(([a, b], i) => {
        const gap = axis === "x" ? b.x - a.r : b.y - a.b;
        if (gap <= 0) return null;
        const box =
          axis === "x"
            ? { x: a.r, y: Math.max(a.y, b.y), w: gap, h: Math.min(a.b, b.b) - Math.max(a.y, b.y) }
            : { x: Math.max(a.x, b.x), y: a.b, w: Math.max(24, Math.min(a.r, b.r) - Math.max(a.x, b.x)), h: gap };
        return (
          <div
            key={i}
            className="absolute grid place-items-center bg-cobalt/15"
            style={{ left: (box.x + v.scrollX) * v.zoom, top: (box.y + v.scrollY) * v.zoom, width: box.w * v.zoom, height: box.h * v.zoom }}
          >
            <span className="rounded-[6px] bg-cobalt px-1.5 text-[13px] leading-5 font-semibold text-on-cobalt">{Math.round(gap * 10) / 10}</span>
          </div>
        );
      })}
    </div>
  );
}
