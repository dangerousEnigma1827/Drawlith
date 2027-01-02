"use client";

import { useEffect } from "react";
import { Button, buttonClass } from "./button";
import { Splash } from "./splash";

/** What shows when a page breaks. Both ways on load the page afresh, so nothing of the broken one stays. */
export function ErrorScreen({ error }: { error: unknown }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Splash title="Something went wrong on this page">
      <p>Your latest changes are kept on this device. Reload to carry on where you were.</p>
      <div className="mt-6 flex gap-2">
        <Button variant="primary" size="lg" onClick={() => location.reload()}>
          Reload
        </Button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a fresh page, on purpose */}
        <a href="/" className={buttonClass("secondary", "lg")}>
          Go to your boards
        </a>
      </div>
    </Splash>
  );
}
