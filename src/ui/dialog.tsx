"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Native modal dialog: focus trapping, Escape and inert background come from the browser. */
export function Dialog({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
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
      className={`m-auto w-[calc(100vw-2rem)] rounded-xl border border-rule bg-paper p-0 text-graphite shadow-2xl backdrop:bg-black/40 ${wide ? "max-w-3xl" : "max-w-md"}`}
    >
      <div className="flex items-center justify-between border-b border-rule px-5 py-3.5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-pencil hover:bg-rule/60" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="px-5 py-4">{children}</div>
    </dialog>
  );
}
