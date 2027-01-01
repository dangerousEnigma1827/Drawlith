"use client";

import { createContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

/** The open dialog around something, for what opens over it. */
export const DialogLayer = createContext<HTMLElement | null>(null);

/** Native modal dialog: focus trapping, Escape and inert background come from the browser. */
export function Dialog({
  title,
  description,
  onClose,
  children,
  footer,
  size = "md",
  bare = false,
}: {
  title: string;
  description?: ReactNode;
  onClose(): void;
  children: ReactNode;
  /** Actions, right-aligned under a rule. */
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** No header: the content brings its own (palettes, previews). */
  bare?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    setLayer(d);
    if (d && !d.open) d.showModal();
  }, []);
  const width = { sm: "max-w-[400px]", md: "max-w-[480px]", lg: "max-w-[640px]", xl: "max-w-[920px]" }[size];
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-visible rounded-[12px] border border-rule bg-paper p-0 text-ink shadow-doc ${width}`}
    >
      {/* This clips, not the dialog: a tooltip may reach past the edge. */}
      <div className="flex max-h-[calc(100dvh-2rem-2px)] flex-col overflow-hidden rounded-[11px]">
        {!bare && (
          <header className="flex shrink-0 items-start gap-4 px-6 pt-5 pb-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px] leading-[26px] font-semibold tracking-[-0.01em]">{title}</h2>
              {description && <p className="mt-1 text-[14px] text-muted">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-[8px] text-muted hover:bg-paper-2 hover:text-ink"
              aria-label="Close"
            >
              <Icon name="close" size={18} />
            </button>
          </header>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto ${bare ? "" : "px-6 pb-6"}`}>
          <DialogLayer value={layer}>{children}</DialogLayer>
        </div>
        {footer && <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-rule px-6 py-4">{footer}</footer>}
      </div>
    </dialog>
  );
}
