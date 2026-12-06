import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "./button";
import { Mark } from "./wordmark";

/** Full-screen state for loading, missing and error screens: a blank plate inside crop marks. */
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
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm" aria-busy={busy || undefined}>
        <div className={busy ? "animate-pulse" : ""}>
          <Mark size={28} />
        </div>
        <h1 className="mt-5 text-[22px] leading-7 font-semibold tracking-[-0.01em]">{title}</h1>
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
