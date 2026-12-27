"use client";

import { useState } from "react";
import { Button as AriaButton, Dialog, DialogTrigger, Heading, Popover, TooltipTrigger, type PressEvent } from "react-aria-components";
import { Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { previewPath, SHAPES, shapeById, type ShapeCategory, type ShapeDef } from "../shapes";

/** The engine's own tools for its native shapes; everything else is drawn as "shape:<id>". */
const ENGINE = new Set(["rectangle", "diamond", "ellipse"]);
const KEYS: Record<string, string> = { rectangle: "R", diamond: "D", ellipse: "O" };
export const toolOf = (def: ShapeDef) => (ENGINE.has(def.id) ? def.id : `shape:${def.id}`);
const defOfTool = (tool: string) => (tool.startsWith("shape:") ? shapeById(tool.slice(6)) : ENGINE.has(tool) ? shapeById(tool) : undefined);

const RECENT = "drawlith:recent-shapes";
const readRecent = (): string[] => {
  try {
    return (JSON.parse(localStorage.getItem(RECENT) ?? "[]") as string[]).filter((id) => shapeById(id));
  } catch {
    return [];
  }
};

/** A shape drawn small, from the same outline the board draws. */
export function ShapeGlyph({ def, size = 20, stroke = 1.6 }: { def: ShapeDef; size?: number; stroke?: number }) {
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
 * The shapes button of the tray. It draws the shape used last; its chevron opens the library,
 * grouped the way people look for shapes, with the ones used recently first.
 */
export function ShapeFamily({ tool, locked, labels, onTool }: { tool: string; locked: boolean; labels: boolean; onTool(type: string, e?: PressEvent): void }) {
  const [last, setLast] = useState<ShapeDef>(SHAPES[0]);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const active = defOfTool(tool);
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
        <Popover placement="top" offset={10} className="rise w-[352px] rounded-[12px] border border-rule bg-paper p-3 text-ink shadow-doc outline-none">
          <Dialog aria-label="Shapes" className="space-y-3 outline-none">
            {({ close }) => (
              <>
                {recent.length > 0 && <Section title="Recent" defs={recent.map((id) => shapeById(id)!)} active={tool} onPick={(d) => pick(d, close)} />}
                {CATEGORIES.map((c) => (
                  <Section key={c} title={c} defs={SHAPES.filter((s) => s.category === c)} active={tool} onPick={(d) => pick(d, close)} />
                ))}
              </>
            )}
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  );
}

function Section({ title, defs, active, onPick }: { title: string; defs: ShapeDef[]; active: string; onPick(d: ShapeDef): void }) {
  return (
    <section>
      <Heading level={3} className="mb-1.5 text-[13px] font-medium text-muted">
        {title}
      </Heading>
      <div role="group" aria-label={title} className="grid grid-cols-7 gap-1">
        {defs.map((d) => (
          <TooltipTrigger key={d.id} delay={300} closeDelay={0}>
            <AriaButton
              aria-label={d.label}
              aria-pressed={toolOf(d) === active}
              onPress={() => onPick(d)}
              className="grid h-10 place-items-center rounded-[8px] text-ink outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2 data-[pressed]:bg-paper-3 aria-pressed:bg-cobalt-soft aria-pressed:text-cobalt"
            >
              <ShapeGlyph def={d} size={26} stroke={1.5} />
            </AriaButton>
            <Tip placement="top" title={d.label} hint={d.hint} shortcut={KEYS[d.id]} />
          </TooltipTrigger>
        ))}
      </div>
    </section>
  );
}
