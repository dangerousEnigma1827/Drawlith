import Link from "next/link";
import { buttonClass } from "@/ui/button";
import { Mark, Name, Wordmark } from "@/ui/wordmark";

export const REPO_URL = "https://github.com/dangerousEnigma1827/Drawlith";

const quietLink =
  "rounded-[6px] text-muted underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:text-ink";

/** The front door's top line: the name, the source, and a way in for people with an account. */
export function SiteHeader({ signIn = true }: { signIn?: boolean }) {
  return (
    <header className="mx-auto flex h-16 w-full max-w-[1240px] items-center justify-between px-5 sm:h-[72px] sm:px-8">
      <Link href="/" aria-label="Drawlith home" className="-m-1 rounded-[8px] p-1">
        <Wordmark size={26} />
      </Link>
      <nav aria-label="Site" className="flex items-center gap-1 text-[14px] font-medium sm:gap-2">
        <a href={REPO_URL} className={buttonClass("quiet", "md", "text-muted hover:text-ink")}>
          GitHub
        </a>
        {signIn && (
          <Link href="/login" className={buttonClass("secondary", "md")}>
            Sign in
          </Link>
        )}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-6 text-[13px] text-muted sm:px-8">
      <p>Free and open source, under the MIT license.</p>
      <p className="flex gap-5">
        <a href={REPO_URL} className={quietLink}>
          Source
        </a>
        <a href={`${REPO_URL}/issues`} className={quietLink}>
          Report an issue
        </a>
      </p>
    </footer>
  );
}

const MIRA = "#12b886";

/**
 * The front door has no website header: it is a board, so its navigation is the board's own
 * corner instruments, as they look in the app. Top left names the place; top right is who's here
 * and the way in.
 */
export function SiteCorners({ place, signIn = true, presence = false }: { place: string; signIn?: boolean; presence?: boolean }) {
  return (
    <header className="pointer-events-none relative z-20 flex items-start justify-between gap-2 p-2 sm:p-3">
      <div className="pointer-events-auto flex h-11 items-center rounded-[12px] bg-inst pr-1.5 pl-1.5 text-on-inst shadow-inst sm:pr-3.5">
        <Link
          href="/"
          aria-label="Drawlith home"
          className="flex h-9 items-center gap-2 rounded-[8px] px-1.5 outline-none transition-colors hover:bg-inst-2 focus-visible:outline-2 focus-visible:outline-cobalt"
        >
          <Mark size={24} />
          <Name className="text-[20px]" />
        </Link>
        <span aria-hidden="true" className="mx-1.5 text-on-inst-muted max-sm:hidden">
          /
        </span>
        <span className="text-[14px] font-semibold whitespace-nowrap max-sm:hidden">{place}</span>
      </div>
      <nav aria-label="Site" className="pointer-events-auto flex h-11 items-center gap-1 rounded-[12px] bg-inst p-1 text-[14px] font-medium whitespace-nowrap text-on-inst shadow-inst">
        {presence && (
          <span className="flex items-center gap-1.5 pr-1.5 pl-1 text-on-inst-muted max-sm:hidden">
            <span aria-hidden="true" className="grid size-7 place-items-center rounded-full text-[13px] font-semibold text-white ring-2 ring-inst" style={{ background: MIRA }}>
              M
            </span>
            <span>Mira is here</span>
            <span aria-hidden="true" className="ml-1.5 h-5 w-px bg-inst-rule" />
          </span>
        )}
        <a
          href={REPO_URL}
          className="flex h-9 items-center rounded-[8px] px-3 text-on-inst-muted outline-none transition-colors hover:bg-inst-2 hover:text-on-inst focus-visible:outline-2 focus-visible:outline-cobalt"
        >
          GitHub
        </a>
        {signIn && (
          <Link
            href="/login"
            className="flex h-9 items-center rounded-[8px] bg-cobalt px-3.5 font-semibold text-on-cobalt outline-none transition-colors hover:bg-cobalt-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            Sign in
          </Link>
        )}
      </nav>
    </header>
  );
}

/** The board's surface: the table with its dot grid, edge to edge. */
export const boardSurface = "bg-table [background-image:radial-gradient(var(--rule-strong)_1px,transparent_1px)] [background-size:24px_24px] [background-position:12px_12px]";
