import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "./button";
import { Mark } from "./wordmark";

/** An empty sheet while a board opens. Every step of opening shows this same one; it says what it is doing only when that takes a while. */
export const Opening = () => (
  <main role="status" aria-busy="true" className="sheet-face fixed inset-0 grid place-items-center">
    <p className="late text-[14px] text-muted">Opening…</p>
  </main>
);

/** Full-screen state for loading, missing and error screens. */
export function Splash({
  title,
  children,
  action,
  busy = false,
}: {
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string };
  busy?: boolean;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-6">
      <div className="w-full max-w-sm" aria-busy={busy || undefined} role={busy ? "status" : undefined}>
        <Mark size={32} />
        <h1 className="mt-6 text-[20px] leading-[26px] font-semibold tracking-[-0.01em]">{title}</h1>
        {busy && (
          <div aria-hidden="true" className="mt-4 h-[3px] w-40 overflow-hidden rounded-full bg-paper-3">
            <div className="h-full w-1/3 animate-[slide_1.1s_ease-in-out_infinite] rounded-full bg-cobalt motion-reduce:w-full motion-reduce:animate-none" />
          </div>
        )}
        {children && <div className="mt-2 text-[15px] leading-[22px] text-muted">{children}</div>}
        {action && (
          <Link href={action.href} className={buttonClass("primary", "lg", "mt-6")}>
            {action.label}
          </Link>
        )}
      </div>
    </main>
  );
}
