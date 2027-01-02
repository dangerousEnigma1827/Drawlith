import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

/** What the moving controls change now: the selection. The board says (see setTarget). */
let target = () => "";
export function setTarget(of: () => string) {
  target = of;
  return () => void (target === of && (target = () => ""));
}

/**
 * Changes from a control that sends many while it moves: at most one a frame, always the newest, so a
 * slow board drops the ones in between instead of queueing them. `finish` applies the last one at once as
 * `done`, the undo step for the whole move. A move belongs to what was selected when it began: if that
 * is no longer selected, what was still waiting is dropped rather than given to something else.
 */
export function perFrame<T>(apply: (v: T, done: boolean) => void) {
  let frame = 0;
  let next: T;
  let on: string | null = null;
  const send = (v: T) => {
    next = v;
    on = target();
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      if (on === target()) apply(next, false);
      else on = null;
    });
  };
  const finish = () => {
    if (on === null) return;
    const still = on === target();
    cancelAnimationFrame(frame);
    frame = 0;
    on = null;
    if (still) apply(next, true);
  };
  return { send, finish, moving: () => on !== null };
}

/** Before a click reaches the board and changes the selection, and before the page is left or hidden. */
function onEnd(end: (e: Event) => void) {
  const hidden = (e: Event) => document.visibilityState === "hidden" && end(e);
  const on = { pointerdown: end, popstate: end, pagehide: end, visibilitychange: hidden };
  for (const [name, f] of Object.entries(on)) window.addEventListener(name, f, true);
  return () => {
    for (const [name, f] of Object.entries(on)) window.removeEventListener(name, f, true);
  };
}

/** Typed text that leaving the field applies is applied in time, too: the board changes its selection before the field loses focus. */
export function useDraftEnd(typing: boolean, commit: () => void) {
  const latest = useRef(commit);
  useEffect(() => void (latest.current = commit));
  useEffect(() => (typing ? onEnd((e) => e.target !== document.activeElement && flushSync(() => latest.current())) : undefined), [typing]);
}

export function usePerFrame<T>(onChange: (v: T, done: boolean) => void) {
  const latest = useRef(onChange);
  useEffect(() => void (latest.current = onChange));
  const pace = useRef<ReturnType<typeof perFrame<T>>>(undefined);
  useLayoutEffect(() => {
    const p = (pace.current = perFrame<T>((v, done) => latest.current(v, done)));
    // At once, so the board has the change, saved and in its history, before whatever comes next.
    const stop = onEnd(() => p.moving() && flushSync(p.finish));
    return () => {
      stop();
      p.finish();
    };
  }, []);
  const [controls] = useState(() => ({ send: (v: T) => pace.current?.send(v), finish: () => pace.current?.finish() }));
  return controls;
}

/** The same for an input that is dragged: it shows where it was dragged to until the board catches up. */
export function useLive<T>(value: T, onChange: (v: T, done: boolean) => void) {
  const [live, setLive] = useState<{ v: T; over: T } | null>(null);
  const { send, finish } = usePerFrame<T>((v, done) => {
    if (done) setLive(null);
    onChange(v, done);
  });
  const change = (v: T) => {
    setLive({ v, over: value });
    send(v);
  };
  return [live && live.over === value ? live.v : value, change, finish] as const;
}
