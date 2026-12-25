"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useState, type ReactNode } from "react";
import { isNoteDecoration } from "../sticky-note";
import { cornersOf, maxRadius, radiusOf } from "../finish";
import { NumberField, Section, Slider, type Run } from "./panel-parts";

const shared = (values: number[]) => (values.every((v) => Math.abs(v - values[0]) < 0.05) ? values[0] : null);
const Row = ({ from, to, children }: { from: ReactNode; to: ReactNode; children: ReactNode }) => (
  <div className="flex items-center gap-2.5">
    {from}
    {children}
    {to}
  </div>
);

function Corner({ round, turn = 0 }: { round: boolean; turn?: number }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" className="shrink-0 text-muted" style={turn ? { rotate: `${turn}deg` } : undefined}>
      <path d={round ? "M4 16v-2A10 10 0 0 1 14 4h2" : "M4 16V4h12"} />
    </svg>
  );
}

/** Corners from square to the roundest these shapes can be. */
export function CornerControl({ shapes, run }: { shapes: readonly ExcalidrawElement[]; run: Run }) {
  const max = Math.max(1, Math.round(Math.max(...shapes.map(maxRadius))));
  const value = shared(shapes.map(radiusOf));
  const rects = shapes.filter((e) => e.type === "rectangle" && !isNoteDecoration(e));
  const each = rects.length ? cornersNow(rects[0]) : [];
  const [open, setOpen] = useState(false);
  const apart = rects.length > 0 && (open || rects.some((e) => Array.isArray(cornersOf(e))));
  const own = apart ? rects.flatMap(cornersNow) : [];
  const set = (radius: number, done: boolean) => run("drawlith:radius", { value: radius, done });
  return (
    <Section title="Corners" field={<NumberField compact label="Corner radius" unit="px" value={value} min={0} max={max} onChange={set} />}>
      <Row from={<Corner round={false} />} to={<Corner round />}>
        <Slider label="Corners" min={0} max={max} value={value ?? 0} text={value === null ? "Mixed" : `${Math.round(value)} px`} onChange={set} />
      </Row>
      {rects.length > 0 && (
        <button
          type="button"
          aria-pressed={apart}
          onClick={() => {
            setOpen(!apart);
            if (apart) set(Math.max(...own), true);
          }}
          className="h-7 rounded-[6px] text-[13px] text-muted underline decoration-rule-strong underline-offset-4 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-cobalt"
        >
          {apart ? "Same for every corner" : "Each corner on its own"}
        </button>
      )}
      {apart && (
        <div className="grid grid-cols-2 gap-2">
          {([[0, "Top left"], [1, "Top right"], [3, "Bottom left"], [2, "Bottom right"]] as const).map(([i, name]) => (
            <NumberField
              key={i}
              label={`${name} corner`}
              mark={<Corner round turn={i * 90} />}
              min={0}
              max={max}
              value={shared(rects.map((e) => cornersNow(e)[i]))}
              onChange={(v, done) => run("drawlith:corners", { value: each.map((was, at) => (at === i ? v : was)), done })}
            />
          ))}
        </div>
      )}
    </Section>
  );
}

/** Top left, top right, bottom right, bottom left. */
function cornersNow(e: ExcalidrawElement): readonly number[] {
  const own = cornersOf(e);
  return own && own !== "full" ? own : Array<number>(4).fill(Math.round(radiusOf(e)));
}

function Chip({ strength }: { strength: number }) {
  return (
    <span
      aria-hidden="true"
      className="size-[18px] shrink-0 rounded-[5px] shadow-[inset_0_0_0_1px_var(--rule-strong)]"
      style={{ background: `linear-gradient(rgb(from var(--ink) r g b / ${strength}), rgb(from var(--ink) r g b / ${strength})), repeating-conic-gradient(var(--rule-strong) 0 25%, transparent 0 50%) 0 0 / 9px 9px` }}
    />
  );
}

export function OpacityControl({ value, onChange }: { value: number | null; onChange(v: number, done: boolean): void }) {
  return (
    <Section title="Opacity" field={<NumberField compact label="Opacity, percent" unit="%" decimals={0} value={value} min={0} max={100} onChange={onChange} />}>
      <Row from={<Chip strength={0} />} to={<Chip strength={0.7} />}>
        <Slider label="Opacity" min={0} max={100} value={value ?? 100} text={value === null ? "Mixed" : `${value}%`} onChange={onChange} />
      </Row>
    </Section>
  );
}
