/**
 * Puts the saved theme, reduced motion and the mark of a signed-in account on <html>. It runs as text in
 * the page's first script, before anything is painted, so it can use nothing from outside itself; and again
 * whenever React builds <html> anew, which drops what the script put there (see ui/look.tsx).
 */
export function startLook() {
  const d = document.documentElement;
  let theme: string | null = null;
  try {
    theme = localStorage.getItem("drawlith:theme");
    for (const k in localStorage)
      if (/^sb-.+-auth-token$/.test(k)) {
        const s = JSON.parse(localStorage.getItem(k)!);
        if (s && s.user && !s.user.is_anonymous) d.dataset.account = "";
      }
    if (/"reducedMotion":true/.test(localStorage.getItem("drawlith:prefs") || "")) d.classList.add("reduce-motion");
  } catch {
    /* No storage: the defaults. */
  }
  if (theme === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : theme !== "light") d.classList.add("dark");
}
