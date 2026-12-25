"use client";

import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { ReactNode } from "react";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { Tip } from "@/ui/button";
import { MAX_TEXT, MIN_TEXT, spacingOf, TEXT_SIZES, type Spacing } from "../finish";
import { FACES, MORE_FACES, type Face } from "../typefaces";
import { NumberField, Options, Section, Slider, type Run } from "./panel-parts";

const faceOptions = (faces: readonly Face[]) =>
  faces.map(({ id, name, family, hint }): [number, string, ReactNode, string] => [
    id,
    name,
    <span key={id} className="text-[15px] font-normal whitespace-nowrap" style={{ fontFamily: `"${family}", sans-serif` }}>
      {name}
    </span>,
    hint,
  ]);

/** The faces you use most. */
export function TypefaceControl({ value, run }: { value: number | null; run: Run }) {
  const more = MORE_FACES.find((f) => f.id === value);
  return <Options title="Typeface" cols={3} value={value} options={faceOptions(FACES)} named={more?.name} onPick={(f) => run("drawlith:typeface", f)} />;
}

/** The rest of the faces, further down the panel. */
export function MoreTypefaces({ value, run }: { value: number | null; run: Run }) {
  return <Options title="More typefaces" cols={2} value={value} options={faceOptions(MORE_FACES)} onPick={(f) => run("drawlith:typeface", f)} />;
}

// The named sizes stand at even steps along the ruler; between two of them it is graded evenly.
const LAST = TEXT_SIZES.length - 1;
function placeOf(size: number) {
  const i = TEXT_SIZES.findIndex(([s]) => size <= s);
  if (i === 0) return 0;
  if (i < 0) return LAST;
  const [a, b] = [TEXT_SIZES[i - 1][0], TEXT_SIZES[i][0]];
  return i - 1 + (size - a) / (b - a);
}
function sizeAt(place: number) {
  const i = Math.min(LAST - 1, Math.floor(place));
  const [a, b] = [TEXT_SIZES[i][0], TEXT_SIZES[i + 1][0]];
  return Math.round(a + (b - a) * (place - i));
}
const PREVIEW = [13, 16, 20, 25, 33];

/** Sizes as a ruler: pick a named one, drag to anything between, or type any size at all. */
export function SizeControl({ value, family, run }: { value: number | null; family: number | null; run: Run }) {
  const set = (size: number, done: boolean) => run("drawlith:textSize", { value: size, done });
  const face = [...FACES, ...MORE_FACES].find((f) => f.id === family)?.family;
  const place = placeOf(value ?? 20);
  const at = (p: number) => 10 + p * 20;
  return (
    <Section title="Size" field={<NumberField compact label="Text size" value={value} min={MIN_TEXT} max={MAX_TEXT} onChange={set} />}>
      <div className="relative">
        <div role="group" aria-label="Size" className="grid grid-cols-5">
          {TEXT_SIZES.map(([size, name], i) => {
            const on = value === size;
            return (
              <TooltipTrigger key={size} delay={500} closeDelay={0}>
                <AriaButton
                  aria-label={name}
                  aria-pressed={on}
                  onPress={() => set(size, true)}
                  className={`grid h-[82px] grid-rows-[44px_20px_18px] justify-items-center rounded-[8px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2 ${on ? "text-cobalt" : ""}`}
                >
                  <span aria-hidden="true" className="self-end pb-1 leading-[1.05]" style={{ fontSize: PREVIEW[i], fontFamily: face ? `"${face}", sans-serif` : undefined }}>
                    Aa
                  </span>
                  <span />
                  <span className={`text-[13px] leading-[18px] tracking-[-0.01em] ${on ? "font-semibold" : "text-muted"}`}>{name}</span>
                </AriaButton>
                <Tip placement="top" title={`${name}, ${size}`} />
              </TooltipTrigger>
            );
          })}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-11 h-5">
          <svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
            {Array.from({ length: LAST * 5 + 1 }, (_, k) => (
              <path key={k} d={`M${at(k / 5)} ${k % 5 ? 9 : 5}V14`} stroke="var(--rule-strong)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            ))}
            {value !== null && <path d={`M${at(place)} 2V15`} stroke="var(--cobalt)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
          </svg>
          <Slider label="Text size, by dragging" text={value === null ? "Mixed" : String(value)} min={0} max={LAST} step={0.05} value={place} onChange={(p, done) => set(sizeAt(p), done)} className="ruler pointer-events-auto absolute inset-y-0" />
        </div>
      </div>
    </Section>
  );
}

function LinesGlyph({ gap }: { gap: number }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={`M8 ${10 - gap}h9M8 10h9M8 ${10 + gap}h9M3 ${9 - gap}v${2 + gap * 2}M1.6 ${10.4 - gap}l1.4-1.6 1.4 1.6M1.6 ${9.6 + gap}l1.4 1.6 1.4-1.6`} />
    </svg>
  );
}

export function LineSpacingControl({ texts, run }: { texts: readonly ExcalidrawTextElement[]; run: Run }) {
  const kinds = new Set(texts.map(spacingOf));
  const heights = new Set(texts.map((t) => t.lineHeight));
  return (
    <Options<Spacing | "own">
      title="Line spacing"
      value={kinds.size === 1 ? [...kinds][0] : null}
      options={[
        ["tight", "Tight", <LinesGlyph key="t" gap={4} />],
        ["normal", "Normal", <LinesGlyph key="n" gap={5.5} />, "What suits the typeface."],
        ["loose", "Loose", <LinesGlyph key="l" gap={7} />],
      ]}
      onPick={(s) => run("drawlith:spacing", s)}
      field={<NumberField compact label="Line height" value={heights.size === 1 ? [...heights][0] : null} min={0.7} max={4} step={0.05} decimals={2} onChange={(value, done) => run("drawlith:lineHeight", { value, done })} />}
    />
  );
}
