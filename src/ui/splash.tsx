import Link from "next/link";
import type { ReactNode } from "react";

/** Full-screen message for loading, empty and error states. */
export function Splash({ title, children, action }: { title: string; children?: ReactNode; action?: { href: string; label: string } }) {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm space-y-3">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {children && <div className="text-pencil">{children}</div>}
        {action && (
          <Link href={action.href} className="inline-block rounded-md bg-graphite px-4 py-2 text-sm font-medium text-stone">
            {action.label}
          </Link>
        )}
      </div>
    </main>
  );
}
