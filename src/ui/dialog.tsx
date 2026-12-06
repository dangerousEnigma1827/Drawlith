"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

/** Native modal dialog: focus trapping, Escape and inert background come from the browser. */
export function Dialog({
  title,
  description,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  description?: ReactNode;
  onClose(): void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className={`pop-in m-auto w-[calc(100vw-2rem)] overflow-visible rounded-[6px] border border-rule bg-plate p-0 text-ink shadow-pop ${wide ? "max-w-3xl" : "max-w-[440px]"}`}
    >
      <header className="flex items-start gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] leading-6 font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mr-2 grid size-8 place-items-center rounded-[4px] text-muted hover:bg-bed-2 hover:text-ink"
          aria-label="Close"
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <div className="px-5 pb-5">{children}</div>
    </dialog>
  );
}
