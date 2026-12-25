"use client";

import type { ExcalidrawElement, ExcalidrawImageElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { useEffect, useRef, type ReactNode } from "react";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { Tip } from "@/ui/button";
import { fxOf, PICTURE_LOOKS, pictureMatrix, shapePath, type Fx, type Gradient, type PictureLook, type PictureShape, type Shadow } from "../effects";
import { canFx, type FxChange } from "../fx-actions";
import { markIn } from "../runs";
import { takesFill } from "../shapes";
import { MARKS } from "./format-bar";
import { Fold, NumberField, Options, Section, Slider, type Run } from "./panel-parts";

/** The value the selected things share: null when they differ. */
function shared<T>(els: readonly ExcalidrawElement[], get: (fx: Fx | undefined) => T): T | null {
  const first = get(fxOf(els[0]));
  return els.every((e) => JSON.stringify(get(fxOf(e))) === JSON.stringify(first)) ? first : null;
}
const setter = (run: Run) => (change: FxChange, done = true) => run("drawlith:fx", { change, done });

/** A small colour well: the system's picker behind a round swatch. The last colour picked is one change. */
export function Well({ label, value, onChange }: { label: string; value: string; onChange(c: string, done: boolean): void }) {
  const ref = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange);
  useEffect(() => void (latest.current = onChange));
  useEffect(() => {
    const el = ref.current;
    // React's change is the browser's "input", sent while picking; the browser's own "change" ends it.
    const done = () => latest.current(el!.value, true);
    el?.addEventListener("change", done);
    return () => el?.removeEventListener("change", done);
  }, []);
  return (
    <label title={label} className="relative grid size-7 shrink-0 cursor-pointer place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(128_128_128/0.4)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-cobalt" style={{ background: value }}>
      <span className="sr-only">{label}</span>
      <input ref={ref} type="color" value={value.slice(0, 7)} onChange={(e) => onChange(e.target.value, false)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
    </label>
  );
}

/** Named choices shown as pictures of themselves. */
function Tiles<T extends string>({ label, cols, items, value, onPick }: { label: string; cols: number; items: { id: T; name: string; face: ReactNode }[]; value: T | null; onPick(id: T): void }) {
  return (
    <div role="group" aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map(({ id, name, face }) => (
        <TooltipTrigger key={id} delay={400} closeDelay={0}>
          <AriaButton
            aria-label={name}
            aria-pressed={value === id}
            onPress={() => onPick(id)}
            className={`relative grid h-10 place-items-center overflow-hidden rounded-[8px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt ${
              value === id ? "ring-2 ring-cobalt ring-offset-2 ring-offset-paper" : "data-[hovered]:ring-2 data-[hovered]:ring-rule-strong"
            }`}
          >
            {face}
          </AriaButton>
          <Tip placement="top" title={name} />
        </TooltipTrigger>
      ))}
    </div>
  );
}

const None = () => (
  <span aria-hidden="true" className="absolute inset-0 rounded-[8px] bg-paper shadow-[inset_0_0_0_1px_var(--rule)]">
    <span className="absolute top-1/2 left-1/2 h-[1.5px] w-[150%] -translate-x-1/2 -translate-y-1/2 -rotate-[35deg] bg-danger" />
  </span>
);

// ---------------------------------------------------------------------------

const GRADIENTS: [string, string[]][] = [
  ["Dusk", ["#5f3dc4", "#e64980"]],
  ["Lagoon", ["#1864ab", "#38d9a9"]],
  ["Ember", ["#ffd43b", "#e8590c"]],
  ["Meadow", ["#d8f5a2", "#2b8a3e"]],
  ["Peach", ["#ffe3e3", "#ffa94d"]],
  ["Sky", ["#e7f5ff", "#4dabf7"]],
  ["Night", ["#1b1d23", "#364fc7"]],
];
const css = (g: Pick<Gradient, "stops"> & Partial<Gradient>) => (g.kind === "radial" ? `radial-gradient(${g.stops.join(", ")})` : `linear-gradient(${(g.angle ?? 45) + 90}deg, ${g.stops.join(", ")})`);
const Arrow = ({ turn }: { turn: number }) => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: `rotate(${turn}deg)` }}>
    <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
  </svg>
);

export function GradientControl({ selected, run }: { selected: readonly ExcalidrawElement[]; run: Run }) {
  const els = selected.filter((e) => canFx(e) && takesFill(e));
  if (!els.length) return null;
  const g = shared(els, (fx) => fx?.gradient);
  const set = setter(run);
  const pick = (value: Gradient | undefined, done = true) => set({ kind: "gradient", value }, done);
  const preset = g === undefined ? "none" : (GRADIENTS.find(([, s]) => g && s.join() === g.stops.join())?.[0] ?? null);
  return (
    <Fold title="Gradient" id="gradient" value={g === null ? "Mixed" : g ? (preset ?? "Custom") : "None"}>
      <div className="space-y-2.5">
      <Tiles
        label="Gradient"
        cols={4}
        value={preset}
        items={[{ id: "none", name: "No gradient", face: <None /> }, ...GRADIENTS.map(([name, stops]) => ({ id: name, name, face: <span className="absolute inset-0 rounded-[8px]" style={{ background: css({ stops }) }} /> }))]}
        onPick={(id) => {
          const stops = GRADIENTS.find(([n]) => n === id)?.[1];
          pick(stops && { kind: g?.kind ?? "linear", angle: g?.angle ?? 45, stops });
        }}
      />
      {g && (
        <>
          <div className="flex items-center gap-2 pt-1">
            {g.stops.map((c, i) => (
              <Well key={i} label={`Gradient colour ${i + 1}`} value={c} onChange={(next, done) => pick({ ...g, stops: g.stops.map((s, j) => (j === i ? next : s)) }, done)} />
            ))}
            <span className="h-2.5 min-w-0 flex-1 rounded-full" style={{ background: `linear-gradient(90deg, ${g.stops.join(", ")})` }} />
            <AriaButton
              onPress={() => pick({ ...g, stops: g.stops.length === 2 ? [g.stops[0], "#ffffff", g.stops[1]] : [g.stops[0], g.stops[2]] })}
              className="h-7 shrink-0 rounded-[7px] bg-paper-2 px-2 text-[13px] font-medium outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-3"
            >
              {g.stops.length === 2 ? "Add colour" : "Remove"}
            </AriaButton>
          </div>
          <Options
            title="Direction"
            value={g.kind === "radial" ? "radial" : String(g.angle)}
            field={g.kind === "linear" ? <NumberField compact label="Gradient angle" unit="°" min={-360} max={360} value={g.angle} onChange={(angle, done) => pick({ ...g, angle }, done)} /> : undefined}
            options={[
              ["0", "Across", <Arrow key="0" turn={0} />],
              ["45", "Diagonal", <Arrow key="45" turn={45} />],
              ["90", "Down", <Arrow key="90" turn={90} />],
              ["radial", "From the middle", <span key="r" className="size-4 rounded-full" style={{ background: "radial-gradient(currentColor 20%, transparent 75%)", boxShadow: "0 0 0 1.5px currentColor" }} />],
            ]}
            onPick={(v) => pick(v === "radial" ? { ...g, kind: "radial" } : { ...g, kind: "linear", angle: Number(v) })}
          />
        </>
      )}
      </div>
    </Fold>
  );
}

// ---------------------------------------------------------------------------

const SHADOWS: Record<"soft" | "lifted" | "hard", Shadow> = {
  soft: { x: 0, y: 4, blur: 12, color: "#1b1d23", opacity: 22 },
  lifted: { x: 0, y: 14, blur: 32, color: "#1b1d23", opacity: 32 },
  hard: { x: 8, y: 8, blur: 0, color: "#1b1d23", opacity: 100 },
};
const ShadowFace = ({ s }: { s?: string }) => <span className="block size-[18px] rounded-[4px] bg-paper shadow-[inset_0_0_0_1.2px_currentColor]" style={s ? { filter: `drop-shadow(${s})` } : undefined} />;

export function ShadowControl({ selected, run }: { selected: readonly ExcalidrawElement[]; run: Run }) {
  const els = selected.filter((e) => canFx(e) && !(e.type === "text" && e.containerId));
  if (!els.length) return null;
  const s = shared(els, (fx) => fx?.shadow);
  const set = (value: Shadow | undefined, done = true) => setter(run)({ kind: "shadow", value }, done);
  const kind = s === null ? null : !s ? "none" : ((Object.keys(SHADOWS) as (keyof typeof SHADOWS)[]).find((k) => JSON.stringify(SHADOWS[k]) === JSON.stringify(s)) ?? ("own" as const));
  return (
    <Fold title="Shadow" id="shadow" value={kind === null ? "Mixed" : { none: "None", soft: "Soft", lifted: "Lifted", hard: "Hard", own: "Custom" }[kind]}>
    <Options<"none" | "soft" | "lifted" | "hard" | "own">
      label="Shadow"
      value={kind}
      options={[
        ["none", "None", <ShadowFace key="n" />],
        ["soft", "Soft", <ShadowFace key="s" s="0 1.5px 1.5px rgb(from var(--ink) r g b / .4)" />],
        ["lifted", "Lifted", <ShadowFace key="l" s="0 4px 3px rgb(from var(--ink) r g b / .45)" />],
        ["hard", "Hard", <ShadowFace key="h" s="3px 3px 0 var(--ink)" />],
      ]}
      onPick={(k) => set(k === "none" || k === "own" ? undefined : SHADOWS[k])}
    >
      {s && (
        <div className="grid grid-cols-2 gap-2 pt-1">
          <NumberField label="Shadow, across" mark="X" min={-200} max={200} value={s.x} onChange={(x, done) => set({ ...s, x }, done)} />
          <NumberField label="Shadow, down" mark="Y" min={-200} max={200} value={s.y} onChange={(y, done) => set({ ...s, y }, done)} />
          <NumberField label="Shadow blur" mark="Blur" min={0} max={120} value={s.blur} onChange={(blur, done) => set({ ...s, blur }, done)} />
          <NumberField label="Shadow strength" mark="Ink" unit="%" min={0} max={100} value={s.opacity} onChange={(opacity, done) => set({ ...s, opacity }, done)} />
          <div className="col-span-2 flex items-center justify-between text-[13px] text-muted">
            <span aria-hidden="true">Colour</span>
            <Well label="Shadow colour" value={s.color} onChange={(color, done) => set({ ...s, color }, done)} />
          </div>
        </div>
      )}
    </Options>
    </Fold>
  );
}

// ---------------------------------------------------------------------------

const SHAPES: [PictureShape, string][] = [
  ["circle", "Circle"],
  ["pill", "Pill"],
  ["arch", "Arch"],
  ["hexagon", "Hexagon"],
  ["diamond", "Diamond"],
  ["star", "Star"],
  ["heart", "Heart"],
  ["blob", "Pebble"],
];
const ADJUST: [keyof PictureLook, string][] = [
  ["brightness", "Brightness"],
  ["contrast", "Contrast"],
  ["saturation", "Colour"],
  ["warmth", "Warmth"],
];

/** A picture's look, its fine adjustments and the shape it is cut to. The picture itself never changes. */
export function PictureControls({ selected, url, run }: { selected: readonly ExcalidrawElement[]; /** The first picture's file, to preview looks on. */ url(fileId: string): string | undefined; run: Run }) {
  const els = selected.filter((e): e is ExcalidrawImageElement => e.type === "image" && canFx(e));
  if (!els.length || els.length !== selected.length) return null;
  const set = setter(run);
  const p = shared(els, (fx) => fx?.picture ?? {});
  const shape = shared(els, (fx) => fx?.shape ?? "none");
  const look = PICTURE_LOOKS.find(([, v]) => JSON.stringify(Object.entries(v).sort()) === JSON.stringify(Object.entries(p ?? { x: 1 }).sort()))?.[0] ?? null;
  const src = els[0].fileId ? url(els[0].fileId) : undefined;
  return (
    <>
      <Section title="Look" value={p === null ? "Mixed" : (look ?? "Custom")}>
        <Tiles
          label="Look"
          cols={4}
          value={look}
          items={PICTURE_LOOKS.map(([name, v]) => {
            const m = pictureMatrix(v);
            const id = `look-${name}`;
            return {
              id: name,
              name,
              face: (
                <svg aria-hidden="true" className="absolute inset-0 size-full rounded-[8px]">
                  {m && (
                    <filter id={id} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
                      <feColorMatrix type="matrix" values={m.join(" ")} />
                    </filter>
                  )}
                  <image href={src} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" filter={m ? `url(#${id})` : undefined} />
                </svg>
              ),
            };
          })}
          onPick={(name) => set({ kind: "picture", value: PICTURE_LOOKS.find(([n]) => n === name)![1], whole: true })}
        />
      </Section>
      <Fold title="Adjust picture" id="adjust">
        <div className="space-y-2.5">
          {ADJUST.map(([k, name]) => {
            const v = shared(els, (fx) => fx?.picture?.[k] ?? 0);
            const change = (value: number, done: boolean) => set({ kind: "picture", value: { [k]: value } }, done);
            return (
              <div key={k} className="grid grid-cols-[78px_1fr_62px] items-center gap-2 text-[13px]">
                <span className="text-muted">{name}</span>
                <Slider label={name} min={-100} max={100} value={v ?? 0} text={v === null ? "Mixed" : String(v)} onChange={change} />
                <NumberField compact label={`${name}, exact`} min={-100} max={100} decimals={0} value={v} onChange={change} />
              </div>
            );
          })}
        </div>
      </Fold>
      <Section title="Cut to shape" value={shape === null ? "Mixed" : (SHAPES.find(([id]) => id === shape)?.[1] ?? "None")}>
        <Tiles<PictureShape | "none">
          label="Cut to shape"
          cols={5}
          value={shape}
          items={[
            { id: "none", name: "Whole picture", face: <None /> },
            ...SHAPES.map(([id, name]) => ({
              id,
              name,
              face: (
                <span className="absolute inset-0 grid place-items-center rounded-[8px] bg-paper-2">
                  <svg width="22" height="22" viewBox="-1 -1 24 24" aria-hidden="true">
                    <path d={shapePath(id, 22, id === "pill" ? 12 : 22)} transform={id === "pill" ? "translate(0 5)" : undefined} fill="currentColor" />
                  </svg>
                </span>
              ),
            })),
          ]}
          onPick={(id) => set({ kind: "shape", value: id === "none" ? undefined : id })}
        />
      </Section>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Bold, italic and so on for whole texts; while writing, the same for the selected words. */
export function MarkControls({ texts, run }: { texts: readonly ExcalidrawElement[]; run: Run }) {
  const els = texts.filter((t): t is ExcalidrawTextElement => t.type === "text" && canFx(t));
  if (!els.length) return null;
  return (
    <div role="group" aria-label="Letters" className="flex gap-1 rounded-[10px] bg-paper-2 p-1">
      {MARKS.map(({ key, name, face }) => {
        const on = els.every((t) => markIn(fxOf(t)?.text?.runs ?? [], 0, t.originalText.length, key) === true);
        return (
          <TooltipTrigger key={key} delay={400} closeDelay={0}>
            <AriaButton
              aria-label={name}
              aria-pressed={on}
              onPress={() => run("drawlith:fx", { change: { kind: "mark", key, value: !on }, done: true })}
              className={`grid h-9 flex-1 place-items-center rounded-[7px] text-[15px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt ${on ? "bg-paper text-cobalt shadow-[0_0_0_1.5px_var(--cobalt)]" : "data-[hovered]:bg-paper-3"}`}
            >
              {face}
            </AriaButton>
            <Tip placement="top" title={name} hint="All the words. To format some, select them while writing." />
          </TooltipTrigger>
        );
      })}
    </div>
  );
}

/** Letter spacing, an outline around the letters and a band of colour behind each line. */
export function TextEffects({ texts, run, children }: { texts: readonly ExcalidrawElement[]; run: Run; /** Goes first: the spacing of the lines. */ children?: ReactNode }) {
  const els = texts.filter((t) => t.type === "text" && canFx(t));
  if (!els.length) return <>{children}</>;
  const set = setter(run);
  const spacing = shared(els, (fx) => fx?.text?.spacing ?? 0);
  const outline = shared(els, (fx) => fx?.text?.outline);
  const background = shared(els, (fx) => fx?.text?.background);
  const free = els.filter((e) => !(e as ExcalidrawTextElement).containerId);
  const curve = free.length ? shared(free, (fx) => fx?.text?.curve ?? 0) : 0;
  const row = "flex h-8 items-center gap-2 text-[13px]";
  const toggle = (label: string, on: boolean, onChange: (on: boolean) => void) => (
    <label className="flex flex-1 cursor-pointer items-center gap-2.5 text-[14px]">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--cobalt)]" />
      {label}
    </label>
  );
  return (
    <Fold title="Spacing and effects" id="letters" value={outline || background || curve ? "On" : undefined}>
      <div className="space-y-2">
        {children && <div className="pb-1.5">{children}</div>}
        <div className="grid grid-cols-[78px_1fr_62px] items-center gap-2 text-[13px]">
          <span className="text-muted">Letters</span>
          <Slider label="Letter spacing" min={-10} max={60} value={spacing ?? 0} text={spacing === null ? "Mixed" : `${spacing}%`} onChange={(v, done) => set({ kind: "text", value: { spacing: v } }, done)} />
          <NumberField compact label="Letter spacing, percent of the size" unit="%" min={-10} max={200} decimals={0} value={spacing} onChange={(v, done) => set({ kind: "text", value: { spacing: v } }, done)} />
        </div>
        {free.length > 0 && (
          <div className="grid grid-cols-[78px_1fr_62px] items-center gap-2 text-[13px]">
            <span className="text-muted">Curve</span>
            <Slider label="Curve" min={-100} max={100} value={curve ?? 0} text={curve === null ? "Mixed" : `${curve}%`} onChange={(v, done) => set({ kind: "text", value: { curve: v } }, done)} />
            <NumberField compact label="Curve, percent of a circle" unit="%" min={-100} max={100} decimals={0} value={curve} onChange={(v, done) => set({ kind: "text", value: { curve: v } }, done)} />
          </div>
        )}
        <div className={row}>
          {toggle("Outline", !!outline, (on) => set({ kind: "text", value: { outline: on ? { color: "#74c0fc", width: 2 } : undefined } }))}
          {outline && (
            <>
              <Well label="Outline colour" value={outline.color} onChange={(color, done) => set({ kind: "text", value: { outline: { ...outline, color } } }, done)} />
              <NumberField compact label="Outline width" min={0.5} max={20} step={0.5} value={outline.width} onChange={(width, done) => set({ kind: "text", value: { outline: { ...outline, width } } }, done)} />
            </>
          )}
        </div>
        {/* Along an arc there is no line to put a band behind. */}
        {!curve && (
          <div className={row}>
            {toggle("Band behind", !!background, (on) => set({ kind: "text", value: { background: on ? "#ffe066" : undefined } }))}
            {background && <Well label="Band colour" value={background} onChange={(c, done) => set({ kind: "text", value: { background: c } }, done)} />}
          </div>
        )}
      </div>
    </Fold>
  );
}
