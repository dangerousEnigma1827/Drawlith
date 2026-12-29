"use client";

import { Fragment, useRef, useState, type ReactNode, type Ref } from "react";
import { Button as AriaButton, Header, Menu, MenuItem, MenuSection, MenuTrigger, Popover, SubmenuTrigger, TooltipTrigger, type PressEvent } from "react-aria-components";
import { Keys, Tip } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";
import { menuItemClass, MenuRow } from "@/ui/menu";
import type { ToolSlot } from "@/lib/preferences";
import { CustomizeToolbar } from "./customize-toolbar";
import { isShapeTool, ShapeFamily, ShapesMenu } from "./shape-picker";
import type { Dock } from "../toolbar";
import type { TrayLayout } from "../layout";

export type Tool = { type: string; icon: IconName; label: string; key: string; hint: string };

export const TOOLS = {
  selection: { type: "selection", icon: "select", label: "Select", key: "V", hint: "Click to select, drag to move. Drag on empty space to select an area." },
  hand: { type: "hand", icon: "hand", label: "Hand", key: "H", hint: "Drag to move around the board. Holding Space does the same." },
  rectangle: { type: "rectangle", icon: "rectangle", label: "Rectangle", key: "R", hint: "Drag to draw. Hold Shift for a square." },
  diamond: { type: "diamond", icon: "diamond", label: "Diamond", key: "D", hint: "Drag to draw a decision or a milestone." },
  ellipse: { type: "ellipse", icon: "ellipse", label: "Ellipse", key: "O", hint: "Drag to draw. Hold Shift for a circle." },
  arrow: { type: "arrow", icon: "arrow", label: "Arrow", key: "A", hint: "Drag between shapes to connect them; it follows when they move. Hold Shift for exact angles." },
  line: { type: "line", icon: "line", label: "Line", key: "L", hint: "Drag to draw a line. Click point by point for a path. Hold Shift for exact angles." },
  freedraw: { type: "freedraw", icon: "draw", label: "Draw", key: "P", hint: "Draw freehand. A pen's pressure is kept." },
  highlighter: { type: "highlighter", icon: "highlighter", label: "Highlighter", key: "G", hint: "A translucent marker for picking out text and parts of a diagram. Freehand or straight." },
  text: { type: "text", icon: "text", label: "Text", key: "T", hint: "Click anywhere to type. Double-click a shape to label it." },
  textbox: { type: "textbox", icon: "textbox", label: "Text box", key: "B", hint: "A box to write in. It grows as you type; drag its sides for width." },
  richtext: { type: "richtext", icon: "docPage", label: "Rich text", key: "M", hint: "A block of formatted writing: headings, lists, checklists, code. Width is yours; it grows as you write." },
  code: { type: "code", icon: "code", label: "Code block", key: "", hint: "A code block: syntax highlighting, indentation kept, a language of your choice." },
  sticky: { type: "sticky", icon: "note", label: "Note", key: "N", hint: "A sticky note in the middle of your view, ready to type on. Double-click a note to edit it." },
  frame: { type: "frame", icon: "frame", label: "Frame", key: "F", hint: "Draw a named area or pick a ready size. Frames are the slides when you present and the pages of a PDF." },
  image: { type: "image", icon: "image", label: "Image", key: "9", hint: "Insert a picture from your device. You can also paste or drop one." },
  eraser: { type: "eraser", icon: "eraser", label: "Eraser", key: "E", hint: "Drag across anything to erase it." },
  laser: { type: "laser", icon: "laser", label: "Laser", key: "K", hint: "Point at things while others watch. The trail fades." },
} satisfies Record<string, Tool>;

const LINES = [TOOLS.arrow, TOOLS.line];
const TEXTS = [TOOLS.text, TOOLS.textbox, TOOLS.richtext, TOOLS.code];
const DRAWS = [TOOLS.freedraw, TOOLS.highlighter];
/** The tools behind each place in the toolbar, for the More menu. Shapes and the library have their own. */
const MEMBERS: Record<Exclude<ToolSlot, "shapes" | "library">, Tool[]> = {
  select: [TOOLS.selection],
  hand: [TOOLS.hand],
  lines: LINES,
  draw: DRAWS,
  text: TEXTS,
  note: [TOOLS.sticky],
  frame: [TOOLS.frame],
  image: [TOOLS.image],
  eraser: [TOOLS.eraser],
  laser: [TOOLS.laser],
};

/**
 * The tool tray: a labelled instrument along the bottom of the board. Shape and line families
 * fold into one button each (the last one used shows), so every tool has a name and the tray stays short.
 * What stands in it and in which order is yours (right-click, or Customize under More); the rest is under More.
 */
export function ToolTray({
  tool,
  locked,
  canEdit,
  narrow,
  dock,
  penDetected,
  penMode,
  libraryOpen,
  onTool,
  onLock,
  onPenMode,
  onLibrary,
  density,
  onLayout,
  customizing,
  onCustomize,
}: {
  tool: string;
  locked: boolean;
  canEdit: boolean;
  narrow: boolean;
  /** What fits beside the view controls. */
  dock: Dock;
  penDetected: boolean;
  penMode: boolean;
  libraryOpen: boolean;
  onTool(type: string, e?: PressEvent): void;
  onLock(): void;
  onPenMode(): void;
  onLibrary(): void;
  /** The toolbar's chosen density; labels show only where there is room ("compact" is then forced). */
  density?: TrayLayout;
  /** Labels on or off, or the toolbar away; the chevron switches labels, the More menu has all three. */
  onLayout?(l: TrayLayout | "hidden"): void;
  customizing: boolean;
  onCustomize(open: boolean): void;
}) {
  const tray = useRef<HTMLElement>(null);
  const [line, setLine] = useState<Tool>(TOOLS.arrow);
  const [text, setText] = useState<Tool>(TOOLS.text);
  const [pen, setPen] = useState<Tool>(TOOLS.freedraw);
  const currentPen = DRAWS.find((t) => t.type === tool) ?? pen;
  if (currentPen !== pen) setPen(currentPen);
  // The family button shows whichever member was used last, including via its key.
  const currentLine = LINES.find((t) => t.type === tool) ?? line;
  if (currentLine !== line) setLine(currentLine);
  const currentText = TEXTS.find((t) => t.type === tool) ?? text;
  if (currentText !== text) setText(currentText);

  const { labels } = dock;
  const compact = !labels;
  const btn = (t: Tool) => <TrayButton key={t.type} tool={t} on={tool === t.type} locked={locked && tool === t.type} labels={labels} onPress={(e) => onTool(t.type, e)} />;

  if (!canEdit) {
    return (
      <Tray label="Tools">
        {btn(TOOLS.hand)}
        {btn(TOOLS.laser)}
        <span className="mx-1 h-8 w-px bg-inst-rule" aria-hidden="true" />
        <span className="flex items-center gap-2 px-3 text-[13px] text-on-inst-muted">
          <Icon name="eye" size={18} />
          View only
        </span>
      </Tray>
    );
  }

  const slots: Record<ToolSlot, () => ReactNode> = {
    select: () => btn(TOOLS.selection),
    hand: () => btn(TOOLS.hand),
    shapes: () => <ShapeFamily tool={tool} locked={locked} labels={labels} onTool={onTool} />,
    lines: () => <Family tools={LINES} current={currentLine} active={tool} locked={locked} labels={labels} label="Lines and arrows" onTool={onTool} />,
    draw: () => <Family tools={DRAWS} current={currentPen} active={tool} locked={locked} labels={labels} label="Drawing tools" onTool={onTool} />,
    text: () => (
      <Family tools={TEXTS} current={currentText} active={tool} locked={locked} labels={labels} label="Text tools" onTool={(t, e) => {
        setText(TOOLS[t as "text" | "textbox" | "richtext" | "code"]);
        onTool(t, e);
      }} />
    ),
    note: () => btn(TOOLS.sticky),
    frame: () => btn(TOOLS.frame),
    image: () => btn(TOOLS.image),
    eraser: () => btn(TOOLS.eraser),
    laser: () => btn(TOOLS.laser),
    library: () => <TrayToggle icon="library" label="Library" hint="What you saved, icons, and ready-made templates." on={libraryOpen} onPress={onLibrary} labels={labels} />,
  };
  const inMore = dock.more.some((s) => (s === "shapes" ? isShapeTool(tool) : s !== "library" && MEMBERS[s].some((t) => t.type === tool)));
  return (
    <>
    <Tray label="Tools" ref={tray} onContextMenu={(e) => {
      // Its menus open elsewhere on the page, but their events come through here too.
      if (!e.currentTarget.contains(e.target as Node)) return;
      e.preventDefault();
      onCustomize(true);
    }}>
      {dock.shown.map((s) => (
        <Fragment key={s}>
          {dock.rules.has(s) && <TrayDivider />}
          {slots[s]()}
        </Fragment>
      ))}
      {dock.rules.has("more") && <TrayDivider />}
      <MenuTrigger>
        <TrayToggle icon="more" label="More" hint="The other tools, keeping the tool in hand, and how the toolbar looks." on={inMore} labels={labels} />
        <Popover placement="top" offset={10} className="rise min-w-64 overflow-y-auto rounded-[12px] border border-rule bg-paper p-1 text-ink shadow-doc outline-none">
          <Menu
            aria-label="More tools"
            className="outline-none"
            onAction={(k) => {
              const key = String(k);
              if (key === "lock") onLock();
              else if (key === "pen") onPenMode();
              else if (key === "library") onLibrary();
              else if (key === "customize") onCustomize(true);
              else if (key.startsWith("layout:")) onLayout?.(key.slice(7) as TrayLayout | "hidden");
              else if (key !== "shapes") onTool(key);
            }}
          >
            {dock.more.flatMap((s) =>
              s === "library" ? (
                <MenuItem key={s} id="library" textValue="Library" className={menuItemClass()}>
                  <MenuRow label="Library" icon="library" checked={libraryOpen ? true : undefined} />
                </MenuItem>
              ) : s === "shapes" ? (
                <SubmenuTrigger key={s}>
                  <MenuItem id="shapes" textValue="Shapes" className={menuItemClass()}>
                    <MenuRow label="Shapes" icon="shapes" />
                    <Icon name="next" size={16} className="text-muted" />
                  </MenuItem>
                  <ShapesMenu tool={tool} onTool={onTool} />
                </SubmenuTrigger>
              ) : (
                MEMBERS[s].map((t) => (
                  <MenuItem key={t.type} id={t.type} textValue={t.label} className={menuItemClass()}>
                    <MenuRow label={t.label} icon={t.icon} shortcut={t.key} checked={t.type === tool ? true : undefined} />
                  </MenuItem>
                ))
              ),
            )}
            <MenuItem id="lock" textValue="Keep tool after drawing" className={menuItemClass()}>
              <MenuRow label="Keep tool after drawing" icon={locked ? "lock" : "unlock"} checked={locked} />
            </MenuItem>
            {penDetected && (
              <MenuItem id="pen" textValue="Draw only with the pen" className={menuItemClass()}>
                <MenuRow label="Draw only with the pen" icon="pen" checked={penMode} />
              </MenuItem>
            )}
            {narrow && (
              <MenuItem id="customize" textValue="Customize toolbar…" className={menuItemClass()}>
                <MenuRow label="Customize toolbar…" icon="sliders" />
              </MenuItem>
            )}
            {onLayout && !narrow && (
              <MenuSection aria-label="Toolbar">
                <Header className="mt-1 border-t border-rule px-2.5 pt-2 pb-1 text-[13px] font-medium text-muted">Toolbar</Header>
                <MenuItem id="customize" textValue="Customize toolbar…" className={menuItemClass()}>
                  <MenuRow label="Customize toolbar…" icon="sliders" />
                </MenuItem>
                {!compact || density === "compact" ? (
                  <>
                    <MenuItem id="layout:full" textValue="Icons and labels" className={menuItemClass()}>
                      <MenuRow label="Icons and labels" icon="textLeft" checked={density === "full"} />
                    </MenuItem>
                    <MenuItem id="layout:compact" textValue="Icons only" className={menuItemClass()}>
                      <MenuRow label="Icons only" icon="shapes" checked={density === "compact"} />
                    </MenuItem>
                  </>
                ) : null}
                <MenuItem id="layout:hidden" textValue="Hide toolbar" className={menuItemClass()}>
                  <MenuRow label="Hide toolbar" icon="eye" shortcut="Alt+3" />
                </MenuItem>
              </MenuSection>
            )}
          </Menu>
        </Popover>
      </MenuTrigger>
      {onLayout && !narrow && (
        <>
          <TrayDivider />
          {(() => {
            // Where labels can't fit, the chevron puts the toolbar away; elsewhere it switches labels on and off.
            const next = compact && density !== "compact" ? "hidden" : density === "full" ? "compact" : "full";
            const label = next === "hidden" ? "Hide the toolbar" : next === "compact" ? "Icons only" : "Show labels";
            return (
              <TooltipTrigger delay={350} closeDelay={0}>
                <AriaButton
                  aria-label={label}
                  onPress={() => onLayout(next)}
                  className="grid h-12 w-7 shrink-0 place-items-center rounded-[8px] text-on-inst-muted outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2 data-[hovered]:text-on-inst"
                >
                  <Icon name={next === "full" ? "next" : "back"} size={16} />
                </AriaButton>
                <Tip placement="top" title={label} hint="More layouts are under More. Alt+3 hides or shows the toolbar." />
              </TooltipTrigger>
            );
          })()}
        </>
      )}
    </Tray>
    <CustomizeToolbar anchor={tray} open={customizing} onOpenChange={onCustomize} />
    </>
  );
}

function Tray({ label, children, ...rest }: { label: string; children: ReactNode; ref?: Ref<HTMLElement>; onContextMenu?(e: React.MouseEvent): void }) {
  return (
    <nav
      {...rest}
      aria-label={label}
      className="rise pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[12px] bg-inst p-1 text-on-inst shadow-inst [scrollbar-width:none]"
    >
      {children}
    </nav>
  );
}

function TrayDivider() {
  return <span aria-hidden="true" className="mx-1 h-8 w-px shrink-0 bg-inst-rule" />;
}

const face = (on: boolean, labels: boolean) =>
  `relative flex shrink-0 flex-col items-center justify-center rounded-[8px] outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-1 data-[focus-visible]:outline-cobalt ${
    labels ? "h-[52px] min-w-[56px] gap-0.5 px-2" : "size-11"
  } ${on ? "bg-cobalt text-on-cobalt" : "text-on-inst data-[hovered]:bg-inst-2 data-[pressed]:bg-inst-rule"}`;

function TrayButton({ tool, on, locked, labels, onPress }: { tool: Tool; on: boolean; locked: boolean; labels: boolean; onPress(e: PressEvent): void }) {
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton aria-label={tool.label} aria-pressed={on} aria-keyshortcuts={tool.key} onPress={onPress} className={face(on, labels)}>
        <Icon name={tool.icon} />
        {labels && <span className="text-[13px] leading-4 font-medium">{tool.label}</span>}
        {locked && <Icon name="lock" size={12} strokeWidth={2.2} className="absolute bottom-1 left-1" />}
      </AriaButton>
      <Tip placement="top" title={tool.label} hint={tool.hint} shortcut={tool.key} />
    </TooltipTrigger>
  );
}

function TrayToggle({ icon, label, hint, on, labels, onPress }: { icon: IconName; label: string; hint: string; on: boolean; labels: boolean; onPress?(): void }) {
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton aria-label={label} aria-pressed={onPress ? on : undefined} onPress={onPress} className={face(on, labels)}>
        <Icon name={icon} />
        {labels && <span className="text-[13px] leading-4 font-medium">{label}</span>}
      </AriaButton>
      <Tip placement="top" title={label} hint={hint} />
    </TooltipTrigger>
  );
}

/** One tool that stands for a family; the small chevron opens the rest of it. */
function Family({
  tools,
  current,
  active,
  locked,
  labels,
  label,
  onTool,
}: {
  tools: Tool[];
  current: Tool;
  active: string;
  locked: boolean;
  labels: boolean;
  label: string;
  onTool(type: string, e?: PressEvent): void;
}) {
  const on = tools.some((t) => t.type === active);
  return (
    <div className="relative flex shrink-0">
      <TrayButton tool={current} on={on} locked={locked && on} labels={labels} onPress={(e) => onTool(current.type, e)} />
      <MenuTrigger>
        <AriaButton
          aria-label={`More ${label.toLowerCase()}`}
          className={`absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-[4px] outline-none before:absolute before:-inset-0.5 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt ${
            on ? "text-on-cobalt/80 data-[hovered]:bg-black/15" : "text-on-inst-muted data-[hovered]:bg-inst-rule data-[hovered]:text-on-inst"
          }`}
        >
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
            <path d="M1.5 3 4 5.5 6.5 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </AriaButton>
        <Popover placement="top" offset={10} className="rise min-w-60 rounded-[12px] border border-rule bg-paper p-1 text-ink shadow-doc outline-none">
          <Menu aria-label={label} className="outline-none" onAction={(k) => onTool(String(k))}>
            {tools.map((t) => (
              <MenuItem key={t.type} id={t.type} textValue={t.label} className={menuItemClass()}>
                <MenuRow label={t.label} icon={t.icon} shortcut={t.key} checked={t.type === active ? true : undefined} />
              </MenuItem>
            ))}
          </Menu>
        </Popover>
      </MenuTrigger>
    </div>
  );
}

/** Used by the empty-board hint so the keys it mentions match the tray. */
export function ToolKey({ type }: { type: keyof typeof TOOLS }) {
  return <Keys combo={TOOLS[type].key} />;
}
