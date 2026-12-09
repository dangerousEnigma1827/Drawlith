import Link from "next/link";
import { buttonClass } from "@/ui/button";
import { Wordmark } from "@/ui/wordmark";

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
