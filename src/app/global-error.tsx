"use client";

import { ErrorScreen } from "@/ui/error-screen";
import { Look } from "@/ui/look";
import { htmlClass } from "./fonts";
import "./globals.css";

/** For what breaks outside the pages themselves: it replaces the whole document, so it brings its own look. */
export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html lang="en" className={htmlClass} suppressHydrationWarning>
      <body className="min-h-full">
        <title>Something went wrong · Drawlith</title>
        <ErrorScreen error={error} />
        <Look />
      </body>
    </html>
  );
}
