"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button as AriaButton, TooltipTrigger } from "react-aria-components";
import { Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";

/** Parts of the properties panel that more than one group of controls uses. */

/** Runs a board action: one of Drawlith's own ("drawlith:…") or the engine's. */
export type Run = (action: string, value?: unknown) => void;

export function Section({ title, value, field, children }: { title?: string; value?: string; /** A number field in the heading, in place of the value. */ field?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      {title && (
        <div className={`flex justify-between gap-3 text-[13px] ${field ? "h-7 items-center" : "items-baseline"}`}>
          <h3 className="font-semibold">{title}</h3>
          {field ?? (value && <span className="truncate text-muted">{value}</span>)}
        </div>
      )}
      {children}
    </section>
  );
}

/** A labelled row of choices; the current choice is named next to the title. */
export function Options<T extends string | number>({
  title,
  label = title,
  named,
  value,
  options,
  onPick,
  field,
  cols,
  children,
}: {
  /** Without one, `label` names the choices for screen readers. */
  title?: string;
  label?: string;
  /** The name of a current choice that isn't among these. */
  named?: string;
  value: T | null;
  options: [T, string, ReactNode, string?][];
  onPick(v: T): void;
  field?: ReactNode;
  /** Laid out in this many columns instead of one row. */
  cols?: number;
  /** More about the choice, below it. */
  children?: ReactNode;
}) {
  const current = options.find(([v]) => v === value)?.[1] ?? named ?? (value === null ? "Mixed" : "");
  return (
    <Section title={title} value={current} field={field}>
      <div role="group" aria-label={label} className={`gap-1 rounded-[10px] bg-paper-2 p-1 ${cols ? "grid" : "flex"}`} style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
        {options.map(([v, name, glyph, hint]) => {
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
              <Tip placement="top" title={name} hint={hint} />
            </TooltipTrigger>
          );
        })}
      </div>
      {children}
    </Section>
  );
}

/** A section folded away until you want it; it stays as you leave it. */
export function Fold({ title, id, value, children }: { title: string; id: string; /** What is set inside, readable while folded. */ value?: string; children: ReactNode }) {
  const key = `drawlith:${id}-open`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) === "on");
  return (
    <section>
      <h3>
        <AriaButton
          aria-expanded={open}
          onPress={() => {
            localStorage.setItem(key, open ? "off" : "on");
            setOpen(!open);
          }}
          className="-mx-2 flex h-8 w-[calc(100%+16px)] items-center gap-3 rounded-[7px] px-2 text-[13px] font-semibold outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2"
        >
          {title}
          <span className="min-w-0 flex-1 truncate text-right font-normal text-muted">{value}</span>
          <Icon name="down" size={16} className={`shrink-0 text-muted ${open ? "rotate-180" : ""}`} />
        </AriaButton>
      </h3>
      {open && <div className="mt-1.5">{children}</div>}
    </section>
  );
}

const shown = (v: number, decimals: number) => String(Number(v.toFixed(decimals)));

/**
 * A number you type or step with the arrow keys (Shift for ten steps). Enter or leaving the field
 * applies it, Escape puts it back. Holding an arrow key is one change, not one per step.
 */
export function NumberField({
  label,
  mark,
  unit,
  value,
  onChange,
  step = 1,
  min = -Infinity,
  max = Infinity,
  decimals = 1,
  disabled,
  compact = false,
  onFocus,
  onBlur,
}: {
  label: string;
  /** What stands in front of the number: a letter or a small drawing. */
  mark?: ReactNode;
  unit?: string;
  /** null when the selected items differ; undefined when there is nothing to show. */
  value: number | null | undefined;
  /** `done` is false while an arrow key is held. */
  onChange(v: number, done: boolean): void;
  step?: number;
  min?: number;
  max?: number;
  decimals?: number;
  /** Why it can't be changed, said in its tooltip. */
  disabled?: string;
  compact?: boolean;
  onFocus?(): void;
  onBlur?(): void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const stepped = useRef<number | null>(null);
  const cancelled = useRef(false);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const commit = () => {
    if (stepped.current !== null) {
      onChange(stepped.current, true);
      stepped.current = null;
    }
    if (draft === null) return;
    setDraft(null);
    if (cancelled.current) return void (cancelled.current = false);
    const v = Number(draft.trim().replace(",", ".").replace(/(px|%|°)$/, ""));
    if (draft.trim() && Number.isFinite(v) && (typeof value !== "number" || Math.abs(clamp(v) - value) > 0.5 * 10 ** -decimals)) onChange(clamp(v), true);
  };
  const text = draft ?? (typeof value === "number" ? shown(value, decimals) : "");
  return (
    <label
      title={disabled}
      className={`flex min-w-0 items-center rounded-[8px] border border-rule bg-paper ${compact ? "h-7 w-[62px] gap-0.5 rounded-[7px] px-2 text-[13px]" : "h-9 gap-2 px-2.5 text-[14px]"} ${
        disabled ? "text-muted" : "hover:border-rule-strong focus-within:border-(--focus-edge) focus-within:shadow-[0_0_0_3px_var(--focus-halo)]"
      }`}
    >
      {mark && (
        <span aria-hidden="true" className="grid min-w-3 shrink-0 place-items-center text-[13px] text-muted">
          {mark}
        </span>
      )}
      <input
        aria-label={label}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={text}
        disabled={!!disabled}
        placeholder={value === null ? "Mixed" : "–"}
        onChange={(e) => {
          stepped.current = null;
          setDraft(e.target.value);
        }}
        onFocus={(e) => {
          cancelled.current = false;
          e.target.select();
          onFocus?.();
        }}
        onBlur={() => {
          commit();
          onBlur?.();
        }}
        onKeyUp={(e) => {
          if ((e.key === "ArrowUp" || e.key === "ArrowDown") && stepped.current !== null) commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commit();
            requestAnimationFrame(() => (e.target as HTMLInputElement).select?.());
          } else if (e.key === "Escape") {
            cancelled.current = draft !== null;
            e.currentTarget.blur();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const typed = draft !== null && draft.trim() !== "" ? Number(draft) : NaN;
            const from = stepped.current ?? (Number.isFinite(typed) ? typed : typeof value === "number" ? value : 0);
            const next = clamp(from + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
            stepped.current = next;
            setDraft(null);
            onChange(next, false);
          }
        }}
        className={`w-0 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted disabled:cursor-not-allowed ${compact ? "text-right" : ""}`}
      />
      {unit && typeof value === "number" && <span aria-hidden="true" className="shrink-0 text-[13px] text-muted">{unit}</span>}
    </label>
  );
}

/** A slider whose whole drag, or held arrow key, is one change: `done` comes with the release. */
export function Slider({ label, value, min, max, step = 1, text, onChange, className = "" }: { label: string; value: number; min: number; max: number; step?: number; text?: string; onChange(v: number, done: boolean): void; className?: string }) {
  const moved = useRef<number | null>(null);
  const finish = () => {
    if (moved.current === null) return;
    onChange(moved.current, true);
    moved.current = null;
  };
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={text}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange((moved.current = Number(e.target.value)), false)}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyUp={finish}
      onBlur={finish}
      className={`block h-6 w-full cursor-pointer accent-[var(--cobalt)] ${className}`}
    />
  );
}
