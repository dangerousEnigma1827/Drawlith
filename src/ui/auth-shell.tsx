import type { ReactNode } from "react";
import { boardSurface, SiteCorners, SiteFooter } from "@/features/landing/site-chrome";

/**
 * Sign-in and join happen on the board, like everything else: the form is a sheet laid on it.
 * Where there's room, the board around it carries a note and a handwritten aside, the way a
 * teammate would leave them.
 */
export function AuthShell({ children, place = "Sign in", note, aside }: { children: ReactNode; place?: string; note?: string; aside?: string }) {
  return (
    <div className={`flex min-h-dvh flex-col ${boardSurface}`}>
      <SiteCorners place={place} signIn={false} />
      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-14">
        <div className="relative w-full max-w-[420px]">
          {note && (
            <div
              aria-hidden="true"
              className="absolute top-6 right-[calc(100%+64px)] hidden w-[196px] -rotate-[4deg] rounded-[4px] bg-note px-5 pt-5 pb-6 text-[23px] leading-[32px] text-[#1b1d23] shadow-[0_1px_1px_rgb(0_0_0/0.08),0_10px_22px_-10px_rgb(0_0_0/0.35)] xl:block"
              style={{ fontFamily: "Excalifont, var(--font-sans)" }}
            >
              {note}
            </div>
          )}
          {aside && (
            <div aria-hidden="true" className="absolute top-[38%] left-[calc(100%+28px)] hidden w-[230px] text-ink xl:block">
              <svg viewBox="0 0 120 60" className="-ml-2 h-[52px] w-[104px] text-muted" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M112 50C86 52 52 44 34 26 26 18 20 12 10 8" />
                <path d="M22 5 9 7.5l5 12" />
              </svg>
              <p className="mt-1 pl-6 text-[24px] leading-[30px]" style={{ fontFamily: "Excalifont, var(--font-sans)" }}>
                {aside}
              </p>
            </div>
          )}
          <div className="settle relative rounded-[16px] bg-paper px-6 py-8 shadow-doc sm:px-10 sm:py-10">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
