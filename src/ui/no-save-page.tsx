"use client";

import { useEffect } from "react";

/**
 * Keeps the browser from saving Drawlith's web pages as files, by "Save page as" (Ctrl/⌘+S) or by
 * "download this link" (Alt+click): work saves itself, and the web page is not the board.
 */
export function NoSavePage() {
  useEffect(() => {
    // Only the browser's default is cancelled; the key still reaches every other handler.
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      // On non-Latin layouts the S key types another letter, but the browser still saves the page.
      if (e.key.toLowerCase() === "s" || (e.code === "KeyS" && !/^[a-z]$/i.test(e.key))) e.preventDefault();
    };
    // Alt+click on a link within Drawlith is an ordinary click. Real downloads, other sites and links
    // that open their own tab are left to the browser, as is a click the page has already handled.
    const onClick = (e: MouseEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]:not([download], [target])") : null;
      if (!a || a.protocol !== location.protocol || a.host !== location.host) return;
      e.preventDefault();
      a.click();
    };
    // Keys in capture: the text editor and dialogs may stop them before they get back up here.
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}
