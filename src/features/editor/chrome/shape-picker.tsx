"use client";

import { useState } from "react";
import {
  Button as AriaButton,
  Dialog,
  DialogTrigger,
  DropIndicator,
  GridList,
  GridListItem,
  Heading,
  Menu,
  MenuItem,
  Popover,
  TooltipTrigger,
  useDragAndDrop,
  type PressEvent,
} from "react-aria-components";
import { changePreferences, DEFAULT_PREFERENCES, MAX_FAVOURITES, readPreferences, usePreferences } from "@/lib/preferences";
import { buttonClass, Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { menuItemClass } from "@/ui/menu";
import { previewPath, SHAPES, shapeById, type ShapeCategory, type ShapeDef } from "../shapes";
import { reorder, toggled } from "../toolbar";
import { TOOLS } from "./tools";
import { offerUndo } from "./undo-notice";

/** The engine's own tools for its native shapes; everything else is drawn as "shape:<id>". */
const ENGINE = new Set(["rectangle", "diamond", "ellipse"]);
const KEYS: Record<string, string> = Object.fromEntries([TOOLS.rectangle, TOOLS.diamond, TOOLS.ellipse].map((t) => [t.type, t.key]));
export const toolOf = (def: ShapeDef) => (ENGINE.has(def.id) ? def.id : `shape:${def.id}`);
const defOfTool = (tool: string) => (tool.startsWith("shape:") ? shapeById(tool.slice(6)) : ENGINE.has(tool) ? shapeById(tool) : undefined);

export const isShapeTool = (tool: string) => !!defOfTool(tool);

const RECENT = "drawlith:recent-shapes";
const readRecent = (): string[] => {
  try {
    return (JSON.parse(localStorage.getItem(RECENT) ?? "[]") as string[]).filter((id) => shapeById(id));
  } catch {
    return [];
  }
};

/** A shape drawn small, from the same outline the board draws. */
function ShapeGlyph({ def, size = 20, stroke = 1.6 }: { def: ShapeDef; size?: number; stroke?: number }) {
  const room = size - 4;
  const k = room / Math.max(...def.size);
  const [w, h] = [def.size[0] * k, def.size[1] * k];
  return (
    <svg width={size} height={size} viewBox={`${-(size - w) / 2} ${-(size - h) / 2} ${size} ${size}`} aria-hidden="true" className="shrink-0">
      <path d={previewPath(def, w, h)} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const CATEGORIES: ShapeCategory[] = ["Basic", "Arrows", "Flowchart", "Callouts and more"];

/**
 * The shapes button of the tray. It starts with the shape you chose and then draws the one used last;
 * its chevron opens the library, grouped the way people look for shapes, with your favourites and the
 * ones used recently first.
 */
export function ShapeFamily({ tool, locked, labels, onTool }: { tool: string; locked: boolean; labels: boolean; onTool(type: string, e?: PressEvent): void }) {
  const [last, setLast] = useState<ShapeDef>(() => shapeById(readPreferences().firstShape) ?? SHAPES[0]);
  const { favouriteShapes, firstShape } = usePreferences();
  const favourites = favouriteShapes.flatMap((id) => shapeById(id) ?? []);
  const first = shapeById(firstShape) ?? SHAPES[0];
  const [recent, setRecent] = useState<string[]>(readRecent);
  const active = defOfTool(tool);
  // Another first shape (chosen here, by a preset or on another device) is in the button at once.
  const [start, setStart] = useState(first);
  if (start !== first) {
    setStart(first);
    setLast(first);
  }
  if (active && active !== last) setLast(active);
  const current = active ?? last;
  const on = !!active;

  const pick = (def: ShapeDef, close: () => void) => {
    const next = [def.id, ...recent.filter((id) => id !== def.id)].slice(0, 6);
    setRecent(next);
    localStorage.setItem(RECENT, JSON.stringify(next));
    close();
    onTool(toolOf(def));
  };

  const reset = (close: () => void) => {
    close();
    changePreferences({ favouriteShapes: DEFAULT_PREFERENCES.favouriteShapes, firstShape: DEFAULT_PREFERENCES.firstShape });
    offerUndo("Your shape choices are cleared.", () => changePreferences({ favouriteShapes, firstShape }));
  };

  return (
    <div className="relative flex shrink-0">
      <TooltipTrigger delay={350} closeDelay={0}>
        <AriaButton
          aria-label={current.label}
          aria-pressed={on}
          aria-keyshortcuts={KEYS[current.id]}
          onPress={(e) => onTool(toolOf(current), e)}
          className={`relative flex shrink-0 flex-col items-center justify-center rounded-[8px] outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-1 data-[focus-visible]:outline-cobalt ${
            labels ? "h-[52px] min-w-[56px] gap-0.5 px-2" : "size-11"
          } ${on ? "bg-cobalt text-on-cobalt" : "text-on-inst data-[hovered]:bg-inst-2 data-[pressed]:bg-inst-rule"}`}
        >
          {ENGINE.has(current.id) ? <Icon name={current.id as "rectangle"} /> : <ShapeGlyph def={current} />}
          {labels && <span className="max-w-24 truncate text-[13px] leading-4 font-medium">{current.label}</span>}
          {locked && on && <Icon name="lock" size={12} strokeWidth={2.2} className="absolute bottom-1 left-1" />}
        </AriaButton>
        <Tip placement="top" title={current.label} hint={current.hint ?? "Drag on the board to draw it; click for its usual size."} shortcut={KEYS[current.id]} />
      </TooltipTrigger>
      <DialogTrigger>
        {/* Its reach stops short of the middle of the button beneath, where people click for the tool. */}
        <AriaButton
          aria-label="More shapes"
          className={`absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-[4px] outline-none before:absolute before:-inset-0.5 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt ${
            on ? "text-on-cobalt/80 data-[hovered]:bg-black/15" : "text-on-inst-muted data-[hovered]:bg-inst-rule data-[hovered]:text-on-inst"
          }`}
        >
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
            <path d="M1.5 3 4 5.5 6.5 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </AriaButton>
        <Popover placement="top" offset={10} className="rise w-[352px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-[12px] border border-rule bg-paper p-3 text-ink shadow-doc outline-none">
          <Dialog aria-label="Shapes" className="space-y-3 outline-none">
            {({ close }) => (
              <>
                <section>
                  <Heading level={3} className="mb-1.5 text-[13px] font-medium text-muted">
                    Favourites
                  </Heading>
                  {favourites.length ? (
                    <Favourites defs={favourites} active={tool} onPick={(d) => pick(d, close)} />
                  ) : (
                    <p className="text-[13px] leading-[18px] text-muted">Press the star on a shape to keep it here, or F while it has focus.</p>
                  )}
                </section>
                {recent.length > 0 && <Section title="Recent" defs={recent.map((id) => shapeById(id)!)} active={tool} onPick={(d) => pick(d, close)} />}
                {CATEGORIES.map((c) => (
                  <Section key={c} title={c} defs={SHAPES.filter((s) => s.category === c)} active={tool} onPick={(d) => pick(d, close)} />
                ))}
                <footer className="flex min-h-8 items-center gap-1 border-t border-rule pt-2 text-[13px] text-muted">
                  <span className="min-w-0 flex-1 truncate">The toolbar starts with {first.label}</span>
                  {current !== first && (
                    <button type="button" onClick={() => changePreferences({ firstShape: current.id })} className={buttonClass("quiet", "sm")}>
                      Start with {current.label}
                    </button>
                  )}
                  {(favourites.length > 0 || first !== SHAPES[0]) && (
                    <button type="button" onClick={() => reset(close)} className={buttonClass("quiet", "sm")}>
                      Reset
                    </button>
                  )}
                </footer>
              </>
            )}
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  );
}

const toggleFavourite = (id: string) => changePreferences({ favouriteShapes: toggled(readPreferences().favouriteShapes, id) });

/** In a corner of a shape: keeps it with your favourites, or lets it go. Always there on a touch screen. */
function Star({ def, on, full, inTabOrder = false }: { def: ShapeDef; on: boolean; /** No room for another. */ full?: boolean; inTabOrder?: boolean }) {
  const label = on ? `Remove ${def.label} from favourites` : `Add ${def.label} to favourites`;
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton
        aria-label={label}
        isDisabled={full}
        excludeFromTabOrder={!inTabOrder}
        onPress={() => toggleFavourite(def.id)}
        className={`absolute top-0 right-0 grid size-[18px] place-items-center rounded-[5px] outline-none group-focus-within:opacity-100 group-hover:opacity-100 data-[disabled]:hidden data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-press data-[hovered]:text-ink [@media(hover:none)]:opacity-100 ${on ? "text-ink" : "text-muted opacity-0"}`}
      >
        <Icon name="star" size={12} fill={on ? "currentColor" : "none"} />
      </AriaButton>
      <Tip placement="top" title={label} shortcut={inTabOrder ? undefined : "F"} />
    </TooltipTrigger>
  );
}

/** Your favourites in your order: drag one, or move it with its handle from the keyboard. */
function Favourites({ defs, active, onPick }: { defs: ShapeDef[]; active: string; onPick(d: ShapeDef): void }) {
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((k) => ({ "drawlith/shape": String(k) })),
    onReorder: (e) =>
      changePreferences({ favouriteShapes: reorder(readPreferences().favouriteShapes, e.keys, String(e.target.key), e.target.dropPosition === "after" ? "after" : "before") }),
    // No width of its own, so the shapes don't shift while one is dragged past them.
    renderDropIndicator: (target) => <DropIndicator target={target} className="h-10 w-0 outline-1 outline-transparent data-[drop-target]:outline-cobalt" />,
  });
  return (
    <GridList aria-label="Favourites" layout="grid" items={defs} dependencies={[active]} dragAndDropHooks={dragAndDropHooks} onAction={(id) => onPick(shapeById(String(id))!)} className="flex flex-wrap outline-none">
      {(d) => {
        const on = toolOf(d) === active;
        return (
          <GridListItem
            id={d.id}
            textValue={on ? `${d.label}, in use` : d.label}
            className={`group relative grid h-10 w-[46.5px] cursor-pointer place-items-center rounded-[8px] outline-none data-[dragging]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-cobalt ${on ? "bg-cobalt-soft text-cobalt" : "text-ink data-[hovered]:bg-paper-2 data-[pressed]:bg-paper-3"}`}
          >
            <span title={d.label} className="grid place-items-center">
              <ShapeGlyph def={d} size={26} stroke={1.5} />
            </span>
            <AriaButton slot="drag" aria-label={`Move ${d.label}`} className="absolute top-0 left-0 grid size-[18px] cursor-grab place-items-center rounded-[5px] text-muted opacity-0 outline-none group-focus-within:opacity-100 group-hover:opacity-100 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt">
              <Icon name="grip" size={12} />
            </AriaButton>
            <Star def={d} on inTabOrder />
          </GridListItem>
        );
      }}
    </GridList>
  );
}

function Section({ title, defs, active, onPick }: { title: string; defs: ShapeDef[]; active: string; onPick(d: ShapeDef): void }) {
  const { favouriteShapes } = usePreferences();
  return (
    <section>
      <Heading level={3} className="mb-1.5 text-[13px] font-medium text-muted">
        {title}
      </Heading>
      <div role="group" aria-label={title} className="grid grid-cols-7 gap-1">
        {defs.map((d) => {
          const on = favouriteShapes.includes(d.id);
          const full = !on && favouriteShapes.length >= MAX_FAVOURITES;
          return (
            <div
              key={d.id}
              className="group relative grid"
              onKeyDown={(e) => {
                if (e.key.toLowerCase() !== "f" || e.ctrlKey || e.metaKey || e.altKey) return;
                // Not the Frame tool, whose key this is on the board.
                e.preventDefault();
                e.stopPropagation();
                if (!e.repeat && !full) toggleFavourite(d.id);
              }}
            >
              <TooltipTrigger delay={300} closeDelay={0}>
                <AriaButton
                  aria-label={d.label}
                  aria-pressed={toolOf(d) === active}
                  aria-keyshortcuts="F"
                  onPress={() => onPick(d)}
                  className="grid h-10 place-items-center rounded-[8px] text-ink outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2 data-[pressed]:bg-paper-3 aria-pressed:bg-cobalt-soft aria-pressed:text-cobalt"
                >
                  <ShapeGlyph def={d} size={26} stroke={1.5} />
                </AriaButton>
                <Tip placement="top" title={d.label} hint={d.hint} shortcut={KEYS[d.id]} />
              </TooltipTrigger>
              <Star def={d} on={on} full={full} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Every shape by name, for the More menu while the shapes button isn't in the toolbar. Favourites first. */
export function ShapesMenu({ tool, onTool }: { tool: string; onTool(type: string): void }) {
  const { favouriteShapes } = usePreferences();
  const favourites = favouriteShapes.flatMap((id) => shapeById(id) ?? []);
  return (
    <Popover placement="end top" offset={6} className="rise min-w-60 overflow-y-auto rounded-[12px] border border-rule bg-paper p-1 text-ink shadow-doc outline-none">
      <Menu aria-label="Shapes" className="outline-none" onAction={(k) => onTool(String(k))}>
        {[...favourites, ...SHAPES.filter((d) => !favourites.includes(d))].map((d) => (
          <MenuItem key={d.id} id={toolOf(d)} textValue={d.label} className={`${menuItemClass()} ${toolOf(d) === tool ? "text-cobalt" : ""}`}>
            <ShapeGlyph def={d} />
            <span className="flex-1 truncate">{d.label}</span>
            {KEYS[d.id] && <kbd className="pl-4 text-[13px] text-muted">{KEYS[d.id]}</kbd>}
          </MenuItem>
        ))}
      </Menu>
    </Popover>
  );
}
