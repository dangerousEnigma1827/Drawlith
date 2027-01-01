"use client";

import type { ReactNode } from "react";

/** One of a few choices side by side: the chosen one is filled. The focus ring is apart from it, in ink. */
export const segmentClass = (on: boolean) => (on ? "bg-cobalt-soft text-cobalt" : "text-ink hover:bg-paper-3");

/** Arrow keys choose the next one, as in any group of radio buttons. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className = "inline-flex max-w-full flex-wrap",
}: {
  label: string;
  value: T;
  /** Value, name, and a picture of what it does, above the name. */
  options: readonly (readonly [T, string, ReactNode?])[];
  onChange(v: T): void;
  className?: string;
}) {
  const at = options.findIndex(([v]) => v === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        if (!by) return;
        e.preventDefault();
        const to = (Math.max(at, 0) + by + options.length) % options.length;
        onChange(options[to][0]);
        (e.currentTarget.children[to] as HTMLElement).focus();
      }}
      className={`gap-1 rounded-[10px] bg-paper-2 p-1 ${className}`}
    >
      {options.map(([v, name, picture], i) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={v === value}
          tabIndex={i === Math.max(at, 0) ? 0 : -1}
          onClick={() => onChange(v)}
          className={`min-w-0 rounded-[7px] text-[13.5px] font-medium transition-colors ${picture ? "flex flex-col items-center gap-1 px-2 pt-2 pb-1.5" : "h-8 truncate px-3"} ${segmentClass(v === value)}`}
        >
          {picture}
          {name}
        </button>
      ))}
    </div>
  );
}
