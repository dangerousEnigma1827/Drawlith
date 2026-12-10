import type { Engine } from "./engine";

/**
 * Keeps a drawing from outliving the gesture that made it.
 *
 * - Clicking (not dragging) to start an arrow or line draws a path point by point, the engine's
 *   multi-point mode. A click that lands on a shape now ends that path there, bound to the shape;
 *   before, it only added a bend and the arrow kept following the pointer until Escape. Clicks on
 *   empty board still add bends, so multi-point paths stay one deliberate click away.
 * - `finishEveryClick` (the straight highlighter): the second click always ends the stroke.
 * - A press whose release never reached the engine (let go outside the window or over another
 *   surface, the window losing focus, a cancelled pen or touch) used to leave the stroke or shape
 *   following the pointer with no button held. The release is delivered as soon as that is seen.
 */
export function installDrawingGuard(stage: HTMLElement, engine: Engine, finishEveryClick: () => boolean) {
  let pressed = false;
  let finishOnRelease = false;

  const finishPath = () => {
    if (engine.api.getAppState().multiElement) engine.run("finalize");
  };
  const release = (e?: { clientX: number; clientY: number; pointerId?: number }) => {
    if (!pressed) return;
    pressed = false;
    window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: e?.clientX ?? 0, clientY: e?.clientY ?? 0, pointerId: e?.pointerId ?? 1, pointerType: "mouse", button: 0 }));
  };

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    pressed = true;
    const s = engine.api.getAppState();
    finishOnRelease = !!s.multiElement && (s.suggestedBindings.length > 0 || finishEveryClick());
  };
  const up = () => {
    pressed = false;
    if (!finishOnRelease) return;
    finishOnRelease = false;
    // After the engine has added the clicked point.
    setTimeout(finishPath, 0);
  };
  const move = (e: PointerEvent) => {
    if (pressed && e.buttons === 0 && e.pointerType === "mouse") release(e);
  };
  const cancel = (e: PointerEvent) => release(e);
  const blur = () => {
    release();
    finishPath();
  };

  stage.addEventListener("pointerdown", down, true);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("blur", blur);
  return () => {
    stage.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("blur", blur);
  };
}
