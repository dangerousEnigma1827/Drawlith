"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Tipped } from "./button";

/**
 * Renaming in place, the same everywhere: double-click the name (or press F2, which the screen
 * turns into a `request`), the whole name is selected, Enter keeps it, Escape puts it back, and
 * clicking away keeps it. Keys typed here never reach the board or the page's shortcuts.
 */
export function InlineRename({
  value,
  onCommit,
  label,
  request = 0,
  canRename = true,
  onEditingChange,
  clickToRename = false,
  className = "",
  inputClassName = "",
  children,
}: {
  value: string;
  onCommit(next: string): void;
  /** What is being named, for the field's label: "Board name". */
  label: string;
  /** Bump to start renaming from outside (F2, a menu's Rename). */
  request?: number;
  canRename?: boolean;
  onEditingChange?(editing: boolean): void;
  /** The name is itself a control: one click (or Enter) starts renaming, as on the board's title. */
  clickToRename?: boolean;
  className?: string;
  inputClassName?: string;
  /** How the name looks when not editing; defaults to the name. */
  children?: ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const seen = useRef(request);
  const done = useRef(false);

  useEffect(() => {
    if (request === seen.current) return;
    seen.current = request;
    // Renaming starts from a keypress or menu, after that event has finished.
    if (canRename) queueMicrotask(() => setDraft(value));
  }, [request, canRename, value]);
  useEffect(() => onEditingChange?.(draft !== null), [draft, onEditingChange]);

  if (draft === null && clickToRename && canRename)
    return (
      <Tipped title={value} hint="Rename" shortcut="F2">
        <button type="button" aria-label={`${label}: ${value}. Rename`} className={className} onClick={() => setDraft(value)}>
          {children ?? value}
        </button>
      </Tipped>
    );
  if (draft === null)
    return (
      <span
        className={className}
        onDoubleClick={
          canRename
            ? (e) => {
                e.preventDefault();
                e.stopPropagation();
                setDraft(value);
              }
            : undefined
        }
        data-tip-hint={canRename ? "Double-click to rename (F2)" : undefined}
      >
        {children ?? value}
      </span>
    );

  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    const next = draft.trim();
    setDraft(null);
    if (keep && next && next !== value) onCommit(next);
  };
  return (
    <input
      aria-label={label}
      value={draft}
      maxLength={200}
      autoFocus
      onFocus={(e) => {
        done.current = false;
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onDragStart={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
      className={`rename-field ${inputClassName}`}
    />
  );
}
