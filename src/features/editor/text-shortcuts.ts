/**
 * Note-taking shortcuts inside the engine's text editor (a plain textarea):
 *   "- " or "* "  → "• "   a bullet
 *   "[] " or "[ ] " → "☐ " a checkbox, "[x] " → "☑ "
 *   Enter on a list line continues the list; Enter on an empty item ends it.
 *   Alt+Enter ticks or unticks the checkbox on the current line.
 * Edits go through the textarea's own input event, so the engine records them like typing.
 */
const BULLET = "• ";
const BOX = "☐ ";
const TICKED = "☑ ";
const PREFIXES: [RegExp, string][] = [
  // A list line the editor already started ("• ") can still become another kind of item.
  [/^(\s*)(?:[•☐☑] )?[-*] $/, BULLET],
  [/^(\s*)(?:[•☐☑] )?\[ ?\] $/, BOX],
  [/^(\s*)(?:[•☐☑] )?\[x\] $/i, TICKED],
];

function lineAt(value: string, caret: number) {
  const start = value.lastIndexOf("\n", caret - 1) + 1;
  const endIdx = value.indexOf("\n", caret);
  const end = endIdx === -1 ? value.length : endIdx;
  return { start, end, text: value.slice(start, end), before: value.slice(start, caret) };
}

function replace(t: HTMLTextAreaElement, from: number, to: number, text: string, caret: number) {
  t.setRangeText(text, from, to);
  t.setSelectionRange(caret, caret);
  t.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Pure part, tested: what typing a space turns the start of a line into. */
export function expandPrefix(before: string): string | null {
  for (const [re, out] of PREFIXES) {
    const m = before.match(re);
    if (m) return m[1] + out;
  }
  return null;
}

/** Pure part, tested: Alt+Enter on a line. */
export function toggleBox(line: string): string | null {
  const m = line.match(/^(\s*)([☐☑]) /);
  if (!m) return null;
  return m[1] + (m[2] === "☐" ? TICKED : BOX) + line.slice(m[0].length);
}

const isEditor = (t: EventTarget | null): t is HTMLTextAreaElement => t instanceof HTMLTextAreaElement && t.classList.contains("excalidraw-wysiwyg");

export function installTextShortcuts(): () => void {
  const onInput = (e: Event) => {
    const t = e.target;
    if (!isEditor(t) || (e as InputEvent).data !== " ") return;
    const caret = t.selectionStart;
    const { start, before } = lineAt(t.value, caret);
    const next = expandPrefix(before);
    if (next !== null) replace(t, start, caret, next, start + next.length);
  };
  const onKey = (e: KeyboardEvent) => {
    const t = e.target;
    if (!isEditor(t) || e.key !== "Enter" || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
    const caret = t.selectionStart;
    const line = lineAt(t.value, caret);
    if (e.altKey) {
      const toggled = toggleBox(line.text);
      if (toggled === null) return;
      e.preventDefault();
      e.stopPropagation();
      replace(t, line.start, line.end, toggled, caret);
      return;
    }
    const m = line.text.match(/^(\s*)(• |☐ |☑ )/);
    if (!m || caret < line.start + m[0].length) return;
    e.preventDefault();
    e.stopPropagation();
    if (line.text.trim() === m[2].trim()) {
      // An empty item: end the list.
      replace(t, line.start, line.end, "", line.start);
      return;
    }
    const item = m[1] + (m[2] === TICKED ? BOX : m[2]);
    replace(t, caret, caret, `\n${item}`, caret + 1 + item.length);
  };
  document.addEventListener("input", onInput, true);
  document.addEventListener("keydown", onKey, true);
  return () => {
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("keydown", onKey, true);
  };
}
