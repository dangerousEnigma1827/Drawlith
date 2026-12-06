"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useId, type ReactNode } from "react";
import { Button as AriaButton, type PressEvent } from "react-aria-components";
import { Icon, type IconName } from "@/ui/icons";
import { IconButton } from "@/ui/button";
import type { EditorUi, Pen } from "../editor-ui";
import { ALT, MOD, SHIFT } from "./keys";

/** Drawlith's inks: saturated enough to read on the plate, and they invert sensibly in dark mode. */
const STROKES = [
  ["#172033", "Ink"],
  ["#64707f", "Slate"],
  ["#d2452b", "Vermilion"],
  ["#c97a0a", "Amber"],
  ["#3b7d3a", "Leaf"],
  ["#12808a", "Teal"],
  ["#2a5bd7", "Blue"],
  ["#7046c9", "Violet"],
  ["#c8266b", "Magenta"],
  ["#8a5a3c", "Umber"],
] as const;

const FILLS = [
  ["transparent", "No fill"],
  ["#fbe7a1", "Marker yellow"],
  ["#f8d7cd", "Coral"],
  ["#fbe2c2", "Apricot"],
  ["#dbeed5", "Sage"],
  ["#cdeaec", "Mist"],
  ["#d8e2fa", "Sky"],
  ["#e5dcf7", "Lilac"],
  ["#f7d8e5", "Rose"],
  ["#e6e9ec", "Stone"],
] as const;

export const BACKGROUNDS = [
  ["#fbfbf8", "Plate"],
  ["#ffffff", "White"],
  ["#f3f1ea", "Newsprint"],
  ["#edf1f4", "Blueprint grey"],
  ["#eef3ec", "Celadon"],
] as const;

const SHAPES_WITH_FILL = new Set(["rectangle", "diamond", "ellipse", "freedraw", "line", "embeddable", "iframe"]);
const SHAPES_WITH_STROKE_WIDTH = new Set(["rectangle", "diamond", "ellipse", "freedraw", "arrow", "line", "embeddable", "iframe"]);
const SHAPES_WITH_LINE_STYLE = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "embeddable", "iframe"]);
const SHAPES_WITH_CORNERS = new Set(["rectangle", "diamond", "line", "image", "embeddable", "iframe"]);
const DRAWING_TOOLS = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "freedraw", "text"]);

export type Run = (action: string, value?: unknown) => void;

/** Value shared by every element, `null` when they differ, the pen's value when nothing is selected. */
function common<T>(els: readonly ExcalidrawElement[], get: (e: ExcalidrawElement) => T | undefined, fallback: T): T | null {
  if (!els.length) return fallback;
  const values = els.map(get).filter((v) => v !== undefined) as T[];
  if (!values.length) return fallback;
  return values.every((v) => JSON.stringify(v) === JSON.stringify(values[0])) ? values[0] : null;
}

export function Inspector({
  ui,
  all,
  run,
  onPointerDone,
}: {
  ui: EditorUi;
  /** Every element by id, to find text bound inside selected shapes. */
  all: ReadonlyMap<string, ExcalidrawElement>;
  run: Run;
  /** After a pointer click, give the keyboard back to the canvas. */
  onPointerDone(e: PressEvent): void;
}) {
  const sel = ui.selected;
  const types = new Set(sel.length ? sel.map((e) => e.type) : DRAWING_TOOLS.has(ui.tool) ? [ui.tool] : []);
  if (!types.size) return <BoardSection ui={ui} run={run} />;

  const texts = sel.length
    ? sel.flatMap((e) => {
        if (e.type === "text") return [e];
        const bound = e.boundElements?.find((b) => b.type === "text");
        const t = bound && all.get(bound.id);
        return t ? [t] : [];
      })
    : [];
  const hasText = types.has("text") || texts.length > 0;
  const pen = ui.current;
  const has = (set: Set<string>) => [...types].some((t) => set.has(t));
  const shapes = sel.filter((e) => e.type !== "text");
  const value = <K extends keyof Pen, T>(get: (e: ExcalidrawElement) => T | undefined, key: K, els = sel) =>
    common(els, get, pen[key] as unknown as T);

  const stroke = value((e) => e.strokeColor, "strokeColor");
  const fill = value((e) => e.backgroundColor, "backgroundColor", shapes);
  const press = (action: string, v?: unknown) => (e: PressEvent) => {
    run(action, v);
    onPointerDone(e);
  };

  return (
    <div className="space-y-5">
      {!(types.size === 1 && (types.has("image") || types.has("frame"))) && (
        <Section label={hasText && types.size === 1 ? "Text colour" : "Stroke"}>
          <Swatches colors={STROKES} value={stroke} onPick={(c, e) => press("changeStrokeColor", { currentItemStrokeColor: c })(e)} />
          <CustomColour value={stroke} onPick={(c) => run("changeStrokeColor", { currentItemStrokeColor: c })} label="Custom stroke colour" />
        </Section>
      )}

      {has(SHAPES_WITH_FILL) && (
        <Section label="Fill">
          <Swatches colors={FILLS} value={fill} onPick={(c, e) => press("changeBackgroundColor", { currentItemBackgroundColor: c })(e)} />
          <CustomColour value={fill} onPick={(c) => run("changeBackgroundColor", { currentItemBackgroundColor: c })} label="Custom fill colour" />
          {fill !== "transparent" && (
            <Segmented
              label="Fill pattern"
              value={value((e) => e.fillStyle, "fillStyle", shapes)}
              options={[
                ["solid", "Solid", <FillGlyph key="s" kind="solid" />],
                ["hachure", "Hatched", <FillGlyph key="h" kind="hachure" />],
                ["cross-hatch", "Cross-hatched", <FillGlyph key="x" kind="cross" />],
              ]}
              onPick={(v, e) => press("changeFillStyle", v)(e)}
            />
          )}
        </Section>
      )}

      {has(SHAPES_WITH_STROKE_WIDTH) && (
        <Section label="Line">
          <Segmented
            label="Line weight"
            value={value((e) => e.strokeWidth, "strokeWidth")}
            options={[
              [1, "Fine", <LineGlyph key="1" w={1} />],
              [2, "Medium", <LineGlyph key="2" w={2.2} />],
              [4, "Heavy", <LineGlyph key="4" w={4} />],
            ]}
            onPick={(v, e) => press("changeStrokeWidth", v)(e)}
          />
          {has(SHAPES_WITH_LINE_STYLE) && (
            <Segmented
              label="Line pattern"
              value={value((e) => e.strokeStyle, "strokeStyle")}
              options={[
                ["solid", "Solid", <LineGlyph key="s" w={1.6} />],
                ["dashed", "Dashed", <LineGlyph key="d" w={1.6} dash="5 3" />],
                ["dotted", "Dotted", <LineGlyph key="o" w={1.8} dash="0.1 3.4" />],
              ]}
              onPick={(v, e) => press("changeStrokeStyle", v)(e)}
            />
          )}
          {has(SHAPES_WITH_LINE_STYLE) && (
            <Segmented
              label="Line character"
              value={value((e) => e.roughness, "roughness")}
              options={[
                [0, "Clean", <WaveGlyph key="0" amp={0} />],
                [1, "Sketched", <WaveGlyph key="1" amp={1.3} />],
                [2, "Rough", <WaveGlyph key="2" amp={2.6} />],
              ]}
              onPick={(v, e) => press("changeSloppiness", v)(e)}
            />
          )}
        </Section>
      )}

      {has(SHAPES_WITH_CORNERS) && (
        <Section label="Corners">
          <Segmented
            label="Corners"
            value={value((e) => (e.roundness ? "round" : "sharp"), "roundness")}
            options={[
              ["sharp", "Square", <CornerGlyph key="s" round={false} />],
              ["round", "Rounded", <CornerGlyph key="r" round />],
            ]}
            onPick={(v, e) => press("changeRoundness", v)(e)}
          />
        </Section>
      )}

      {types.has("arrow") && (
        <Section label="Arrow">
          <Segmented
            label="Arrow path"
            value={value((e) => (e.type === "arrow" ? ("elbowed" in e && e.elbowed ? "elbow" : e.roundness ? "round" : "sharp") : undefined), "arrowType")}
            options={[
              ["sharp", "Straight", <PathGlyph key="s" d="M4 15 16 5" />],
              ["round", "Curved", <PathGlyph key="r" d="M4 15C6 6 12 13 16 5" />],
              ["elbow", "Elbow", <PathGlyph key="e" d="M4 15V9h12V5" />],
            ]}
            onPick={(v, e) => press("changeArrowType", v)(e)}
          />
          <div className="grid grid-cols-2 gap-2">
            <ArrowheadSelect
              label="Start"
              value={value((e) => (e.type === "arrow" ? e.startArrowhead : undefined), "startArrowhead")}
              onPick={(type) => run("changeArrowhead", { position: "start", type })}
            />
            <ArrowheadSelect
              label="End"
              value={value((e) => (e.type === "arrow" ? e.endArrowhead : undefined), "endArrowhead")}
              onPick={(type) => run("changeArrowhead", { position: "end", type })}
            />
          </div>
        </Section>
      )}

      {hasText && (
        <Section label="Text">
          <Segmented
            label="Typeface"
            value={value((e) => (e.type === "text" ? e.fontFamily : undefined), "fontFamily", texts.length ? texts : sel)}
            options={[
              [6, "Sans", <span key="6" style={{ fontFamily: "Nunito" }}>Sans</span>],
              [5, "Hand", <span key="5" style={{ fontFamily: "Excalifont" }}>Hand</span>],
              [8, "Mono", <span key="8" style={{ fontFamily: "Comic Shanns, monospace" }}>Mono</span>],
            ]}
            onPick={(v, e) => press("changeFontFamily", { currentItemFontFamily: v })(e)}
          />
          <Segmented
            label="Text size"
            value={value((e) => (e.type === "text" ? e.fontSize : undefined), "fontSize", texts.length ? texts : sel)}
            options={[
              [16, "Small", "S"],
              [20, "Medium", "M"],
              [28, "Large", "L"],
              [36, "Extra large", "XL"],
            ]}
            onPick={(v, e) => press("changeFontSize", v)(e)}
          />
          <Segmented
            label="Alignment"
            value={value((e) => (e.type === "text" ? e.textAlign : undefined), "textAlign", texts.length ? texts : sel)}
            options={[
              ["left", "Align left", <Icon key="l" name="textLeft" size={18} />],
              ["center", "Align centre", <Icon key="c" name="textCenter" size={18} />],
              ["right", "Align right", <Icon key="r" name="textRight" size={18} />],
            ]}
            onPick={(v, e) => press("changeTextAlign", v)(e)}
          />
          {texts.some((t) => t.type === "text" && t.containerId) && (
            <Segmented
              label="Position in shape"
              value={common(texts, (e) => (e.type === "text" ? e.verticalAlign : undefined), "middle")}
              options={[
                ["top", "Top", <Icon key="t" name="valignTop" size={18} />],
                ["middle", "Middle", <Icon key="m" name="valignMiddle" size={18} />],
                ["bottom", "Bottom", <Icon key="b" name="valignBottom" size={18} />],
              ]}
              onPick={(v, e) => press("changeVerticalAlign", v)(e)}
            />
          )}
        </Section>
      )}

      <Section label="Opacity">
        <Opacity value={value((e) => e.opacity, "opacity")} onChange={(v) => run("changeOpacity", v)} />
      </Section>

      {sel.length > 0 && <Arrange selected={sel} press={press} />}
    </div>
  );
}

function Arrange({ selected, press }: { selected: readonly ExcalidrawElement[]; press: (a: string, v?: unknown) => (e: PressEvent) => void }) {
  const many = selected.length > 1;
  const grouped = selected.some((e) => e.groupIds.length > 0);
  const locked = selected.every((e) => e.locked);
  const tool = (icon: IconName, label: string, action: string, shortcut?: string) => (
    <IconButton key={action} icon={icon} label={label} shortcut={shortcut} tooltip="top" onPress={press(action)} />
  );
  return (
    <div className="space-y-5 border-t border-rule pt-5">
      <Section label="Layer">
        <div className="flex gap-0.5">
          {tool("backmost", "Send to back", "sendToBack", `${MOD}${SHIFT}[`)}
          {tool("backward", "Send backward", "sendBackward", `${MOD}[`)}
          {tool("forward", "Bring forward", "bringForward", `${MOD}]`)}
          {tool("front", "Bring to front", "bringToFront", `${MOD}${SHIFT}]`)}
        </div>
      </Section>
      {many && (
        <Section label="Align">
          <div className="flex flex-wrap gap-0.5">
            {tool("alignLeft", "Align left edges", "alignLeft", `${MOD}${SHIFT}←`)}
            {tool("alignCenterH", "Align centres", "alignHorizontallyCentered")}
            {tool("alignRight", "Align right edges", "alignRight", `${MOD}${SHIFT}→`)}
            {tool("alignTop", "Align top edges", "alignTop", `${MOD}${SHIFT}↑`)}
            {tool("alignCenterV", "Align middles", "alignVerticallyCentered")}
            {tool("alignBottom", "Align bottom edges", "alignBottom", `${MOD}${SHIFT}↓`)}
            {selected.length > 2 && tool("distributeH", "Space evenly across", "distributeHorizontally", `${ALT}H`)}
            {selected.length > 2 && tool("distributeV", "Space evenly down", "distributeVertically", `${ALT}V`)}
          </div>
        </Section>
      )}
      <Section label="Actions">
        <div className="flex flex-wrap gap-0.5">
          {tool("duplicate", "Duplicate", "duplicateSelection", `${MOD}D`)}
          {many && !grouped && tool("group", "Group", "group", `${MOD}G`)}
          {grouped && tool("ungroup", "Ungroup", "ungroup", `${MOD}${SHIFT}G`)}
          {tool("flipH", "Flip horizontally", "flipHorizontal", `${SHIFT}H`)}
          {tool("flipV", "Flip vertically", "flipVertical", `${SHIFT}V`)}
          {tool("link", "Add link", "hyperlink", `${MOD}K`)}
          {tool(locked ? "unlock" : "lock", locked ? "Unlock" : "Lock in place", "toggleElementLock", `${MOD}${SHIFT}L`)}
          <IconButton icon="trash" label="Delete" shortcut="Del" tooltip="top" className="text-danger" onPress={press("deleteSelectedElements")} />
        </div>
      </Section>
    </div>
  );
}

/** Shown with nothing selected: settings for the board itself. */
function BoardSection({ ui, run }: { ui: EditorUi; run: Run }) {
  return (
    <div className="space-y-5">
      <Section label="Board background">
        <Swatches
          colors={BACKGROUNDS}
          value={ui.background}
          onPick={(c) => run("changeViewBackgroundColor", { viewBackgroundColor: c })}
        />
        <CustomColour value={ui.background} onPick={(c) => run("changeViewBackgroundColor", { viewBackgroundColor: c })} label="Custom background colour" />
      </Section>
      <Section label="Guides">
        <Toggle label="Show grid" hint={`${MOD}'`} on={ui.gridOn} onChange={() => run("gridMode")} />
        <Toggle label="Snap to objects" hint={`${ALT}S`} on={ui.snapOn} onChange={() => run("objectsSnapMode")} />
      </Section>
      <p className="text-[13px] leading-5 text-muted">
        Select something to change how it looks, or pick a tool to set the style of what you draw next.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Section({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-[12px] leading-4 font-medium text-muted">
        {label}
      </h3>
      {children}
    </section>
  );
}

function Swatches({
  colors,
  value,
  onPick,
}: {
  colors: readonly (readonly [string, string])[];
  value: string | null;
  onPick(color: string, e: PressEvent): void;
}) {
  return (
    <div className="grid grid-cols-5 gap-1.5" role="group">
      {colors.map(([c, name]) => {
        const on = value?.toLowerCase() === c;
        return (
          <AriaButton
            key={c}
            aria-label={name}
            aria-pressed={on}
            onPress={(e) => onPick(c, e)}
            className={`relative h-7 rounded-[3px] border outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-ink ${
              on ? "border-ink/30 ring-2 ring-ink ring-offset-2 ring-offset-bed" : "border-ink/15 data-[hovered]:border-ink/50"
            }`}
            style={{ background: c === "transparent" ? "var(--plate)" : c }}
          >
            {c === "transparent" && (
              <svg viewBox="0 0 10 10" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
                <path d="M0 10 10 0" stroke="var(--danger)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
              </svg>
            )}
          </AriaButton>
        );
      })}
    </div>
  );
}

function CustomColour({ value, onPick, label }: { value: string | null; onPick(c: string): void; label: string }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#fbfbf8";
  return (
    <label className="flex h-7 cursor-pointer items-center gap-2 text-[12px] text-muted hover:text-ink">
      <input
        type="color"
        aria-label={label}
        value={hex}
        onChange={(e) => onPick(e.target.value)}
        className="size-5 cursor-pointer appearance-none rounded-[3px] border border-ink/20 bg-transparent p-0 [&::-webkit-color-swatch]:rounded-[2px] [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
      />
      <span className="font-medium">{value === null ? "Mixed" : value === "transparent" ? "None" : value.toUpperCase()}</span>
    </label>
  );
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T | null;
  options: [T, string, ReactNode][];
  onPick(v: T, e: PressEvent): void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-[4px] bg-bed-2 p-0.5">
      {options.map(([v, name, glyph]) => {
        const on = value === v;
        return (
          <AriaButton
            key={String(v)}
            aria-label={name}
            aria-pressed={on}
            onPress={(e) => onPick(v, e)}
            className={`grid h-7 flex-1 place-items-center rounded-[3px] text-[12px] font-semibold outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink ${
              on ? "bg-plate text-ink shadow-[0_0_0_1px_var(--rule)]" : "text-muted data-[hovered]:text-ink"
            }`}
          >
            {glyph}
          </AriaButton>
        );
      })}
    </div>
  );
}

function Opacity({ value, onChange }: { value: number | null; onChange(v: number): void }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={0}
        max={100}
        step={10}
        value={value ?? 100}
        aria-label="Opacity"
        aria-valuetext={value === null ? "Mixed" : `${value}%`}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-rule accent-[var(--ink)] [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[3px] [&::-webkit-slider-thumb]:bg-ink"
      />
      <span className="w-9 text-right text-[12px] font-medium text-muted">{value === null ? "–" : `${value}%`}</span>
    </div>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange(): void }) {
  return (
    <label className="flex h-8 cursor-pointer items-center gap-2.5 text-[13px]">
      <input type="checkbox" role="switch" checked={on} onChange={onChange} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="relative h-4 w-7 shrink-0 rounded-[3px] border border-ink/40 bg-plate transition-colors peer-checked:border-ink peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink after:absolute after:top-[2px] after:left-[2px] after:size-2.5 after:rounded-[2px] after:bg-ink/60 after:transition-transform peer-checked:after:translate-x-3 peer-checked:after:bg-highlight"
      />
      <span className="flex-1">{label}</span>
      {hint && <kbd className="text-[11px] text-muted">{hint}</kbd>}
    </label>
  );
}

const ARROWHEADS: [string | null, string][] = [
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

function ArrowheadSelect({ label, value, onPick }: { label: string; value: string | null; onPick(v: string | null): void }) {
  return (
    <label className="space-y-1">
      <span className="block text-[12px] text-muted">{label}</span>
      <select
        value={value ?? ""}
        onChange={(e) => onPick(e.target.value || null)}
        className="h-8 w-full rounded-[4px] border border-rule bg-plate px-2 text-[13px] text-ink focus:border-ink focus:outline-none"
      >
        {ARROWHEADS.map(([v, name]) => (
          <option key={name} value={v ?? ""}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

// Glyphs drawn for the controls they describe.
function LineGlyph({ w, dash }: { w: number; dash?: string }) {
  return (
    <svg width="28" height="12" aria-hidden="true">
      <path d="M2 6h24" stroke="currentColor" strokeWidth={w} strokeDasharray={dash} strokeLinecap={dash ? "round" : "butt"} />
    </svg>
  );
}
function WaveGlyph({ amp }: { amp: number }) {
  const d = amp ? `M2 7 C 7 ${7 - amp * 2}, 9 ${7 + amp * 2}, 14 7 S 21 ${7 - amp * 2}, 26 ${7 + amp / 2}` : "M2 7h24";
  return (
    <svg width="28" height="14" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.6" fill="none" />
    </svg>
  );
}
function CornerGlyph({ round }: { round: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d={round ? "M3 15V9a6 6 0 0 1 6-6h6" : "M3 15V3h12"} stroke="currentColor" strokeWidth="1.6" fill="none" />
    </svg>
  );
}
function PathGlyph({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.6" fill="none" />
    </svg>
  );
}
function FillGlyph({ kind }: { kind: "solid" | "hachure" | "cross" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="2.5" y="2.5" width="13" height="13" fill={kind === "solid" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.2" />
      {kind !== "solid" && <path d="M2.5 9.5l7-7M2.5 15.5l13-13M8.5 15.5l7-7" stroke="currentColor" strokeWidth="1" />}
      {kind === "cross" && <path d="M8.5 2.5l7 7M2.5 2.5l13 13M2.5 8.5l7 7" stroke="currentColor" strokeWidth="1" />}
    </svg>
  );
}
