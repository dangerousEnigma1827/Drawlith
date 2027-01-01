"use client";

import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { Button, ListBox, ListBoxItem, Popover, Select as AriaSelect } from "react-aria-components";
import { Icon } from "./icons";
import { menuItemClass } from "./menu";

export type SelectOption<T extends string | number> = {
  value: T;
  label: string;
  /** Beside the name, in muted words. */
  hint?: string;
  /** In front of the name: a small picture of it. */
  picture?: ReactNode;
  /** How the name is written, e.g. in the typeface it names. */
  style?: CSSProperties;
};

/**
 * One of many, in a list that opens over everything, turns upwards near the bottom of the screen and
 * scrolls when it is long. Typing finds an option.
 *
 * Its keys are its own: a letter that finds an option must not also pick a tool on the board. They stop
 * here, and the board's own shortcuts leave anything inside [data-select] alone. Escape and Tab go on,
 * to close the list and to move out of it.
 */
export function Select<T extends string | number>({
  label,
  value,
  placeholder,
  options,
  onChange,
  disabled,
  className = "field h-9 max-w-full min-w-44 justify-between gap-2 rounded-[8px] pr-2 pl-3 text-[14px]",
}: {
  label: string;
  /** null, or a value that isn't an option, shows the placeholder. */
  value: T | null;
  placeholder?: string;
  options: readonly SelectOption<T>[];
  onChange(v: T): void;
  disabled?: boolean;
  className?: string;
}) {
  const current = options.find((o) => o.value === value);
  const keep = (e: KeyboardEvent) => void (!["Escape", "Tab"].includes(e.key) && !e.ctrlKey && !e.metaKey && e.stopPropagation());
  return (
    <div data-select onKeyDown={keep} className="max-w-full min-w-0">
      {/* Keys with a letter in front, so that an empty value is an option too. */}
      <AriaSelect aria-label={label} isDisabled={disabled} selectedKey={current ? `v${value}` : null} onSelectionChange={(k) => k !== null && k !== `v${value}` && onChange(options.find((o) => `v${o.value}` === k)!.value)}>
        {/* The press lands on the button itself: inside a document, the editor takes presses on anything else. */}
        <Button className={`flex items-center ${className}`}>
          <span className="pointer-events-none flex min-w-0 items-center gap-2">
            {current?.picture}
            <span className="truncate" style={current?.style}>
              {current?.label ?? placeholder ?? String(value)}
            </span>
          </span>
          <Icon name="down" size={16} className="pointer-events-none shrink-0 opacity-70" />
        </Button>
        <Popover offset={6} containerPadding={8} className="rise flex min-w-[max(var(--trigger-width),200px)] max-w-[calc(100vw-16px)] flex-col rounded-[12px] border border-rule bg-paper text-ink shadow-doc">
          {/* data-words: used while writing on the board, it leaves the text open. */}
          <div data-select data-words onKeyDown={keep} className="flex min-h-0 flex-col">
            <ListBox items={options} className="max-h-[360px] min-h-0 scroll-py-1 overflow-y-auto overscroll-contain p-1">
              {(o) => (
                <ListBoxItem id={`v${o.value}`} textValue={o.label} className={`${menuItemClass()} data-[selected]:bg-cobalt-soft data-[selected]:text-cobalt data-[selected]:data-[focused]:brightness-95`}>
                  {({ isSelected }) => (
                    <>
                      {o.picture}
                      <span className="truncate" style={o.style}>
                        {o.label}
                      </span>
                      <span className={`ml-auto pl-4 text-[13px] ${isSelected ? "" : "text-muted"}`}>{o.hint}</span>
                      <Icon name="check" size={16} strokeWidth={2.2} className={isSelected ? "shrink-0" : "invisible shrink-0"} />
                    </>
                  )}
                </ListBoxItem>
              )}
            </ListBox>
          </div>
        </Popover>
      </AriaSelect>
    </div>
  );
}
