"use client";

import { FONT_FAMILY, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useState } from "react";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { IconButton, Keys, Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { removeAsset, useAssets } from "../assets";
import type { Engine } from "../engine";
import { applyLook, lookTargets, readLook, wears, type Look } from "../look";
import { FACES, MORE_FACES } from "../typefaces";
import { Section, type Run } from "./panel-parts";
import { Renameable } from "./renameable";

const FAMILY = Object.fromEntries([...Object.entries(FONT_FAMILY).map(([name, id]) => [id, name]), ...[...FACES, ...MORE_FACES].map((f) => [f.id, f.family])]);

/** A small picture of a look: its fill, line and corners around its letters. */
function LookSwatch({ look, className = "h-8 w-[52px]" }: { look: Look; className?: string }) {
  const { shape: s, text: t } = look;
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center overflow-hidden text-[14px] ${className}`}
      style={{
        background: s?.backgroundColor,
        border: s && s.strokeColor !== "transparent" ? `${Math.min(3, s.strokeWidth)}px ${s.strokeStyle} ${s.strokeColor}` : undefined,
        borderRadius: s ? Math.min(12, s.radius * 0.6) : undefined,
        opacity: Math.max(0.25, look.opacity / 100),
        color: t?.strokeColor ?? s?.strokeColor,
        fontFamily: t ? `"${FAMILY[t.fontFamily]}", sans-serif` : undefined,
      }}
    >
      {t || !s ? "Aa" : ""}
    </span>
  );
}

type Pt = { x: number; y: number };

/** The roller in hand: click a shape to give it the style, or drag across several. */
export function StyleRoller({ look, engine, onDone }: { look: Look; engine: Engine; onDone(): void }) {
  const [at, setAt] = useState<Pt | null>(null);
  const [from, setFrom] = useState<Pt | null>(null);
  const { api, app } = engine;
  const scene = (p: Pt) => viewportCoordsToSceneCoords({ clientX: p.x, clientY: p.y }, api.getAppState());
  const under = (p: Pt) => {
    const { x, y } = scene(p);
    return lookTargets(app.getElementAtPosition(x, y), x, y, api.getSceneElements());
  };
  const dragged = !!from && !!at && Math.hypot(at.x - from.x, at.y - from.y) > 6;
  const across = (a: Pt, b: Pt) => {
    const [p, q] = [scene(a), scene(b)];
    const [x1, x2, y1, y2] = [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y)];
    return api.getSceneElements().filter((e) => !e.locked && e.type !== "frame" && e.x < x2 && e.x + e.width > x1 && e.y < y2 && e.y + e.height > y1);
  };
  const targets = at ? (dragged ? across(from!, at) : under(at)) : [];
  const st = api.getAppState();
  const place = (e: ExcalidrawElement) => ({
    left: (e.x + st.scrollX) * st.zoom.value - 4,
    top: (e.y + st.scrollY) * st.zoom.value - 4,
    width: e.width * st.zoom.value + 8,
    height: e.height * st.zoom.value + 8,
    transform: e.angle ? `rotate(${e.angle}rad)` : undefined,
  });
  const outlined = targets.filter((e) => !(e.type === "text" && e.containerId) && (targets.length === 1 || e.type !== "line"));
  return (
    <>
      <div
        className="absolute inset-0 z-[5] cursor-none touch-none"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setFrom({ x: e.clientX, y: e.clientY });
          setAt({ x: e.clientX, y: e.clientY });
        }}
        onPointerMove={(e) => setAt({ x: e.clientX, y: e.clientY })}
        onPointerUp={() => {
          if (from && targets.length) void applyLook(engine, new Set(targets.map((e) => e.id)), look);
          setFrom(null);
        }}
        onPointerCancel={() => setFrom(null)}
        onPointerLeave={() => !from && setAt(null)}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => e.currentTarget.parentElement?.querySelector("canvas.interactive")?.dispatchEvent(new WheelEvent("wheel", e.nativeEvent))}
      >
        {outlined.map((e) => (
          <span key={e.id} aria-hidden="true" className="pointer-events-none absolute rounded-[6px] border-2 border-cobalt" style={place(e)} />
        ))}
        {dragged && (
          <span
            aria-hidden="true"
            className="pointer-events-none fixed border border-cobalt bg-cobalt/10"
            style={{ left: Math.min(from!.x, at!.x), top: Math.min(from!.y, at!.y), width: Math.abs(at!.x - from!.x), height: Math.abs(at!.y - from!.y) }}
          />
        )}
        {at && (
          // The tip of the drop is where the style lands.
          <span aria-hidden="true" className="pointer-events-none fixed grid size-[34px] rotate-90 place-items-center rounded-full rounded-bl-[4px] bg-cobalt text-on-cobalt shadow-inst" style={{ left: at.x, top: at.y }}>
            <Icon name="roller" size={18} className="-rotate-90" />
          </span>
        )}
      </div>
      <div role="toolbar" aria-label="Copying a style" className="rise absolute inset-x-0 bottom-[84px] z-[6] mx-auto flex h-12 w-fit max-w-[calc(100%-16px)] items-center gap-3 rounded-[12px] bg-inst pr-1.5 pl-2 text-[14px] text-on-inst shadow-inst">
        <LookSwatch look={look} className="h-8 w-11" />
        <span role="status">Click a shape to give it this style, or drag across several.</span>
        <button type="button" onClick={onDone} className="flex h-9 shrink-0 items-center gap-2 rounded-[8px] bg-inst-2 px-3 font-medium outline-none hover:bg-inst-rule focus-visible:outline-2 focus-visible:outline-cobalt">
          Done <Keys combo="Esc" tone="inst" />
        </button>
      </div>
    </>
  );
}

const same = (a: Look, b: Look | null) => JSON.stringify(a) === JSON.stringify(b);

/** Styles you saved, as pictures: click one to give it to the selection. Shown once there is one. */
export function SavedStyles({ current, run }: { current: Look | null; run: Run }) {
  const saved = useAssets("style");
  const styles = saved.flatMap(({ id, name, data }) => {
    const look = readLook(data);
    // A style of text alone is with the text controls (TextStyles).
    return look?.shape ? [{ id, name, look }] : [];
  });
  if (!styles.length) return null;
  const known = styles.find((s) => same(s.look, current));
  return (
    <Section title="Saved styles" value={known?.name}>
      <ul className="grid grid-cols-3 gap-x-2 gap-y-2.5">
        {styles.map((s) => {
          const on = s === known;
          return (
            <li key={s.id} className="group relative">
              <Renameable id={s.id} name={s.name} label="Style name">
                {(rename) => (
                  <>
                    <AriaButton
                      aria-label={`Use the style ${s.name}`}
                      aria-pressed={on}
                      onPress={() => run("drawlith:useStyle", s.look)}
                      className="grid w-full justify-items-center gap-1 rounded-[9px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt"
                    >
                      <span className={`grid h-[52px] w-full place-items-center rounded-[9px] bg-paper-2 ${on ? "shadow-[0_0_0_1.5px_var(--cobalt)]" : "group-hover:bg-paper-3"}`}>
                        <LookSwatch look={s.look} />
                      </span>
                      <span className={`w-full truncate text-center text-[13px] leading-[18px] ${on ? "font-semibold text-cobalt" : ""}`}>{s.name}</span>
                    </AriaButton>
                    <span className="absolute top-0.5 right-0.5 flex rounded-[6px] bg-paper opacity-0 shadow-[0_0_0_1px_var(--rule)] group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                      <IconButton icon="pen" size={24} label={`Rename the style ${s.name}`} tooltip="top" onPress={rename} />
                      <IconButton icon="close" size={24} label={`Remove the style ${s.name}`} tooltip="top" onPress={() => void removeAsset(s.id)} />
                    </span>
                  </>
                )}
              </Renameable>
            </li>
          );
        })}
        {!known && current?.shape && (
          <li>
            <TooltipTrigger delay={350} closeDelay={0}>
              <AriaButton
                aria-label="Save this style"
                onPress={() => run("drawlith:saveStyle")}
                className="grid w-full justify-items-center gap-1 rounded-[9px] text-muted outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt data-[hovered]:text-ink"
              >
                <span className="grid h-[52px] w-full place-items-center rounded-[9px] border-[1.5px] border-dashed border-rule-strong">
                  <Icon name="plus" size={18} />
                </span>
                <span className="text-[13px] leading-[18px]">Save this</span>
              </AriaButton>
              <Tip placement="top" title="Save this style" hint="Keeps the fill, line, corners, opacity and text style of the selection." />
            </TooltipTrigger>
          </li>
        )}
      </ul>
    </Section>
  );
}

const TILE = "flex h-10 w-full min-w-0 items-center justify-center rounded-[8px] px-1.5 text-[14px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt";

/** The text styles you saved, each written in its own typeface. `current` is the text's, if there is one. */
export function TextStyles({ current, run }: { current: Look | null; run: Run }) {
  const saved = useAssets("style");
  const styles = saved.flatMap(({ id, name, data }) => {
    const look = readLook(data);
    return look?.text && !look.shape ? [{ id, name, look }] : [];
  });
  if (!styles.length && !current) return null;
  const known = current ? styles.find((s) => wears(current, s.look)) : undefined;
  return (
    <Section title="Text styles" value={known?.name}>
      <ul className="grid grid-cols-3 gap-1.5">
        {styles.map((s) => (
          <li key={s.id} className="group relative min-w-0">
            <Renameable id={s.id} name={s.name} label="Style name">
              {(rename) => (
                <>
                  <TooltipTrigger delay={500} closeDelay={0}>
                    <AriaButton
                      aria-label={`Use the text style ${s.name}`}
                      aria-pressed={s === known}
                      onPress={() => run("drawlith:useStyle", s.look)}
                      className={`${TILE} ${s === known ? "bg-paper text-cobalt shadow-[0_0_0_1.5px_var(--cobalt)]" : "bg-paper-2 data-[hovered]:bg-paper-3"}`}
                    >
                      <span className="truncate" style={{ fontFamily: `"${FAMILY[s.look.text!.fontFamily]}", sans-serif` }}>
                        {s.name}
                      </span>
                    </AriaButton>
                    <Tip placement="top" title={`${s.name}, ${s.look.text!.fontSize}`} />
                  </TooltipTrigger>
                  <span className="absolute -top-1.5 -right-1.5 flex rounded-[6px] bg-paper opacity-0 shadow-[0_0_0_1px_var(--rule)] group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                    <IconButton icon="pen" size={24} label={`Rename the text style ${s.name}`} tooltip="top" onPress={rename} />
                    <IconButton icon="close" size={24} label={`Remove the text style ${s.name}`} tooltip="top" onPress={() => void removeAsset(s.id)} />
                  </span>
                </>
              )}
            </Renameable>
            </li>
        ))}
        {current && !known && (
          <li>
            <TooltipTrigger delay={350} closeDelay={0}>
              <AriaButton aria-label="Save this text style" onPress={() => run("drawlith:saveStyle", current)} className={`${TILE} gap-1 border-[1.5px] border-dashed border-rule-strong text-muted data-[hovered]:text-ink`}>
                <Icon name="plus" size={16} /> Save
              </AriaButton>
              <Tip placement="top" title="Save this text style" hint="Keeps its size, typeface, colour, spacing and effects, to use on any board." />
            </TooltipTrigger>
          </li>
        )}
      </ul>
    </Section>
  );
}
