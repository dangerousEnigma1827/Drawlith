"use client";

import { useEffect, useState } from "react";
import { Tip } from "./button";

/**
 * Tooltips for what is not a control of its own, from one place and in the shared look: the whole of a
 * name that is cut off (any `truncate` or `line-clamp-2`), or what an element says in `data-tip`, with
 * an optional second line in `data-tip-hint`. They open for the mouse, and for the keyboard on the
 * control or row that holds them. Screen readers already read the whole name.
 */
const TIPPED = "[data-tip], .truncate, .line-clamp-2";
const HOLDERS = "a, button, input, [role=row], [role=option], [role=treeitem], [role^=menuitem], [role=button]";

function tipOf(el: HTMLElement) {
  // A control with a tooltip of its own, open by now.
  if (el.closest("a, button")?.hasAttribute("aria-describedby")) return null;
  const { tip, tipHint: hint } = el.dataset;
  const cut = el.scrollWidth > el.clientWidth || (el.classList.contains("line-clamp-2") && el.scrollHeight > el.clientHeight);
  const title = tip ?? el.textContent?.trim();
  return title && (tip || hint || cut) ? { el, title, hint } : null;
}

export function Tips() {
  const [shown, setShown] = useState<ReturnType<typeof tipOf>>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let at: HTMLElement | null = null;
    const show = (el: HTMLElement | null) => {
      if (el === at) return;
      clearTimeout(timer);
      at = el;
      setShown(null);
      // A little later than the tooltips of controls, which then win.
      if (el) timer = setTimeout(() => el.isConnected && setShown(tipOf(el)), 450);
    };
    const over = (e: PointerEvent) => e.pointerType === "mouse" && show((e.target as Element).closest<HTMLElement>(TIPPED));
    const out = (e: PointerEvent) => !e.relatedTarget && show(null);
    const focus = (e: FocusEvent) => {
      if ("pointer" in document.documentElement.dataset) return;
      const el = e.target as Element;
      show(el.closest<HTMLElement>("[data-tip]") ?? (el.matches(HOLDERS) ? (el.matches(TIPPED) ? (el as HTMLElement) : el.querySelector<HTMLElement>(TIPPED)) : null));
    };
    const hide = () => show(null);
    const on = { pointerover: over, pointerout: out, focusin: focus, focusout: hide, pointerdown: hide, keydown: hide, wheel: hide };
    for (const [name, f] of Object.entries(on)) document.addEventListener(name, f as EventListener, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const [name, f] of Object.entries(on)) document.removeEventListener(name, f as EventListener, { capture: true });
    };
  }, []);
  return shown && <Tip at={shown.el} title={shown.title} hint={shown.hint} placement="top" onClose={() => setShown(null)} />;
}
