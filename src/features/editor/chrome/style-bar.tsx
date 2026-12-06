"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Button as AriaButton, Dialog, DialogTrigger, Popover, TooltipTrigger } from "react-aria-components";
import { Tip } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";
import type { EditorUi, Pen, ViewStore } from "../editor-ui";
import { ALT, MOD, SHIFT } from "./keys";

export type Run = (action: string, value?: unknown) => void;

/** Inks for strokes and text: clear on white, and they invert sensibly in dark mode. */
const STROKES = [
  ["#1b1d23", "Ink"],
  ["#6b7280", "Slate"],
  ["#e03131", "Red"],
  ["#f08c00", "Orange"],
  ["#2f9e44", "Green"],
  ["#0c8599", "Teal"],
  ["#1971c2", "Blue"],
  ["#7048e8", "Violet"],
  ["#d6336c", "Pink"],
  ["#8d5b3e", "Brown"],
] as const;

const FILLS = [
  ["transparent", "No fill"],
  ["#ffe58a", "Note yellow"],
  ["#ffc7bd", "Coral"],
  ["#ffd9ad", "Apricot"],
  ["#c4ecc8", "Mint"],
  ["#bfe9ef", "Aqua"],
  ["#c6dcff", "Sky"],
  ["#ddd1ff", "Lavender"],
  ["#ffd0e2", "Rose"],
  ["#e6e8ec", "Stone"],
] as const;

export const BACKGROUNDS = [
  ["#ffffff", "White"],
  ["#faf9f6", "Paper"],
  ["#f2f3f5", "Grey"],
  ["#eef3fb", "Blueprint"],
  ["#eff7f1", "Mint"],
] as const;

const WITH_FILL = new Set(["rectangle", "diamond", "ellipse", "freedraw", "line", "embeddable", "iframe"]);
const WITH_LINE = new Set(["rectangle", "diamond", "ellipse", "freedraw", "arrow", "line", "embeddable", "iframe"]);
const WITH_LINE_STYLE = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "embeddable", "iframe"]);
const WITH_CORNERS = new Set(["rectangle", "diamond", "line", "image", "embeddable", "iframe"]);
export const DRAWING_TOOLS = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "freedraw", "text"]);

/** Value shared by every element, `null` when they differ, the pen's value when nothing is selected. */
function common<T>(els: readonly ExcalidrawElement[], get: (e: ExcalidrawElement) => T | undefined, fallback: T): T | null {
  if (!els.length) return fallback;
  const values = els.map(get).filter((v) => v !== undefined) as T[];
  if (!values.length) return fallback;
  return values.every((v) => JSON.stringify(v) === JSON.stringify(values[0])) ? values[0] : null;
}

function bounds(els: readonly ExcalidrawElement[]) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const e of els) {
    if ("points" in e && e.points.length) {
      for (const [px, py] of e.points) {
        x1 = Math.min(x1, e.x + px);
        y1 = Math.min(y1, e.y + py);
        x2 = Math.max(x2, e.x + px);
        y2 = Math.max(y2, e.y + py);
      }
    } else {
      x1 = Math.min(x1, e.x);
      y1 = Math.min(y1, e.y);
      x2 = Math.max(x2, e.x + e.width);
      y2 = Math.max(y2, e.y + e.height);
    }
  }
  return { x1, y1, x2, y2 };
}

/**
 * Style controls that appear where the work is: under the selection, or above the tray while a
 * drawing tool is active ("next shape"). Each group opens a small labelled panel.
 */
export function StyleBar({
  ui,
  all,
  run,
  view,
  narrow,
  onDone,
  onLibrary,
}: {
  ui: EditorUi;
  /** Every element by id, to find text bound inside selected shapes. */
  all: ReadonlyMap<string, ExcalidrawElement>;
  run: Run;
  view: ViewStore;
  narrow: boolean;
  /** After a pointer choice, give the keyboard back to the canvas. */
  onDone(): void;
  onLibrary(): void;
}) {
  const v = useSyncExternalStore(view.subscribe, view.get, view.get);
  const ref = useRef<HTMLDivElement>(null);
  const sel = ui.selected;
  const docked = narrow || !sel.length;

  // Follow the selection without re-rendering the editor: write the position straight to the DOM.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || docked) return;
    const b = bounds(sel);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = (b.x1 + v.scrollX) * v.zoom;
    const right = (b.x2 + v.scrollX) * v.zoom;
    const top = (b.y1 + v.scrollY) * v.zoom;
    const bottom = (b.y2 + v.scrollY) * v.zoom;
    const below = bottom + 20;
    const above = top - h - 44; // clear the rotation handle
    const y = below + h < v.height - 96 ? below : above > 64 ? above : 64;
    const x = Math.min(Math.max((left + right) / 2 - w / 2, 12), v.width - w - 12);
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  });

  const types = new Set(sel.length ? sel.map((e) => e.type) : DRAWING_TOOLS.has(ui.tool) ? [ui.tool] : []);
  if (!types.size || (v.busy && !docked)) return null;

  const texts = sel.length
    ? sel.flatMap((e) => {
        if (e.type === "text") return [e];
        const bound = e.boundElements?.find((b) => b.type === "text");
        const t = bound && all.get(bound.id);
        return t ? [t] : [];
      })
    : [];
  const hasText = types.has("text") || texts.length > 0;
  const textOnly = types.size === 1 && types.has("text");
  const pen = ui.current;
  const has = (set: Set<string>) => [...types].some((t) => set.has(t));
  const shapes = sel.filter((e) => e.type !== "text");
  const value = <K extends keyof Pen, T>(get: (e: ExcalidrawElement) => T | undefined, key: K, els = sel) => common(els, get, pen[key] as unknown as T);
  const textEls = texts.length ? texts : sel;

  const stroke = value((e) => e.strokeColor, "strokeColor");
  const fill = value((e) => e.backgroundColor, "backgroundColor", shapes);
  const width = value((e) => e.strokeWidth, "strokeWidth");
  const pick = (action: string) => (val: unknown) => run(action, val);
  const onlyMedia = types.size > 0 && [...types].every((t) => t === "image" || t === "frame" || t === "magicframe");

  const position = docked
    ? narrow
      ? "fixed inset-x-2 bottom-[76px] mx-auto w-fit max-w-[calc(100vw-16px)]"
      : "fixed inset-x-0 bottom-[84px] mx-auto w-fit"
    : "absolute top-0 left-0";

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={sel.length ? "Style of the selection" : "Style of the next shape"}
      className={`rise pointer-events-auto z-20 flex items-center gap-0.5 overflow-x-auto rounded-[12px] bg-inst p-1 text-on-inst shadow-inst [scrollbar-width:none] ${position}`}
    >
      {!sel.length && <span className="shrink-0 px-2.5 text-[13px] text-on-inst-muted">Next shape</span>}

      {!onlyMedia && (
        <Pop label={textOnly ? "Text colour" : "Stroke colour"} face={<Dot color={stroke} ring />} onDone={onDone}>
          <Section title={textOnly ? "Text colour" : "Stroke colour"} value={colorName(stroke, STROKES)}>
            <Swatches colors={STROKES} value={stroke} onPick={(c) => run("changeStrokeColor", { currentItemStrokeColor: c })} />
            <Custom value={stroke} onPick={(c) => run("changeStrokeColor", { currentItemStrokeColor: c })} />
          </Section>
        </Pop>
      )}

      {has(WITH_FILL) && (
        <Pop label="Fill" face={<Dot color={fill} />} onDone={onDone}>
          <Section title="Fill" value={colorName(fill, FILLS)}>
            <Swatches colors={FILLS} value={fill} onPick={(c) => run("changeBackgroundColor", { currentItemBackgroundColor: c })} />
            <Custom value={fill} onPick={(c) => run("changeBackgroundColor", { currentItemBackgroundColor: c })} />
          </Section>
          {fill !== "transparent" && (
            <Options
              title="Pattern"
              value={value((e) => e.fillStyle, "fillStyle", shapes)}
              options={[
                ["solid", "Solid", <FillGlyph key="s" kind="solid" />],
                ["hachure", "Hatched", <FillGlyph key="h" kind="hachure" />],
                ["cross-hatch", "Cross-hatched", <FillGlyph key="x" kind="cross" />],
              ]}
              onPick={pick("changeFillStyle")}
            />
          )}
        </Pop>
      )}

      {has(WITH_LINE) && (
        <Pop label="Line" face={<LineGlyph w={width === null ? 2 : Math.min(width, 4) * 1.1} />} onDone={onDone}>
          <Options
            title="Weight"
            value={width}
            options={[
              [1, "Fine", <LineGlyph key="1" w={1} />],
              [2, "Medium", <LineGlyph key="2" w={2.2} />],
              [4, "Heavy", <LineGlyph key="4" w={4} />],
            ]}
            onPick={pick("changeStrokeWidth")}
          />
          {has(WITH_LINE_STYLE) && (
            <Options
              title="Style"
              value={value((e) => e.strokeStyle, "strokeStyle")}
              options={[
                ["solid", "Solid", <LineGlyph key="s" w={1.8} />],
                ["dashed", "Dashed", <LineGlyph key="d" w={1.8} dash="6 4" />],
                ["dotted", "Dotted", <LineGlyph key="o" w={2} dash="0.1 4" />],
              ]}
              onPick={pick("changeStrokeStyle")}
            />
          )}
          {has(WITH_LINE_STYLE) && (
            <Options
              title="Character"
              value={value((e) => e.roughness, "roughness")}
              options={[
                [0, "Clean", <WaveGlyph key="0" amp={0} />],
                [1, "Sketched", <WaveGlyph key="1" amp={1.3} />],
                [2, "Rough", <WaveGlyph key="2" amp={2.6} />],
              ]}
              onPick={pick("changeSloppiness")}
            />
          )}
          {has(WITH_CORNERS) && (
            <Options
              title="Corners"
              value={value((e) => (e.roundness ? "round" : "sharp"), "roundness")}
              options={[
                ["sharp", "Square", <CornerGlyph key="s" round={false} />],
                ["round", "Rounded", <CornerGlyph key="r" round />],
              ]}
              onPick={pick("changeRoundness")}
            />
          )}
        </Pop>
      )}

      {types.has("arrow") && (
        <Pop label="Arrow" face={<Icon name="arrow" />} onDone={onDone}>
          <Options
            title="Path"
            value={value((e) => (e.type === "arrow" ? ("elbowed" in e && e.elbowed ? "elbow" : e.roundness ? "round" : "sharp") : undefined), "arrowType")}
            options={[
              ["sharp", "Straight", <PathGlyph key="s" d="M4 16 16 4" />],
              ["round", "Curved", <PathGlyph key="r" d="M4 16C5 7 13 13 16 4" />],
              ["elbow", "Elbow", <PathGlyph key="e" d="M4 16V10h12V4" />],
            ]}
            onPick={pick("changeArrowType")}
          />
          <Heads
            title="Start"
            value={value((e) => (e.type === "arrow" ? e.startArrowhead : undefined), "startArrowhead")}
            flip
            onPick={(type) => run("changeArrowhead", { position: "start", type })}
          />
          <Heads title="End" value={value((e) => (e.type === "arrow" ? e.endArrowhead : undefined), "endArrowhead")} onPick={(type) => run("changeArrowhead", { position: "end", type })} />
        </Pop>
      )}

      {hasText && (
        <Pop label="Text" face={<span className="text-[15px] leading-none font-semibold">Aa</span>} onDone={onDone}>
          <Options
            title="Typeface"
            value={value((e) => (e.type === "text" ? e.fontFamily : undefined), "fontFamily", textEls)}
            options={[
              [6, "Sans", <span key="6" className="text-[15px]" style={{ fontFamily: "Nunito" }}>Sans</span>],
              [5, "Hand", <span key="5" className="text-[15px]" style={{ fontFamily: "Excalifont" }}>Hand</span>],
              [8, "Mono", <span key="8" className="text-[14px]" style={{ fontFamily: "Comic Shanns, monospace" }}>Mono</span>],
            ]}
            onPick={(f) => run("changeFontFamily", { currentItemFontFamily: f })}
          />
          <Options
            title="Size"
            value={value((e) => (e.type === "text" ? e.fontSize : undefined), "fontSize", textEls)}
            options={[
              [16, "Small", <span key="s" className="text-[12px] font-semibold">S</span>],
              [20, "Medium", <span key="m" className="text-[14px] font-semibold">M</span>],
              [28, "Large", <span key="l" className="text-[16px] font-semibold">L</span>],
              [36, "Extra large", <span key="x" className="text-[18px] font-semibold">XL</span>],
            ]}
            onPick={pick("changeFontSize")}
          />
          <Options
            title="Align"
            value={value((e) => (e.type === "text" ? e.textAlign : undefined), "textAlign", textEls)}
            options={[
              ["left", "Left", <Icon key="l" name="textLeft" size={18} />],
              ["center", "Centre", <Icon key="c" name="textCenter" size={18} />],
              ["right", "Right", <Icon key="r" name="textRight" size={18} />],
            ]}
            onPick={pick("changeTextAlign")}
          />
          {texts.some((t) => t.type === "text" && t.containerId) && (
            <Options
              title="Position in shape"
              value={common(texts, (e) => (e.type === "text" ? e.verticalAlign : undefined), "middle")}
              options={[
                ["top", "Top", <Icon key="t" name="valignTop" size={18} />],
                ["middle", "Middle", <Icon key="m" name="valignMiddle" size={18} />],
                ["bottom", "Bottom", <Icon key="b" name="valignBottom" size={18} />],
              ]}
              onPick={pick("changeVerticalAlign")}
            />
          )}
        </Pop>
      )}

      {sel.length > 0 && (
        <>
          <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-inst-rule" />
          <Act icon="duplicate" label="Duplicate" shortcut={`${MOD}D`} onPress={() => run("duplicateSelection")} />
          <Act icon="trash" label="Delete" shortcut="Del" onPress={() => run("deleteSelectedElements")} />
          <Pop label="More" face={<Icon name="more" />} onDone={onDone} wide>
            <Arrange selected={sel} run={run} onLibrary={onLibrary} />
            <Opacity value={value((e) => e.opacity, "opacity")} onChange={(o) => run("changeOpacity", o)} />
          </Pop>
        </>
      )}
      {!sel.length && (
        <Pop label="Opacity" face={<span className="text-[13px] font-medium tabular-nums">{pen.opacity}%</span>} onDone={onDone}>
          <Opacity value={pen.opacity} onChange={(o) => run("changeOpacity", o)} />
        </Pop>
      )}
    </div>
  );
}

function colorName(value: string | null, list: readonly (readonly [string, string])[]) {
  if (value === null) return "Mixed";
  return list.find(([c]) => c === value.toLowerCase())?.[1] ?? value.toUpperCase();
}

// ---------------------------------------------------------------------------
// Bar parts

function Pop({ label, face, children, onDone, wide = false }: { label: string; face: ReactNode; children: ReactNode; onDone(): void; wide?: boolean }) {
  return (
    <DialogTrigger onOpenChange={(open) => !open && onDone()}>
      <TooltipTrigger delay={350} closeDelay={0}>
        <AriaButton
          aria-label={label}
          className="flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-[8px] px-1.5 outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2 data-[pressed]:bg-inst-rule aria-expanded:bg-inst-2"
        >
          {face}
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" className="text-on-inst-muted">
            <path d="M1.5 3 4 5.5 6.5 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </AriaButton>
        <Tip placement="top" title={label} />
      </TooltipTrigger>
      <Popover placement="top" offset={10} className={`rise rounded-[12px] border border-rule bg-paper p-4 text-ink shadow-doc outline-none ${wide ? "w-[300px]" : "w-[264px]"}`}>
        <Dialog aria-label={label} className="space-y-4 outline-none">
          {children}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

function Act({ icon, label, shortcut, onPress }: { icon: IconName; label: string; shortcut?: string; onPress(): void }) {
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton
        aria-label={label}
        onPress={onPress}
        className="grid size-9 shrink-0 place-items-center rounded-[8px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2 data-[pressed]:bg-inst-rule"
      >
        <Icon name={icon} />
      </AriaButton>
      <Tip placement="top" title={label} shortcut={shortcut} />
    </TooltipTrigger>
  );
}

function Dot({ color, ring = false }: { color: string | null; ring?: boolean }) {
  const none = color === "transparent";
  return (
    <span
      aria-hidden="true"
      className="relative block size-5 overflow-hidden rounded-full shadow-[0_0_0_1.5px_rgb(255_255_255/0.85)]"
      style={{ background: color === null ? "conic-gradient(#e03131, #f08c00, #2f9e44, #1971c2, #7048e8, #e03131)" : none ? "transparent" : color }}
    >
      {none && <span className="absolute inset-0 m-auto h-[1.5px] w-[140%] -translate-x-[15%] -rotate-45 bg-on-inst" />}
      {ring && !none && color !== null && <span className="absolute inset-[5px] rounded-full bg-inst" />}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Panel parts (paper)

function Section({ title, value, children }: { title: string; value?: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="flex items-baseline justify-between text-[13px] font-semibold">
        {title}
        {value && <span className="font-normal text-muted">{value}</span>}
      </h3>
      {children}
    </section>
  );
}

function Swatches({ colors, value, onPick }: { colors: readonly (readonly [string, string])[]; value: string | null; onPick(c: string): void }) {
  return (
    <div className="grid grid-cols-5 gap-2" role="group">
      {colors.map(([c, name]) => {
        const on = value?.toLowerCase() === c;
        return (
          <TooltipTrigger key={c} delay={500} closeDelay={0}>
            <AriaButton
              aria-label={name}
              aria-pressed={on}
              onPress={() => onPick(c)}
              className={`relative size-9 rounded-full outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt ${
                on ? "ring-2 ring-cobalt ring-offset-2 ring-offset-paper" : "shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)] data-[hovered]:scale-110"
              } transition-transform`}
              style={{ background: c === "transparent" ? "var(--paper)" : c }}
            >
              {c === "transparent" && (
                <span aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-full shadow-[inset_0_0_0_1px_var(--rule)]">
                  <span className="absolute top-1/2 left-1/2 h-[1.5px] w-[140%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-danger" />
                </span>
              )}
            </AriaButton>
            <Tip placement="top" title={name} />
          </TooltipTrigger>
        );
      })}
    </div>
  );
}

function Custom({ value, onPick }: { value: string | null; onPick(c: string): void }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  return (
    <label className="flex h-9 cursor-pointer items-center gap-2.5 rounded-[8px] border border-rule px-2.5 text-[13px] hover:bg-paper-2">
      <input
        type="color"
        value={hex}
        onChange={(e) => onPick(e.target.value)}
        className="size-5 cursor-pointer appearance-none rounded-full border-0 bg-transparent p-0 [&::-moz-color-swatch]:rounded-full [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
      />
      <span className="flex-1 font-medium">Custom colour</span>
      <span className="text-muted tabular-nums">{value && value !== "transparent" ? value.toUpperCase() : ""}</span>
    </label>
  );
}

/** A labelled row of choices; the current choice is named next to the title. */
function Options<T extends string | number>({ title, value, options, onPick }: { title: string; value: T | null; options: [T, string, ReactNode][]; onPick(v: T): void }) {
  const current = options.find(([v]) => v === value)?.[1] ?? (value === null ? "Mixed" : "");
  return (
    <Section title={title} value={current}>
      <div role="group" aria-label={title} className="flex gap-1 rounded-[10px] bg-paper-2 p-1">
        {options.map(([v, name, glyph]) => {
          const on = value === v;
          return (
            <TooltipTrigger key={String(v)} delay={500} closeDelay={0}>
              <AriaButton
                aria-label={name}
                aria-pressed={on}
                onPress={() => onPick(v)}
                className={`grid h-9 flex-1 place-items-center rounded-[7px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt ${
                  on ? "bg-paper text-cobalt shadow-[0_0_0_1.5px_var(--cobalt)]" : "text-ink data-[hovered]:bg-paper-3"
                }`}
              >
                {glyph}
              </AriaButton>
              <Tip placement="top" title={name} />
            </TooltipTrigger>
          );
        })}
      </div>
    </Section>
  );
}

const HEADS: [string | null, string][] = [
  [null, "None"],
  ["arrow", "Arrow"],
  ["triangle", "Triangle"],
  ["triangle_outline", "Open triangle"],
  ["bar", "Bar"],
  ["circle", "Dot"],
  ["circle_outline", "Ring"],
  ["diamond", "Diamond"],
  ["diamond_outline", "Open diamond"],
];

function Heads({ title, value, onPick, flip = false }: { title: string; value: string | null; onPick(v: string | null): void; flip?: boolean }) {
  return (
    <Section title={title} value={HEADS.find(([v]) => v === value)?.[1] ?? "Mixed"}>
      <div role="group" aria-label={`${title} of arrow`} className="grid grid-cols-5 gap-1">
        {HEADS.map(([v, name]) => {
          const on = value === v;
          return (
            <TooltipTrigger key={name} delay={500} closeDelay={0}>
              <AriaButton
                aria-label={name}
                aria-pressed={on}
                onPress={() => onPick(v)}
                className={`grid h-9 place-items-center rounded-[7px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt ${
                  on ? "bg-cobalt-soft text-cobalt shadow-[0_0_0_1.5px_var(--cobalt)]" : "bg-paper-2 data-[hovered]:bg-paper-3"
                }`}
              >
                <HeadGlyph kind={v} flip={flip} />
              </AriaButton>
              <Tip placement="top" title={name} />
            </TooltipTrigger>
          );
        })}
      </div>
    </Section>
  );
}

function Opacity({ value, onChange }: { value: number | null; onChange(v: number): void }) {
  return (
    <Section title="Opacity" value={value === null ? "Mixed" : `${value}%`}>
      <input
        type="range"
        min={0}
        max={100}
        step={10}
        value={value ?? 100}
        aria-label="Opacity"
        aria-valuetext={value === null ? "Mixed" : `${value}%`}
        onChange={(e) => onChange(Number(e.target.value))}
        className="block h-6 w-full cursor-pointer accent-[var(--cobalt)]"
      />
    </Section>
  );
}

function Arrange({ selected, run, onLibrary }: { selected: readonly ExcalidrawElement[]; run: Run; onLibrary(): void }) {
  const many = selected.length > 1;
  const grouped = selected.some((e) => e.groupIds.length > 0);
  const locked = selected.every((e) => e.locked);
  const row = (icon: IconName, label: string, action: () => void, shortcut?: string) => (
    <TooltipTrigger key={label} delay={500} closeDelay={0}>
      <AriaButton
        aria-label={label}
        onPress={action}
        className="grid h-9 place-items-center rounded-[7px] bg-paper-2 outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-3"
      >
        <Icon name={icon} size={18} />
      </AriaButton>
      <Tip placement="top" title={label} shortcut={shortcut} />
    </TooltipTrigger>
  );
  const item = (icon: IconName, label: string, action: () => void, shortcut?: string) => (
    <AriaButton
      key={label}
      onPress={action}
      className="flex h-9 w-full items-center gap-3 rounded-[7px] px-2 text-left text-[14px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2"
    >
      <Icon name={icon} size={18} className="text-muted" />
      <span className="flex-1">{label}</span>
      {shortcut && <span className="text-[13px] text-muted">{shortcut}</span>}
    </AriaButton>
  );
  return (
    <>
      <Section title="Layer">
        <div className="grid grid-cols-4 gap-1">
          {row("backmost", "Send to back", () => run("sendToBack"), `${MOD}${SHIFT}[`)}
          {row("backward", "Send backward", () => run("sendBackward"), `${MOD}[`)}
          {row("forward", "Bring forward", () => run("bringForward"), `${MOD}]`)}
          {row("front", "Bring to front", () => run("bringToFront"), `${MOD}${SHIFT}]`)}
        </div>
      </Section>
      {many && (
        <Section title="Align">
          <div className="grid grid-cols-4 gap-1">
            {row("alignLeft", "Align left edges", () => run("alignLeft"))}
            {row("alignCenterH", "Align centres", () => run("alignHorizontallyCentered"))}
            {row("alignRight", "Align right edges", () => run("alignRight"))}
            {selected.length > 2 ? row("distributeH", "Space evenly across", () => run("distributeHorizontally"), `${ALT}H`) : <span />}
            {row("alignTop", "Align top edges", () => run("alignTop"))}
            {row("alignCenterV", "Align middles", () => run("alignVerticallyCentered"))}
            {row("alignBottom", "Align bottom edges", () => run("alignBottom"))}
            {selected.length > 2 ? row("distributeV", "Space evenly down", () => run("distributeVertically"), `${ALT}V`) : <span />}
          </div>
        </Section>
      )}
      <div className="-mx-2 border-t border-rule pt-2">
        {many && !grouped && item("group", "Group", () => run("group"), `${MOD}G`)}
        {grouped && item("ungroup", "Ungroup", () => run("ungroup"), `${MOD}${SHIFT}G`)}
        {item("flipH", "Flip horizontally", () => run("flipHorizontal"), `${SHIFT}H`)}
        {item("flipV", "Flip vertically", () => run("flipVertical"), `${SHIFT}V`)}
        {!many && item("link", "Add link…", () => run("hyperlink"), `${MOD}K`)}
        {item(locked ? "unlock" : "lock", locked ? "Unlock" : "Lock in place", () => run("toggleElementLock"), `${MOD}${SHIFT}L`)}
        {item("library", "Add to library", () => {
          run("addToLibrary");
          onLibrary();
        })}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Glyphs drawn for the choices they describe.

function LineGlyph({ w, dash }: { w: number; dash?: string }) {
  return (
    <svg width="28" height="14" aria-hidden="true">
      <path d="M3 7h22" stroke="currentColor" strokeWidth={w} strokeDasharray={dash} strokeLinecap="round" />
    </svg>
  );
}
function WaveGlyph({ amp }: { amp: number }) {
  const d = amp ? `M2 8 C 7 ${8 - amp * 2}, 9 ${8 + amp * 2}, 14 8 S 21 ${8 - amp * 2}, 26 ${8 + amp / 2}` : "M2 8h24";
  return (
    <svg width="28" height="16" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}
function CornerGlyph({ round }: { round: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d={round ? "M3 15V9a6 6 0 0 1 6-6h6" : "M3 15V3h12"} stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}
function PathGlyph({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function FillGlyph({ kind }: { kind: "solid" | "hachure" | "cross" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="2.5" y="2.5" width="13" height="13" rx="2" fill={kind === "solid" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.3" />
      {kind !== "solid" && <path d="M2.5 9.5l7-7M3 15.5l12.5-12.5M8.5 15.5l7-7" stroke="currentColor" strokeWidth="1" />}
      {kind === "cross" && <path d="M8.5 2.5l7 7M3 3l12.5 12.5M2.5 8.5l7 7" stroke="currentColor" strokeWidth="1" />}
    </svg>
  );
}
function HeadGlyph({ kind, flip }: { kind: string | null; flip: boolean }) {
  const end: Record<string, ReactNode> = {
    arrow: <path d="M13 5l5 5-5 5" fill="none" />,
    triangle: <path d="M12 5l6 5-6 5z" fill="currentColor" />,
    triangle_outline: <path d="M12 5l6 5-6 5z" fill="none" />,
    bar: <path d="M18 4.5v11" />,
    circle: <circle cx="15" cy="10" r="3" fill="currentColor" />,
    circle_outline: <circle cx="15" cy="10" r="3" fill="none" />,
    diamond: <path d="M11 10l3.5-3.5L18 10l-3.5 3.5z" fill="currentColor" />,
    diamond_outline: <path d="M11 10l3.5-3.5L18 10l-3.5 3.5z" fill="none" />,
  };
  return (
    <svg width="22" height="20" viewBox="0 0 20 20" aria-hidden="true" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d={kind ? "M2 10h12" : "M2 10h16"} fill="none" />
      {kind && end[kind]}
    </svg>
  );
}
