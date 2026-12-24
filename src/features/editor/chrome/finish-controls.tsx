"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ReactNode } from "react";
import { maxRadius, radiusOf } from "../finish";
import { NumberField, Section, Slider, type Run } from "./panel-parts";

const shared = (values: number[]) => (values.every((v) => Math.abs(v - values[0]) < 0.05) ? values[0] : null);
const Row = ({ from, to, children }: { from: ReactNode; to: ReactNode; children: ReactNode }) => (
  <div className="flex items-center gap-2.5">
    {from}
    {children}
    {to}
  </div>
);

function Corner({ round }: { round: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" className="shrink-0 text-muted">
      <path d={round ? "M4 16v-2A10 10 0 0 1 14 4h2" : "M4 16V4h12"} />
    </svg>
  );
}

/** Corners from square to the roundest these shapes can be. */
export function CornerControl({ shapes, run }: { shapes: readonly ExcalidrawElement[]; run: Run }) {
  const max = Math.max(1, Math.round(Math.max(...shapes.map(maxRadius))));
  const value = shared(shapes.map(radiusOf));
  const set = (radius: number, done: boolean) => run("drawlith:radius", { value: radius, done });
  return (
    <Section title="Corners" field={<NumberField compact label="Corner radius" unit="px" value={value} min={0} max={max} onChange={set} />}>
      <Row from={<Corner round={false} />} to={<Corner round />}>
        <Slider label="Corners" min={0} max={max} value={value ?? 0} text={value === null ? "Mixed" : `${Math.round(value)} px`} onChange={set} />
      </Row>
    </Section>
  );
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
