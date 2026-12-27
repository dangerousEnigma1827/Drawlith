/**
 * A pinch belongs to the board, never to the page around it.
 *
 * The engine takes pinches over its canvas only. Over Drawlith's own controls the browser zoomed the
 * whole page instead, which carried the properties panel, the top bar and the zoom controls off the
 * screen; and as the canvas takes every scroll and pinch, there was no way to bring them back.
 * A page that is already zoomed (from the page before) can still be zoomed out, from anywhere.
 * The browser's own zoom (its menu and settings) is not touched.
 */
export function installPageZoomGuard() {
  const seen = window.visualViewport;
  const zoomed = () => (seen?.scale ?? 1) > 1.01;
  // Trackpad pinches and Ctrl+wheel both arrive as a wheel with ctrlKey. (Safari's own events: the engine takes those everywhere.)
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    if (zoomed() && e.deltaY > 0) e.stopPropagation();
    else e.preventDefault();
  };
  // Fingers: one still scrolls a panel, two zoom only while there is a zoom to undo.
  const root = document.documentElement;
  const touch = () => (root.style.touchAction = zoomed() ? "" : "pan-x pan-y");
  touch();
  window.addEventListener("wheel", onWheel, { capture: true, passive: false });
  seen?.addEventListener("resize", touch);
  return () => {
    root.style.touchAction = "";
    window.removeEventListener("wheel", onWheel, { capture: true });
    seen?.removeEventListener("resize", touch);
  };
}
