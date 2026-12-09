import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "@/features/landing/site-chrome";

/**
 * Sign-in and join: the landing page's table with a single sheet of paper on it, the form.
 * Same header and footer as the front page, so it reads as one place.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-table">
      <SiteHeader signIn={false} />
      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:py-12">
        <div className="settle w-full max-w-[400px] rounded-[14px] bg-paper px-6 py-8 shadow-doc sm:px-10 sm:py-10">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
