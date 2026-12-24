import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { TOAST_MS } from "@/lib/toast";

type EngineToast = NonNullable<AppState["toast"]>;

/** The engine doesn't say what kind of message it shows, so read it from the message (0.18.1, English). */
function lifetime({ message, duration, closable }: EngineToast) {
  // Its two closable errors, about links it can't embed.
  if (duration === Infinity || /\bembed/i.test(message)) return TOAST_MS.error;
  // Its other closable ones are "Linked element wasn't found" and "Link copied".
  return closable && !/copied/i.test(message) ? TOAST_MS.warning : TOAST_MS.info;
}

/**
 * Times the engine's toasts. Its own timer starts over on every render, so a message stayed up for
 * as long as you kept panning or drawing. This one runs from when the message first appears; the
 * same message again doesn't restart it. Escape also clears a passing message, without using up the key.
 */
export function installEngineToasts(api: ExcalidrawImperativeAPI) {
  let shown: string | null = null;
  let passing = false;
  let timer: number | undefined;

  const watch = (toast: AppState["toast"]) => {
    if (!toast) {
      clearTimeout(timer);
      shown = null;
      passing = false;
      return;
    }
    const ms = lifetime(toast);
    // Turns off the engine's timer; this runs again with the toast it sets.
    if (ms === Infinity && toast.duration !== Infinity) return api.setToast({ ...toast, duration: Infinity, closable: true });
    if (toast.message === shown) return;
    clearTimeout(timer);
    shown = toast.message;
    passing = ms !== Infinity;
    if (passing) timer = window.setTimeout(() => api.setToast(null), ms);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && passing) api.setToast(null);
  };

  watch(api.getAppState().toast);
  const stop = api.onChange((_, state) => watch(state.toast));
  window.addEventListener("keydown", onKey, true);
  return () => {
    stop();
    clearTimeout(timer);
    window.removeEventListener("keydown", onKey, true);
  };
}
