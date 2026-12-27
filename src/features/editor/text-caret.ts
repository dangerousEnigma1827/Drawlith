/** A point on screen, in client pixels. */
export type Point = { x: number; y: number };

/**
 * Puts the caret of the engine's open text editor at the character nearest a point.
 *
 * A textarea can't be asked which character is under a point in every browser, but ordinary text
 * can. So the editor is mirrored for a moment by a div with the same text and styles (wrapping,
 * alignment, zoom and rotation included), and that is asked. Its padding, with the middle it turns
 * about moved along, makes points around the text count as the nearest place in it.
 */
export function placeCaret(stage: HTMLElement, { x, y }: Point) {
  const editor = stage.querySelector<HTMLTextAreaElement>("textarea.excalidraw-wysiwyg");
  // Only a placeholder space: it stays selected, so typing replaces it.
  if (!editor?.value.trim()) return;
  const mirror = document.createElement("div");
  mirror.className = editor.className;
  mirror.dir = editor.dir;
  mirror.style.cssText = editor.style.cssText;
  const { transformOrigin, marginLeft, marginTop } = getComputedStyle(editor);
  const out = (px: string, by: number) => `${parseFloat(px) + by}px`;
  Object.assign(mirror.style, { padding: "2000px", margin: `${out(marginTop, -2000)} -2000px -2000px ${out(marginLeft, -2000)}`, transformOrigin: transformOrigin.split(" ").map((p) => out(p, 2000)).join(" "), maxHeight: "none", userSelect: "text", pointerEvents: "auto" });
  const text = mirror.appendChild(document.createTextNode(editor.value));
  editor.after(mirror);
  const at = document.caretPositionFromPoint?.(x, y);
  const range = at ? null : document.caretRangeFromPoint?.(x, y);
  const [node, offset] = at ? [at.offsetNode, at.offset] : [range?.startContainer, range?.startOffset];
  mirror.remove();
  if (node === text && offset !== undefined) editor.setSelectionRange(offset, offset);
}
