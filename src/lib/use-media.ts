import { useSyncExternalStore } from "react";

/** Live result of a CSS media query (false during server render). */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

const onResize = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};
/** The page's width in CSS pixels: browser zoom changes it like a resize does. */
export const useViewportWidth = () => useSyncExternalStore(onResize, () => window.innerWidth, () => 1280);
