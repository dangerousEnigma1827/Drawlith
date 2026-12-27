"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject, useMemo } from "react";
import { Button as AriaButton, Dialog, DialogTrigger, Popover, TooltipTrigger, type PressEvent } from "react-aria-components";
import { useTheme } from "@/lib/theme";
import { Tip } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";
import type { EditorUi, Pen, ViewStore } from "../editor-ui";
import { canFit, modeOf, spills, type FitMode } from "../autosize";
import { isNoteDecoration, NOTE_COLORS, selectedNote } from "../sticky-note";
import { canRound } from "../finish";
import { isTextBox, selectedContainer } from "../containers";
import { ALT, MOD, SHIFT } from "./keys";
import { lookOf, textLookOf } from "../look";
import { SavedStyles, TextStyles } from "./style-roller";
import { changePreferences, readPreferences, usePreferences, type NewKind } from "@/lib/preferences";
import { kindOfTool, newStyleFrom, startsLike, styleOfElement, withNewStyle } from "../new-styles";
import { offerUndo } from "./undo-notice";
import { frameFillOf, fxOf } from "../effects";
import { finishFor, finishOf, finishScope, type Finish } from "../finish-switch";
import { isFrame } from "../frames";
import { GradientControl, MarkControls, PictureControls, ShadowControl, TextEffects } from "./effect-controls";
import { FrameControls, FrameSizes } from "./frame-controls";
import { Options, Section, type Run } from "./panel-parts";
import { CornerControl, OpacityControl } from "./finish-controls";
import { LineSpacingControl, MoreTypefaces, SizeControl, TypefaceControl } from "./text-controls";
import { PositionControls } from "./position-controls";
import { SpacingControls } from "./spacing-controls";
import { isCodeOnly, isRichBlock, richOf } from "@/features/docs/rich-flatten";
import { isHiddenBox, shapeById, shapeLabel, shapeOf } from "../shapes";
import { huesOf, useBoardPalette, type Hue } from "../palette";
import { ComponentControls } from "./component-controls";
import { fillColorOf, fillModeOf, type FillChange, type FillMode } from "../fill";
import { HIGHLIGHT_COLORS, HIGHLIGHT_SIZES, isHighlight, sizeOf, type Highlighter, type HighlightSize } from "../highlighter";

/** A colour, its name, and how it looks here if the theme shows it differently. */
export type Swatch = readonly [string, string, string?];

const SHADE_NAMES = ["pale", "light", "", "deep"];
const shadeName = (hue: string, i: number) => (SHADE_NAMES[i] ? `${hue}, ${SHADE_NAMES[i]}` : hue);

/** The colours of this board's palette, by use. */
export function useColours() {
  const palette = useBoardPalette();
  const [theme] = useTheme();
  return useMemo(() => {
    const hues = huesOf(palette);
    return {
      hues,
      /** Inks for lines and text. */
      strokes: hues.map((h): Swatch => (h.name === "Grey" ? (theme === "dark" ? [h.shades[3], "White", "#d5d4d0"] : [h.shades[3], "Black", h.shades[3]]) : [h.shades[2], h.name])),
      /** Fills: each hue as itself, drawn exactly as shown. Picking one offers its pale to deep shades. "None" is a fill mode. */
      fills: [["#ffffff", "White"], ["#adb5bd", "Grey"], ...hues.filter((h) => h.name !== "Brown" && h.name !== "Grey").map((h): Swatch => [h.shades[2], h.name])] as Swatch[],
    };
  }, [palette, theme]);
}

export { BACKGROUNDS } from "@/lib/preferences";

const WITH_FILL = new Set(["rectangle", "diamond", "ellipse", "freedraw", "line", "embeddable", "iframe"]);
const WITH_LINE = new Set(["rectangle", "diamond", "ellipse", "freedraw", "arrow", "line", "embeddable", "iframe"]);
const WITH_LINE_STYLE = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "embeddable", "iframe"]);
const WITH_CORNERS = new Set(["rectangle", "diamond", "line", "image", "embeddable", "iframe"]);
export const DRAWING_TOOLS = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "freedraw", "text"]);
const TYPE_NAMES: Record<string, string> = {
  rectangle: "Rectangle",
  diamond: "Diamond",
  ellipse: "Ellipse",
  arrow: "Arrow",
  line: "Line",
  freedraw: "Drawing",
  text: "Text",
  image: "Image",
  frame: "Frame",
  magicframe: "Frame",
  embeddable: "Embed",
  iframe: "Embed",
};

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

/** What the selection (or the next shape) is, and the style values the controls show. */
function styleModel(ui: EditorUi, all: ReadonlyMap<string, ExcalidrawElement>) {
  // A library shape's hidden text box is not styled; the shape's outline is.
  const sel = ui.selected.filter((e) => !isHiddenBox(e));
  const armed = ui.tool.startsWith("shape:") ? shapeById(ui.tool.slice(6)) : undefined;
  const types = new Set(sel.length ? sel.map((e) => e.type) : DRAWING_TOOLS.has(ui.tool) ? [ui.tool] : armed ? [armed.native ?? "line"] : []);
  const texts = ui.selected.flatMap((e) => {
    if (e.type === "text") return [e];
    const bound = e.boundElements?.find((b) => b.type === "text");
    const t = bound && all.get(bound.id);
    return t ? [t] : [];
  });
  const pen = ui.current;
  const shapes = sel.filter((e) => e.type !== "text");
  // A shape's decoration (a check mark, a cylinder's rim) is never filled, so it doesn't make the fill "mixed".
  const fills = shapes.filter((e) => !(e.customData as { drawlithShapePart?: boolean } | undefined)?.drawlithShapePart);
  const value = <K extends keyof Pen, T>(get: (e: ExcalidrawElement) => T | undefined, key: K, els: readonly ExcalidrawElement[] = sel) =>
    common(els, get, pen[key] as unknown as T);
  const has = (set: Set<string>) => [...types].some((t) => set.has(t));
  const onlyMedia = types.size > 0 && [...types].every((t) => t === "image" || t === "frame" || t === "magicframe");
  const hasText = types.has("text") || texts.length > 0;
  return {
    /** A selected sticky note is styled as a note: paper colour and text, not as its parts. */
    note: selectedNote(sel),
    /** A selected note or text box: a container whose texts, paper and border are styled apart. */
    box: selectedContainer(sel, [...all.values()]),
    /** Highlighter strokes are styled as a marker: its colour and thickness. */
    highlights: sel.length > 0 && sel.every(isHighlight),
    /** Regular polygons from the library, whose sides can be changed. */
    polygons: sel.filter((e) => shapeOf(e)?.sides),
    /** Library outlines are lines; rounding a line's corners would melt the shape into a blob. */
    outlines: sel.some((e) => e.type === "line" && shapeOf(e)),
    /** What copying this style would copy. */
    look: sel.length ? lookOf(sel, [...all.values()]) : null,
    sel,
    types,
    texts,
    textEls: texts.length ? texts : sel,
    /** Shapes with text in them. A library shape's is in its hidden box, which is left out of `sel`. */
    fitting: ui.selected.filter(canFit),
    shapes,
    pen,
    value,
    has,
    onlyMedia,
    hasText,
    textOnly: types.size === 1 && types.has("text"),
    stroke: value((e) => e.strokeColor, "strokeColor"),
    fill: value((e) => e.backgroundColor, "backgroundColor", fills),
    fillMode: common<FillMode>(fills, fillModeOf, fillModeOf(pen)),
    fillColor: common(fills, (e) => fillColorOf(e) ?? "transparent", fillColorOf(pen) ?? "transparent"),
    fillPattern: common(fills, (e) => (e.fillStyle === "solid" ? undefined : e.fillStyle), pen.fillStyle === "solid" ? "hachure" : pen.fillStyle),
    width: value((e) => e.strokeWidth, "strokeWidth"),
    /** A note's shadow keeps its own faintness, so it doesn't make the opacity "mixed". */
    opacity: value((e) => (isNoteDecoration(e) ? undefined : e.opacity), "opacity"),
    textInk: common(texts, (e) => e.strokeColor, null as string | null),
  };
}
type Model = ReturnType<typeof styleModel>;

/**
 * Style controls that appear where the work is: under the selection, or above the tray while a
 * drawing tool is active ("next shape"). Each group opens a small labelled panel.
 */
export function StyleBar({
  ui,
  all,
  run,
  view,
  pressed,
  narrow,
  left: leftPanel,
  right: rightPanel,
  onDone,
  onLibrary,
  onShowPanel,
  highlighter,
  fileUrl,
}: {
  ui: EditorUi;
  /** Every element by id, to find text bound inside selected shapes. */
  all: ReadonlyMap<string, ExcalidrawElement>;
  run: Run;
  view: ViewStore;
  /** Where the board was last pressed: the bar never opens there, under a double-click. */
  pressed: RefObject<{ x: number; y: number } | null>;
  narrow: boolean;
  /** Width taken by the panels open at each side: the bar stays between them. */
  left: number;
  right: number;
  /** After a pointer choice, give the keyboard back to the canvas. */
  onDone(): void;
  onLibrary(): void;
  /** Offered when the properties panel can be shown but is hidden. */
  onShowPanel?: () => void;
  /** The highlighter's settings, offered while it is the tool. */
  highlighter?: Highlighter;
  /** A picture's file, to preview looks on. */
  fileUrl(id: string): string | undefined;
}) {
  const setOpacity = (value: number, done: boolean) => run("drawlith:opacity", { value, done });
  const v = useSyncExternalStore(view.subscribe, view.get, view.get);
  const ref = useRef<HTMLDivElement>(null);
  const sel = ui.selected;
  const docked = narrow || !sel.length;

  // Follow the selection without re-rendering the editor: write the position straight to the DOM.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Docked, the bar is placed by its classes; a position left from following a selection would push it off screen.
    if (docked) return void (el.style.transform = el.style.maxWidth = "");
    // Before measuring: a bar wider than the room between the panels scrolls inside.
    el.style.maxWidth = `${v.width - leftPanel - rightPanel - 24}px`;
    const b = bounds(sel);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = (b.x1 + v.scrollX) * v.zoom;
    const right = (b.x2 + v.scrollX) * v.zoom;
    const top = (b.y1 + v.scrollY) * v.zoom;
    const bottom = (b.y2 + v.scrollY) * v.zoom;
    const below = bottom + 20;
    const above = top - h - 44; // clear the rotation handle
    const x = Math.max(leftPanel + 12, Math.min((left + right) / 2 - w / 2, v.width - rightPanel - w - 12));
    // No room beside a tall selection: over its top, or its bottom if the top is where you clicked.
    const at = pressed.current;
    const onTop = !at || at.y > 64 + h + 8 || at.x < x - 8 || at.x > x + w + 8 ? 64 : v.height - 96 - h;
    // A selection scrolled away above the top leaves the bar at the edge, under the top controls.
    const y = below + h < v.height - 96 ? Math.max(below, 64) : above > 64 ? above : onTop;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  });

  const m = styleModel(ui, all);
  const newStyle = useNewStyle(ui);
  const marker = ui.tool === "highlighter" && !sel.length ? highlighter : undefined;
  const framing = ui.tool === "frame" && !sel.length;
  const frame = oneFrame(m.sel);
  if ((!m.types.size && !marker && !framing) || (v.busy && !docked)) return null;
  const note = m.note;
  const anyStyle = !m.onlyMedia || m.has(WITH_FILL) || m.has(WITH_LINE) || m.types.has("arrow") || m.hasText;

  const position = docked
    ? narrow
      ? "fixed inset-x-2 bottom-[76px] mx-auto w-fit max-w-[calc(100vw-16px)]"
      : "fixed bottom-[84px] mx-auto w-fit"
    : "absolute top-0 left-0";

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={sel.length ? "Style of the selection" : "Style of the next shape"}
      // Used while writing, it leaves the text open (see text-format.ts).
      data-words
      style={docked && !narrow ? { left: leftPanel, right: rightPanel } : undefined}
      className={`properties-content rise pointer-events-auto z-20 flex items-center gap-0.5 overflow-x-auto rounded-[12px] bg-inst p-1 text-on-inst shadow-inst [scrollbar-width:none] ${position}`}
    >
      {!sel.length && <span className="shrink-0 px-2.5 text-[13px] text-on-inst-muted">{marker ? "Highlighter" : framing ? "New frame" : "Next shape"}</span>}
      {marker && (
        <Pop label="Highlighter settings" face={<Dot color={marker.color} />} onDone={onDone}>
          <MarkerControls value={marker} onChange={(next) => run("drawlith:highlighter", next)} />
        </Pop>
      )}

      {framing && (
        <Pop label="Frame size" face={<span className="text-[14px] font-medium">Size</span>} onDone={onDone} wide>
          <FrameSizes run={run} />
        </Pop>
      )}
      {frame && (
        <Pop label="Frame" face={<Icon name="present" />} onDone={onDone} wide>
          <FrameControls frame={frame} all={[...all.values()]} run={run} />
          <ColorPicker title="Background" colors={FRAME_FILLS} value={frameFillOf(frame) ?? "transparent"} onPick={(value) => run("drawlith:fx", { change: { kind: "frame", value }, done: true })} />
        </Pop>
      )}

      {note && (
        <Pop label="Note colour" face={<Dot color={note.note.backgroundColor} />} onDone={onDone}>
          <NoteControls m={m} run={run} />
        </Pop>
      )}
      {m.highlights && (
        <Pop label="Highlight" face={<Dot color={m.stroke} />} onDone={onDone}>
          <HighlightControls m={m} run={run} />
        </Pop>
      )}
      {m.box && (
        <Pop label="Text colour and border" face={<span className="text-[15px] leading-none font-semibold" style={{ textDecoration: "underline", textDecorationColor: m.textInk ?? undefined, textDecorationThickness: 3 }}>A</span>} onDone={onDone}>
          <BoxInk m={m} run={run} />
          <BoxBorder m={m} run={run} />
        </Pop>
      )}
      {!note && !m.box && !m.highlights && !m.onlyMedia && !framing && (
        <Pop label={m.textOnly ? "Text colour" : "Stroke colour"} face={<InkDot color={m.stroke} />} onDone={onDone}>
          <StrokeControls m={m} run={run} />
          {hasLabel(m) && <BoxInk m={m} run={run} />}
        </Pop>
      )}
      {!note && !m.highlights && m.has(WITH_FILL) && (
        <Pop label="Fill" face={<Dot color={m.fill} />} onDone={onDone}>
          <FillControls m={m} run={run} />
          <FillGradient m={m} run={run} />
        </Pop>
      )}
      {!note && !m.highlights && m.has(WITH_LINE) && (
        <Pop label="Line" face={<LineGlyph w={m.width === null ? 2 : Math.min(m.width, 4) * 1.1} />} onDone={onDone}>
          <LineControls m={m} run={run} />
          <CornerControls m={m} run={run} />
        </Pop>
      )}
      {!note && m.types.has("arrow") && (
        <Pop label="Arrow" face={<Icon name="arrow" />} onDone={onDone}>
          <ArrowControls m={m} run={run} />
        </Pop>
      )}
      {m.hasText && (
        <Pop label="Text" face={<span className="text-[15px] leading-none font-semibold">Aa</span>} onDone={onDone}>
          <TextControls m={m} run={run} />
          <TextExtras m={m} run={run} />
        </Pop>
      )}
      {sel.length > 0 && sel.every((e) => e.type === "image") && (
        <Pop label="Look and shape" face={<Icon name="palette" />} onDone={onDone} wide>
          <PictureControls selected={sel} url={fileUrl} run={run} />
        </Pop>
      )}

      {sel.length > 0 && !ui.editingText && (
        <>
          {anyStyle && <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-inst-rule" />}
          {m.box && <Act icon="pen" label="Edit text" shortcut="Enter" hint="Or double-click the text." onPress={() => run("drawlith:editText")} />}
          {m.box && isTextBox(m.box) && <Act icon="plus" label="Add text" hint="Another text in this box, below what is there." onPress={() => run("drawlith:addText")} />}
          {sel.length === 1 && sel[0].type === "image" && <Act icon="crop" label="Crop" hint={CROP_HINT} onPress={() => run("cropEditor")} />}
          {sel.length === 1 && sel[0].type === "image" && <Act icon="image" label="Replace image" hint="Another picture in the same place, size and style." onPress={() => run("drawlith:replaceImage")} />}
          {m.look && <Act icon="roller" label="Copy this style to others" onPress={() => run("drawlith:roller")} />}
          <Act icon="duplicate" label="Duplicate" shortcut={`${MOD}D`} onPress={() => run("duplicateSelection")} />
          <Act icon="trash" label="Delete" shortcut="Del" onPress={() => run("deleteSelectedElements")} />
          <Pop label="More" face={<Icon name="more" />} onDone={onDone} wide>
            <Arrange selected={sel} editingGroup={ui.editingGroup} run={run} onLibrary={onLibrary} newStyle={newStyle} />
            <OpacityControl value={m.opacity} onChange={setOpacity} />
            <PositionControls selected={sel} all={[...all.values()]} run={run} />
            <ShadowControl selected={sel} run={run} />
          </Pop>
        </>
      )}
      {!sel.length && !marker && !framing && (
        <Pop label="Opacity" face={<span className="text-[13px] font-medium tabular-nums">{m.pen.opacity}%</span>} onDone={onDone}>
          <OpacityControl value={m.pen.opacity} onChange={setOpacity} />
        </Pop>
      )}
      {newStyle && !sel.length && !marker && !framing && <Act icon={newStyle.icon} label={newStyle.label} hint={newStyle.hint} onPress={newStyle.act} />}
      {onShowPanel && <Act icon="sliders" label="Show properties" hint="Every property of the selection, in a panel on the right." onPress={onShowPanel} />}
    </div>
  );
}

/**
 * Every property of the selection laid open on the right, so frequent changes are one click away.
 * The floating bar stays for quick changes near the work.
 */
export function PropertiesPanel({
  ui,
  all,
  run,
  onMinimize,
  onHide,
  onLibrary,
  onDone,
  highlighter,
  fileUrl,
}: {
  ui: EditorUi;
  all: ReadonlyMap<string, ExcalidrawElement>;
  run: Run;
  /** Away to the edge of the screen, the style bar with it. */
  onMinimize(e: PressEvent): void;
  onHide(): void;
  onLibrary(): void;
  /** After a pointer choice, give the keyboard back to the canvas (so R, T and the rest work). */
  onDone(): void;
  /** The highlighter's settings, shown while it is the tool. */
  highlighter: Highlighter;
  fileUrl(id: string): string | undefined;
}) {
  const m = styleModel(ui, all);
  const newStyle = useNewStyle(ui);
  const marker = ui.tool === "highlighter" && !ui.selected.length;
  const setOpacity = (value: number, done: boolean) => run("drawlith:opacity", { value, done });
  const framing = ui.tool === "frame" && !ui.selected.length;
  const frame = oneFrame(m.sel);
  if (!m.types.size && !marker && !framing) return null;
  const sel = m.sel;
  const writing = ui.editingText;
  const picture = sel.length === 1 && sel[0].type === "image";
  // Words matter most in a text, a note or a text box; in a shape or on an arrow, the shape's own style does.
  const textFirst = m.textOnly || !!m.box;
  const text = m.hasText && <TextControls m={m} run={run} />;
  const opacity = <OpacityControl value={sel.length ? m.opacity : m.pen.opacity} onChange={setOpacity} />;
  const position = sel.length > 0 && <PositionControls selected={ui.selected} all={[...all.values()]} run={run} />;
  const arrange = sel.length > 0 && <Arrange selected={sel} editingGroup={ui.editingGroup} run={run} onLibrary={onLibrary} newStyle={newStyle} />;
  const kinds = [...new Set(sel.map((e) => TYPE_NAMES[e.type] ?? "Item"))];
  const title = marker
    ? "Highlighter"
    : framing
    ? "New frame"
    : m.highlights
    ? sel.length === 1 ? "Highlight" : `${sel.length} highlights`
    : m.note
    ? "Sticky note"
    : m.box && isTextBox(m.box)
    ? "Text box"
    : !sel.length
    ? `Next ${(TYPE_NAMES[ui.tool] ?? "shape").toLowerCase()}`
    : oneShape(sel)
    ? shapeLabel(oneShape(sel)!)!
    : sel.length === 1
      ? (sel[0].customData as { drawlithTextBox?: boolean } | undefined)?.drawlithTextBox
        ? "Text box"
        : isRichBlock(sel[0])
          ? isCodeOnly(richOf(sel[0])!.doc) ? "Code block" : "Rich text"
          : kinds[0]
      : kinds.length === 1
        ? `${sel.length} ${kinds[0].toLowerCase()}s`
        : `${sel.length} items`;
  return (
    <aside
      aria-label="Properties"
      // Used while writing, it leaves the text open (see text-format.ts), and the engine leaves it the focus.
      data-words
      onKeyDown={(e) => {
        if (!writing) return;
        e.stopPropagation();
        if (e.key === "Escape") requestAnimationFrame(onDone);
      }}
      onPointerUp={(e) => {
        if (!(e.target as HTMLElement).closest("input, textarea, select")) requestAnimationFrame(onDone);
      }}
      className="properties-content rise pointer-events-auto flex max-h-full w-[288px] flex-col overflow-hidden rounded-[12px] border border-rule bg-paper text-ink shadow-doc"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule pr-1.5 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</h2>
        {sel.length > 0 && !writing && (
          <>
            {m.look && <PanelAct icon="roller" label="Copy this style to others" shortcut={`${MOD}${ALT}C`} hint="Then click the shapes that should look like this. The keys copy it for pasting instead." onPress={() => run("drawlith:roller")} />}
            <PanelAct icon="duplicate" label="Duplicate" shortcut={`${MOD}D`} onPress={() => run("duplicateSelection")} />
            <PanelAct icon="trash" label="Delete" shortcut="Del" onPress={() => run("deleteSelectedElements")} />
          </>
        )}
        <PanelAct icon="minus" label="Minimize properties" shortcut={`${ALT}2`} hint="Also puts the style bar away. A tab at the edge brings them back." onPress={onMinimize} />
        <PanelAct icon="close" label="Hide properties" hint="The style bar beside the selection stays. Bring the panel back from its last button." onPress={onHide} />
      </header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {marker ? (
          <MarkerControls value={highlighter} onChange={(next) => run("drawlith:highlighter", next)} />
        ) : framing ? (
          <FrameSizes run={run} />
        ) : writing ? (
          // Only what can change while the text is open: it is not selected, so it can't be moved or arranged.
          <>
            <StrokeControls m={m} run={run} />
            {text}
            {opacity}
            <TextExtras m={m} run={run} />
          </>
        ) : m.highlights ? (
          <>
            <HighlightControls m={m} run={run} />
            {opacity}
            {position}
            {arrange}
          </>
        ) : (
          // What each kind of thing is changed by most comes first; effects come last. Nothing is folded away.
          <>
            {frame && <FrameControls frame={frame} all={[...all.values()]} run={run} />}
            {frame && <ColorPicker title="Background" colors={FRAME_FILLS} value={frameFillOf(frame) ?? "transparent"} onPick={(value) => run("drawlith:fx", { change: { kind: "frame", value }, done: true })} />}
            <ComponentControls selected={ui.selected} all={[...all.values()]} run={run} />
            {m.box && (
              <div className="flex flex-wrap gap-2">
                <BoxAct icon="pen" label="Edit text" shortcut="Enter" hint="Or double-click the text." onPress={() => run("drawlith:editText")} />
                {isTextBox(m.box) && <BoxAct icon="plus" label="Add text" hint="Another text in this box, below what is there." onPress={() => run("drawlith:addText")} />}
              </div>
            )}
            {picture && (
              <div className="flex flex-wrap gap-2">
                <BoxAct icon="crop" label="Crop" hint={CROP_HINT} onPress={() => run("cropEditor")} />
                <BoxAct icon="image" label="Replace image" hint="Another picture in the same place, size and style." onPress={() => run("drawlith:replaceImage")} />
              </div>
            )}
            {m.note && <NoteControls m={m} run={run} />}
            {m.box ? <BoxInk m={m} run={run} /> : !m.note && !m.onlyMedia && <StrokeControls m={m} run={run} />}
            {!m.box && hasLabel(m) && <BoxInk m={m} run={run} />}
            {textFirst && text}
            {m.box && <BoxBorder m={m} run={run} />}
            {!m.note && m.has(WITH_FILL) && <FillControls m={m} run={run} />}
            {!m.note && m.has(WITH_LINE) && <LineControls m={m} run={run} />}
            {!m.note && m.types.has("arrow") && <ArrowControls m={m} run={run} />}
            {opacity}
            {!m.note && m.has(WITH_LINE) && <CornerControls m={m} run={run} />}
            {m.polygons.length > 0 && <SidesControl m={m} run={run} />}
            {position}
            {!textFirst && text}
            <PictureControls selected={sel} url={fileUrl} run={run} />
            <FinishControl selected={sel} all={[...all.values()]} run={run} />
            {sel.length > 0 && <SavedStyles current={m.look} run={run} />}
            {arrange}
            {!m.note && <FillGradient m={m} run={run} />}
            {m.hasText && <TextExtras m={m} run={run} />}
            <ShadowControl selected={sel} run={run} />
          </>
        )}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Control groups, shared by the bar's popovers and the panel.

function NoteControls({ m, run }: { m: Model; run: Run }) {
  const note = m.note!;
  return (
    <Section title="Note colour" value={note.color?.name ?? "Custom"}>
      <SwatchRow
        label="Note colour"
        cols={6}
        colors={NOTE_COLORS.map((c): Swatch => [c.paper, c.name])}
        value={note.note.backgroundColor.toLowerCase()}
        onPick={(paper) => run("drawlith:noteColor", { group: note.group, color: NOTE_COLORS.find((c) => c.paper === paper) })}
      />
    </Section>
  );
}

/** An arrow with a label, or a shape a text was put in: the line and the letters have a colour each. */
const hasLabel = (m: Model) => !m.textOnly && m.texts.some((t) => t.type === "text" && t.containerId);

/** The colour of the text inside something, apart from its line. */
function BoxInk({ m, run }: { m: Model; run: Run }) {
  const { strokes } = useColours();
  return <ColorPicker title="Text colour" colors={strokes} value={m.textInk} onPick={(c) => run("drawlith:textColor", c)} />;
}

function BoxBorder({ m, run }: { m: Model; run: Run }) {
  const box = m.box!;
  const { strokes } = useColours();
  return (
    <>
      <ColorPicker title="Border" colors={[["transparent", "None"], ...strokes]} value={box.strokeColor} onPick={(color) => run("drawlith:border", { color })} />
      {m.note && box.strokeColor !== "transparent" && (
        <Options
          title="Border weight"
          value={box.strokeWidth}
          options={[
            [1, "Fine", <LineGlyph key="1" w={1} />],
            [2, "Medium", <LineGlyph key="2" w={2.2} />],
            [4, "Heavy", <LineGlyph key="4" w={4} />],
          ]}
          onPick={(width) => run("drawlith:border", { width })}
        />
      )}
    </>
  );
}

const MARKERS: Swatch[] = HIGHLIGHT_COLORS.map(([c, name]) => [c, name]);
const THICKNESS = (Object.keys(HIGHLIGHT_SIZES) as HighlightSize[]).map(
  (k, i): [HighlightSize, string, ReactNode] => [k, HIGHLIGHT_SIZES[k].label, <span key={k} className="block w-7 rounded-full bg-current opacity-60" style={{ height: 4 + i * 4 }} />],
);

/** The highlighter itself, while it is the tool: what the next stroke will be. */
function MarkerControls({ value, onChange }: { value: Highlighter; onChange(h: Highlighter): void }) {
  return (
    <>
      <Section title="Colour" value={nameOf(value.color, MARKERS)}>
        <SwatchRow label="Highlight colour" colors={MARKERS} value={value.color} onPick={(color) => onChange({ ...value, color })} />
      </Section>
      <Options title="Thickness" value={value.size} options={THICKNESS} onPick={(size) => onChange({ ...value, size })} />
      <Options
        title="Stroke"
        value={value.straight ? "straight" : "free"}
        options={[
          ["free", "Freehand", <PathGlyph key="f" d="M4 14C7 6 11 15 16 6" />],
          ["straight", "Straight", <PathGlyph key="s" d="M4 14 16 6" />],
        ]}
        onPick={(v) => onChange({ ...value, straight: v === "straight" })}
      />
      <OpacityControl value={value.opacity} onChange={(opacity) => onChange({ ...value, opacity })} />
    </>
  );
}

/** Highlights on the board: recolour or change their thickness. */
function HighlightControls({ m, run }: { m: Model; run: Run }) {
  return (
    <>
      <Section title="Colour" value={nameOf(m.stroke, MARKERS)}>
        <SwatchRow label="Highlight colour" colors={MARKERS} value={m.stroke} onPick={(c) => run("changeStrokeColor", { currentItemStrokeColor: c })} />
      </Section>
      <Options title="Thickness" value={common(m.sel, sizeOf, "medium")} options={THICKNESS} onPick={(v) => run("drawlith:highlightSize", v)} />
    </>
  );
}

const CROP_HINT = "Drag the edges to choose the part that shows. Or double-click the picture.";

/** The library shape a selection is, when it is exactly one (its outline and decoration). */
function oneShape(sel: readonly ExcalidrawElement[]) {
  const lead = sel.find((e) => shapeLabel(e));
  if (!lead) return undefined;
  const group = lead.groupIds[0];
  return sel.length === 1 || (group && sel.every((e) => e.groupIds[0] === group)) ? lead : undefined;
}

export function BoxAct({ icon, label, hint, shortcut, onPress }: { icon: IconName; label: string; hint: string; shortcut?: string; onPress(): void }) {
  return (
    <TooltipTrigger delay={500} closeDelay={0}>
      <AriaButton
        aria-label={label}
        onPress={onPress}
        className="flex h-9 flex-1 items-center justify-center gap-2 rounded-[9px] bg-paper-2 px-3 whitespace-nowrap text-[14px] font-medium outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-3"
      >
        <Icon name={icon} size={16} /> {label}
      </AriaButton>
      <Tip placement="top" title={label} hint={hint} shortcut={shortcut} />
    </TooltipTrigger>
  );
}

const FRAME_FILLS: Swatch[] = [
  ["transparent", "None"],
  ["#ffffff", "White"],
  ["#f8f9fa", "Mist"],
  ["#fff9db", "Cream"],
  ["#1b1d23", "Charcoal"],
  ["#d0ebff", "Sky"],
  ["#d3f9d8", "Mint"],
  ["#ffe3e3", "Blush"],
  ["#e5dbff", "Lilac"],
  ["#364fc7", "Indigo"],
];

/** Several things, or a frame with what is in it, drawn by hand or drawn neatly. */
function FinishControl({ selected, all, run }: { selected: readonly ExcalidrawElement[]; all: readonly ExcalidrawElement[]; run: Run }) {
  const scope = finishScope(selected, all);
  if (!scope.some((e) => finishFor(e, "sketch") || finishFor(e, "polished"))) return null;
  if (scope.length < 2 || (selected.length < 2 && !selected.some(isFrame))) return null;
  return (
    <Options<Finish>
      title="Finish"
      value={finishOf(scope)}
      options={[
        ["sketch", "Sketch", <span key="s" className="text-[15px]" style={{ fontFamily: "Excalifont, sans-serif" }}>Sketch</span>, "Hand-drawn lines and lettering."],
        ["polished", "Polished", <span key="p" className="text-[14px] font-medium">Polished</span>, "Clean lines and type. Switching back returns what you had."],
      ]}
      onPick={(f) => run("drawlith:finish", f)}
    />
  );
}

const oneFrame = (sel: readonly ExcalidrawElement[]) => (sel.length === 1 && isFrame(sel[0]) ? sel[0] : undefined);

/** How many sides a library polygon has, 3 to 12. */
function SidesControl({ m, run }: { m: Model; run: Run }) {
  const n = common(m.polygons, (e) => shapeOf(e)?.sides, 6);
  const step = (d: number) => n !== null && run("drawlith:sides", Math.max(3, Math.min(12, n + d)));
  const btn = "grid size-9 place-items-center rounded-[7px] text-[18px] leading-none outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-3 data-[disabled]:opacity-35";
  return (
    <Section title="Sides" value={n === null ? "Mixed" : String(n)}>
      <div role="group" aria-label="Sides" className="flex items-center gap-1 rounded-[10px] bg-paper-2 p-1">
        <AriaButton aria-label="Fewer sides" isDisabled={n === null || n <= 3} onPress={() => step(-1)} className={btn}>
          −
        </AriaButton>
        <output aria-live="polite" className="flex-1 text-center text-[14px] font-medium tabular-nums">
          {n ?? "–"}
        </output>
        <AriaButton aria-label="More sides" isDisabled={n === null || n >= 12} onPress={() => step(1)} className={btn}>
          +
        </AriaButton>
      </div>
    </Section>
  );
}

function StrokeControls({ m, run }: { m: Model; run: Run }) {
  const set = (c: string) => run("changeStrokeColor", { currentItemStrokeColor: c });
  const { strokes } = useColours();
  return <ColorPicker title={m.textOnly ? "Text colour" : "Stroke colour"} colors={strokes} value={m.stroke} onPick={set} />;
}

/** The colour picked last, for a mode picked on a shape that has no fill yet. */
let lastFill = "#74c0fc";

function FillControls({ m, run }: { m: Model; run: Run }) {
  const { fills } = useColours();
  const fill = (change: FillChange) => run("drawlith:fill", { change, fallback: lastFill });
  return (
    <>
      <ColorPicker
        title="Fill colour"
        colors={fills}
        value={m.fillColor}
        onPick={(c) => {
          if (c !== "transparent") lastFill = c;
          fill(c === "transparent" ? { mode: "none" } : { color: c });
        }}
      />
      <Options
        title="Fill"
        value={m.fillMode}
        options={[
          ["none", "None", <FillGlyph key="n" kind="none" />, "See-through: no fill."],
          ["semi", "Semi", <FillGlyph key="m" kind="semi" />, "A see-through tint of the fill colour."],
          ["solid", "Solid", <FillGlyph key="s" kind="solid" />, "Exactly the fill colour."],
          ["pattern", "Pattern", <FillGlyph key="p" kind="hachure" />, "Sketched hatching in the fill colour."],
        ]}
        onPick={(mode) => fill({ mode })}
      />
      {m.fillMode === "pattern" && (
        <Options
          title="Pattern"
          value={m.fillPattern}
          options={[
            ["hachure", "Hatched", <FillGlyph key="h" kind="hachure" />],
            ["cross-hatch", "Cross-hatched", <FillGlyph key="x" kind="cross" />],
          ]}
          onPick={(pattern) => fill({ pattern })}
        />
      )}
    </>
  );
}

function FillGradient({ m, run }: { m: Model; run: Run }) {
  return m.sel.length > 0 && m.has(WITH_FILL) && m.fillMode !== "pattern" ? <GradientControl selected={m.sel} run={run} /> : null;
}

function LineControls({ m, run }: { m: Model; run: Run }) {
  return (
    <>
      <Options
        title="Weight"
        value={m.width}
        options={[
          [1, "Fine", <LineGlyph key="1" w={1} />],
          [2, "Medium", <LineGlyph key="2" w={2.2} />],
          [4, "Heavy", <LineGlyph key="4" w={4} />],
        ]}
        onPick={(v) => run("changeStrokeWidth", v)}
      />
      {m.has(WITH_LINE_STYLE) && (
        <>
          <Options
            title="Style"
            value={m.value<"strokeStyle", string>((e) => fxOf(e)?.line ?? e.strokeStyle, "strokeStyle")}
            cols={3}
            options={[
              ["solid", "Solid", <LineGlyph key="s" w={1.8} />],
              ["dashed", "Dashed", <LineGlyph key="d" w={1.8} dash="6 4" />],
              ["dotted", "Dotted", <LineGlyph key="o" w={2} dash="0.1 4" />],
              // Drawlith's own, for what is on the board already.
              ...(m.sel.length
                ? ([
                    ["long", "Long dashes", <LineGlyph key="l" w={1.8} dash="10 4.5" />],
                    ["dashdot", "Dash and dot", <LineGlyph key="x" w={1.8} dash="7 4 0.1 4" />],
                    ["double", "Double", <DoubleGlyph key="2" />],
                  ] as [string, string, ReactNode][])
                : []),
            ]}
            onPick={(v) => (m.sel.length ? run("drawlith:fx", { change: { kind: "line", value: v }, done: true }) : run("changeStrokeStyle", v))}
          />
          <Options
            title="Character"
            value={m.value((e) => e.roughness, "roughness")}
            options={[
              [0, "Clean", <WaveGlyph key="0" amp={0} />],
              [1, "Sketched", <WaveGlyph key="1" amp={1.3} />],
              [2, "Rough", <WaveGlyph key="2" amp={2.6} />],
            ]}
            onPick={(v) => run("changeSloppiness", v)}
          />
        </>
      )}
    </>
  );
}

function CornerControls({ m, run }: { m: Model; run: Run }) {
  if (m.outlines || !m.has(WITH_CORNERS)) return null;
  if (m.sel.some(canRound) && m.sel.every((e) => canRound(e) || !WITH_CORNERS.has(e.type))) return <CornerControl shapes={m.sel.filter(canRound)} run={run} />;
  return (
    <Options
      title="Corners"
      value={m.value((e) => (e.roundness ? "round" : "sharp"), "roundness")}
      options={[
        ["sharp", "Square", <CornerGlyph key="s" round={false} />],
        ["round", "Rounded", <CornerGlyph key="r" round />],
      ]}
      onPick={(v) => run("changeRoundness", v)}
    />
  );
}

function ArrowControls({ m, run }: { m: Model; run: Run }) {
  return (
    <>
      <Heads
        title="Start"
        value={m.value((e) => (e.type === "arrow" ? e.startArrowhead : undefined), "startArrowhead")}
        flip
        onPick={(type) => run("changeArrowhead", { position: "start", type })}
      />
      <Heads title="End" value={m.value((e) => (e.type === "arrow" ? e.endArrowhead : undefined), "endArrowhead")} onPick={(type) => run("changeArrowhead", { position: "end", type })} />
      <Options
        title="Path"
        value={m.value((e) => (e.type === "arrow" ? ("elbowed" in e && e.elbowed ? "elbow" : e.roundness ? "round" : "sharp") : undefined), "arrowType")}
        options={[
          ["sharp", "Straight", <PathGlyph key="s" d="M4 16 16 4" />],
          ["round", "Curved", <PathGlyph key="r" d="M4 16C5 7 13 13 16 4" />],
          ["elbow", "Elbow", <PathGlyph key="e" d="M4 16V10h12V4" />],
        ]}
        onPick={(v) => run("changeArrowType", v)}
      />
    </>
  );
}

const familyOf = (m: Model) => m.value((e) => (e.type === "text" ? e.fontFamily : undefined), "fontFamily", m.textEls);

/** What a text needs less often: the other typefaces and the effects on its letters. */
function TextExtras({ m, run }: { m: Model; run: Run }) {
  return (
    <>
      <MoreTypefaces value={familyOf(m)} run={run} />
      {m.texts.length > 0 && <TextEffects texts={m.texts} run={run} />}
    </>
  );
}

function TextControls({ m, run }: { m: Model; run: Run }) {
  const family = familyOf(m);
  return (
    <>
      <TextStyles current={m.texts.length ? textLookOf(m.texts[0]) : null} run={run} />
      <SizeControl value={m.value((e) => (e.type === "text" ? e.fontSize : undefined), "fontSize", m.textEls)} family={family} run={run} />
      <TypefaceControl value={family} run={run} />
      {m.texts.length > 0 && <MarkControls texts={m.texts} run={run} />}
      <Options
        title="Align"
        value={m.value((e) => (e.type === "text" ? e.textAlign : undefined), "textAlign", m.textEls)}
        options={[
          ["left", "Left", <Icon key="l" name="textLeft" size={18} />],
          ["center", "Centre", <Icon key="c" name="textCenter" size={18} />],
          ["right", "Right", <Icon key="r" name="textRight" size={18} />],
        ]}
        onPick={(v) => run("changeTextAlign", v)}
      />
      {m.texts.length > 0 && <LineSpacingControl texts={m.texts.filter((t) => t.type === "text")} run={run} />}
      {m.fitting.length > 0 && (
        <Options<FitMode>
          title="Text fitting"
          value={common(m.fitting, modeOf, "auto" as FitMode)}
          options={[
            ["auto", "Auto resize", <span key="a" className="text-[13px] font-medium">Auto</span>, "The shape takes the size its text needs."],
            ["keep", "Preserve shape", <span key="k" className="text-[13px] font-medium">Preserve</span>, "Grows with its text and keeps its proportions."],
            ["fixed", "Fixed size", <span key="f" className="text-[13px] font-medium">Fixed</span>, "Never changes size. Text that is too long runs past the bottom."],
          ]}
          onPick={(v) => run("drawlith:fit", v)}
        >
          {m.texts.some((t) => t.type === "text" && m.fitting.some((c) => c.id === t.containerId && spills(c, t))) && (
            <p role="status" className="mt-2 text-[13px] text-muted">
              This text is longer than its shape. Make the shape bigger, or choose Preserve.
            </p>
          )}
        </Options>
      )}
      {m.texts.some((t) => t.type === "text" && t.containerId) && (
        <Options
          title="Position in shape"
          value={common(m.texts, (e) => (e.type === "text" ? e.verticalAlign : undefined), "middle")}
          options={[
            ["top", "Top", <Icon key="t" name="valignTop" size={18} />],
            ["middle", "Middle", <Icon key="m" name="valignMiddle" size={18} />],
            ["bottom", "Bottom", <Icon key="b" name="valignBottom" size={18} />],
          ]}
          onPick={(v) => run("changeVerticalAlign", v)}
        />
      )}
    </>
  );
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
      <Popover placement="top" offset={10} className={`rise overflow-y-auto rounded-[12px] border border-rule bg-paper text-ink shadow-doc outline-none ${wide ? "w-[300px]" : "w-[288px]"}`}>
        <div data-words className="properties-content p-4">
          <Dialog aria-label={label} className="space-y-4 outline-none">
            {children}
          </Dialog>
        </div>
      </Popover>
    </DialogTrigger>
  );
}

function Act({ icon, label, hint, shortcut, onPress }: { icon: IconName; label: string; hint?: string; shortcut?: string; onPress(): void }) {
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton
        aria-label={label}
        onPress={onPress}
        className="grid size-9 shrink-0 place-items-center rounded-[8px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2 data-[pressed]:bg-inst-rule"
      >
        <Icon name={icon} />
      </AriaButton>
      <Tip placement="top" title={label} hint={hint} shortcut={shortcut} />
    </TooltipTrigger>
  );
}

export function PanelAct({ icon, label, hint, shortcut, onPress }: { icon: IconName; label: string; hint?: string; shortcut?: string; onPress(e: PressEvent): void }) {
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton
        aria-label={label}
        onPress={onPress}
        className="grid size-9 shrink-0 place-items-center rounded-[8px] text-muted outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2 data-[hovered]:text-ink"
      >
        <Icon name={icon} size={18} />
      </AriaButton>
      <Tip placement="bottom" title={label} hint={hint} shortcut={shortcut} />
    </TooltipTrigger>
  );
}

/** A colour, ringed so that it shows on the dark bar. */
function Dot({ color, ring = false }: { color: string | null; ring?: boolean }) {
  const none = color === "transparent";
  return (
    <span aria-hidden="true" className="relative block size-5 overflow-hidden rounded-full shadow-[0_0_0_1.5px_rgb(255_255_255/0.85)]">
      <span
        className="absolute inset-0"
        style={{ background: color === null ? "conic-gradient(#e03131, #f08c00, #2f9e44, #1971c2, #7048e8, #e03131)" : none ? "transparent" : color }}
      />
      {none && <span className="absolute inset-0 m-auto h-[1.5px] w-[140%] -translate-x-[15%] -rotate-45 bg-on-inst" />}
      {ring && !none && color !== null && <span className="absolute inset-[5px] rounded-full bg-inst" />}
    </span>
  );
}

/** The colour of a line or a text, as the theme shows it. */
function InkDot({ color }: { color: string | null }) {
  const look = useColours().strokes.find(([c]) => c === color?.toLowerCase())?.[2];
  return <Dot color={look ?? color} ring />;
}

// ---------------------------------------------------------------------------
// Panel parts (paper)

const RECENT_KEY = "drawlith:recent-colors";
function readRecent(): string[] {
  try {
    return (JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[]).slice(0, 5);
  } catch {
    return [];
  }
}

function nameOf(value: string | null, colors: readonly Swatch[], hues: readonly Hue[] = []) {
  if (value === null) return "Mixed";
  const v = value.toLowerCase();
  const own = colors.find(([c]) => c === v)?.[1];
  if (own) return own;
  for (const h of hues) {
    const i = h.shades.indexOf(v);
    if (i >= 0) return shadeName(h.name, i);
  }
  return v === "transparent" ? "None" : v.toUpperCase();
}

/**
 * Colour choice: named swatches, the shades of the chosen hue, colours you mixed recently, and
 * an exact value (hex, the system picker, or the eyedropper where the browser has one).
 */
export function ColorPicker({ title, colors, value, onPick }: { title: string; colors: readonly Swatch[]; value: string | null; onPick(c: string): void }) {
  const { hues } = useColours();
  const [recent, setRecent] = useState(readRecent);
  const [draft, setDraft] = useState<string | null>(null);
  const v = value?.toLowerCase() ?? null;
  const hue = v ? hues.find((h) => h.shades.includes(v)) : undefined;
  const hex = v && /^#[0-9a-f]{6}$/.test(v) ? v : null;
  const custom = (c: string) => {
    const next = c.toLowerCase();
    onPick(next);
    if (colors.some(([s]) => s === next) || hues.some((h) => h.shades.includes(next))) return;
    const list = [next, ...recent.filter((r) => r !== next)].slice(0, 5);
    setRecent(list);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  };
  const commit = () => {
    if (draft === null) return;
    const m = draft.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
    if (m) custom(`#${m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]}`);
    setDraft(null);
  };
  const eyedropper = typeof window !== "undefined" && "EyeDropper" in window;
  return (
    <Section title={title} value={nameOf(value, colors, hues)}>
      <SwatchRow label={title} colors={colors} value={v} onPick={onPick} />
      {hue && (
        <div className="space-y-1.5">
          <p className="text-[13px] text-muted">{hue.name} shades</p>
          <SwatchRow label={`${hue.name} shades`} colors={hue.shades.map((c, i): Swatch => colors.find(([own]) => own === c) ?? [c, shadeName(hue.name, i)])} value={v} onPick={onPick} cols={4} />
        </div>
      )}
      {recent.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[13px] text-muted">Recent</p>
          <SwatchRow label="Recent colours" colors={recent.map((c): Swatch => [c, c.toUpperCase()])} value={v} onPick={onPick} />
        </div>
      )}
      <div className="flex items-center gap-1.5 pt-1">
        <label className="relative grid size-9 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-[8px] border border-rule hover:bg-paper-2">
          <span className="sr-only">Choose any colour</span>
          <span aria-hidden="true" className="size-5 rounded-full" style={{ background: "conic-gradient(#e03131, #f08c00, #f2b705, #2f9e44, #1971c2, #7048e8, #d6336c, #e03131)" }} />
          <input type="color" value={hex ?? "#1b1d23"} onChange={(e) => custom(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
        <input
          aria-label={`${title}, hex value`}
          value={draft ?? (hex ? hex.toUpperCase() : "")}
          placeholder="#RRGGBB"
          spellCheck={false}
          maxLength={7}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setDraft(null);
          }}
          className="field h-9 min-w-0 flex-1 rounded-[8px] px-2.5 font-mono text-[13px] uppercase"
        />
        {eyedropper && (
          <TooltipTrigger delay={350} closeDelay={0}>
            <AriaButton
              aria-label="Pick a colour from the screen"
              onPress={async () => {
                try {
                  const r = await new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper().open();
                  custom(r.sRGBHex);
                } catch {
                  /* cancelled */
                }
              }}
              className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-rule outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2"
            >
              <Icon name="eyedropper" size={18} />
            </AriaButton>
            <Tip placement="top" title="Pick from the screen" hint="Click anywhere to take its colour." />
          </TooltipTrigger>
        )}
      </div>
    </Section>
  );
}

function SwatchRow({ label, colors, value, onPick, cols = 5 }: { label: string; colors: readonly Swatch[]; value: string | null; onPick(c: string): void; cols?: number }) {
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} role="group" aria-label={label}>
      {colors.map(([c, name, look]) => {
        const on = value === c;
        return (
          <TooltipTrigger key={c} delay={400} closeDelay={0}>
            <AriaButton
              aria-label={name}
              aria-pressed={on}
              onPress={() => onPick(c)}
              className={`relative grid h-9 place-items-center overflow-hidden rounded-[8px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt ${
                on ? "ring-2 ring-cobalt ring-offset-2 ring-offset-paper" : "data-[hovered]:ring-2 data-[hovered]:ring-rule"
              }`}
            >
              {c === "transparent" ? (
                <span aria-hidden="true" className="absolute inset-0 rounded-[8px] bg-paper shadow-[inset_0_0_0_1px_var(--rule)]">
                  <span className="absolute top-1/2 left-1/2 h-[1.5px] w-[150%] -translate-x-1/2 -translate-y-1/2 -rotate-[35deg] bg-danger" />
                </span>
              ) : (
                <span aria-hidden="true" className="absolute inset-0 rounded-[8px] shadow-[inset_0_0_0_1px_rgb(128_128_128/0.4)]" style={{ background: look ?? c }} />
              )}
              {on && (
                <span aria-hidden="true" className="relative grid size-5 place-items-center rounded-full bg-paper text-cobalt shadow-sm">
                  <Icon name="check" size={14} strokeWidth={2.6} />
                </span>
              )}
            </AriaButton>
            <Tip placement="top" title={name} hint={look && (name === "White" ? "Shows dark on a light board or fill." : "Shows light on a dark board.")} />
          </TooltipTrigger>
        );
      })}
    </div>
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

const NEW_NAMES: Record<NewKind, string> = { shape: "shapes", line: "lines and arrows", draw: "drawings", text: "text" };
type NewStyleAction = { icon: IconName; label: string; hint: string; act(): void } | null;

/**
 * "Use for new shapes": what is selected (or the next shape's style, while a tool is in hand) becomes how
 * new ones start. Once they do, the same place takes it back. Nothing is offered when it would change nothing.
 */
function useNewStyle(ui: EditorUi): NewStyleAction {
  const prefs = usePreferences();
  const from = ui.selected.length ? ui.selected.filter((e) => !isHiddenBox(e)).flatMap((e) => styleOfElement(e) ?? [])[0] : { kind: kindOfTool(ui.tool), style: ui.current };
  if (!from || ui.selected.some((e) => isNoteDecoration(e) || isTextBox(e))) return null;
  const { kind } = from;
  // What this one can't say (an ellipse has no corners, a line no arrowheads) stays as you had it.
  const style = newStyleFrom(kind, { ...prefs.newStyles[kind], ...from.style });
  const name = NEW_NAMES[kind];
  const set = (next: typeof style, said: string) => {
    const was = readPreferences().newStyles;
    changePreferences({ newStyles: withNewStyle(was, kind, next) });
    offerUndo(said, () => changePreferences({ newStyles: withNewStyle(readPreferences().newStyles, kind, was[kind] ?? {}) }));
  };
  if (!startsLike(prefs, kind, style))
    return {
      icon: "check",
      label: `Use for new ${name}`,
      hint: kind === "text" ? "New text starts with this colour, size, typeface and alignment, on every board." : "They start with this colour and line, on every board. What is drawn already stays as it is.",
      act: () => set(style, `New ${name} start like this now.`),
    };
  if (!prefs.newStyles[kind]) return null;
  return { icon: "restore", label: `Reset new ${name}`, hint: "New ones start as in your settings again.", act: () => set({}, `New ${name} start as in your settings.`) };
}

function Arrange({ selected, editingGroup, run, onLibrary, newStyle }: { selected: readonly ExcalidrawElement[]; editingGroup: string | null; run: Run; onLibrary(): void; newStyle: NewStyleAction }) {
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
      <SpacingControls selected={selected} editingGroup={editingGroup} run={run} />
      <div className="-mx-2 border-t border-rule pt-2">
        {many && !grouped && item("group", "Group", () => run("group"), `${MOD}G`)}
        {grouped && item("ungroup", "Ungroup", () => run("ungroup"), `${MOD}${SHIFT}G`)}
        {item("flipH", "Flip horizontally", () => run("flipHorizontal"), `${SHIFT}H`)}
        {item("flipV", "Flip vertically", () => run("flipVertical"), `${SHIFT}V`)}
        {!many && item("link", "Add link…", () => run("hyperlink"), `${MOD}K`)}
        {item(locked ? "unlock" : "lock", locked ? "Unlock" : "Lock in place", () => run("toggleElementLock"), `${MOD}${SHIFT}L`)}
        {item("palette", "Save style…", () => run("drawlith:saveStyle"))}
        {newStyle && item(newStyle.icon, newStyle.label, newStyle.act)}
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
function DoubleGlyph() {
  return (
    <svg width="28" height="14" aria-hidden="true">
      <path d="M3 5h22M3 9h22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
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
function FillGlyph({ kind }: { kind: "none" | "semi" | "solid" | "hachure" | "cross" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="2.5" y="2.5" width="13" height="13" rx="2" fill={kind === "solid" || kind === "semi" ? "currentColor" : "none"} fillOpacity={kind === "semi" ? 0.35 : 1} stroke="currentColor" strokeWidth="1.3" strokeDasharray={kind === "none" ? "2.2 2" : undefined} />
      {(kind === "hachure" || kind === "cross") && <path d="M2.5 9.5l7-7M3 15.5l12.5-12.5M8.5 15.5l7-7" stroke="currentColor" strokeWidth="1" />}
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
