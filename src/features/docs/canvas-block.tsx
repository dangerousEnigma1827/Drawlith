"use client";

import "./doc.css";
import { CaptureUpdateAction, convertToExcalidrawElements, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawEmbeddableElement, NonDeleted } from "@excalidraw/excalidraw/element/types";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { JSONContent } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Mathematics from "@tiptap/extension-mathematics";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { BLOCK_LINK, isCodeOnly, isRichBlock, PAD_Y, richOf } from "./rich-flatten";
import { CodeBlock } from "./code-block";
import { Callout } from "./extensions";
import { FormatMenu } from "./format-menu";

/**
 * Rich text on the canvas: an engine "embeddable" element whose content (ProseMirror JSON and its
 * plain text) lives in the element's customData. Because it is an element, undo, sync, copy,
 * duplicate and history all work as for any shape; concurrent typing in the same block is
 * last-writer-wins per block, like every element (documents are where people co-write).
 */

const WIDTH = 360;
// ProseMirror builds attrs without a prototype; the engine's element clone needs plain objects.
const plain = (doc: JSONContent): JSONContent => JSON.parse(JSON.stringify(doc));
const textOf = (ed: { getText(o: { blockSeparator: string }): string }) => ed.getText({ blockSeparator: "\n" }).replace(/\n{2,}/g, "\n").trim();
const EMPTY: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

const CODE: JSONContent = { type: "doc", content: [{ type: "codeBlock", attrs: { language: null } }] };

/** A rich text block in the middle of the view, ready to write in; `code` starts it as a code block. */
export function insertRichBlock(api: ExcalidrawImperativeAPI, opts: { code?: boolean } = {}) {
  const width = opts.code ? 520 : WIDTH;
  const s = api.getAppState();
  const x = -s.scrollX + s.width / 2 / s.zoom.value - width / 2;
  const y = -s.scrollY + s.height / 2 / s.zoom.value - 60;
  // The engine has no constructor for embeddables in this form: make a rectangle, then retype it.
  const [rect] = convertToExcalidrawElements([
    // A code block brings its own surface and edge.
    { type: "rectangle", x, y, width, height: 56, backgroundColor: opts.code ? "transparent" : "#ffffff", fillStyle: "solid", strokeColor: opts.code ? "transparent" : "#ced4da", strokeWidth: 1, roughness: 0, roundness: { type: 3, value: 10 } },
  ] as never);
  const block = { ...rect, type: "embeddable", link: BLOCK_LINK, customData: { drawlithRich: { doc: opts.code ? CODE : EMPTY, text: "" } } } as unknown as NonDeleted<ExcalidrawEmbeddableElement>;
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), block],
    appState: { selectedElementIds: { [block.id]: true } } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  activateRichBlock(api, block.id);
  return block;
}

/** Start typing in a block. The engine matches the active embed by reference, and resets it during the frame it was inserted in. */
export function activateRichBlock(api: ExcalidrawImperativeAPI, id: string) {
  setTimeout(() => {
    const element = api.getSceneElements().find((e) => e.id === id);
    if (element) api.updateScene({ appState: { activeEmbeddable: { element, state: "active" }, selectedElementIds: { [id]: true } } as never, captureUpdate: CaptureUpdateAction.NEVER });
  }, 100);
}

/** What the engine shows for a rich block: a small editor that writes back to the element. */
export function RichBlock({ element, appState, api, canEdit }: { element: ExcalidrawEmbeddableElement; appState: AppState; api: ExcalidrawImperativeAPI | null; canEdit: boolean }) {
  const active = appState.activeEmbeddable?.element.id === element.id && appState.activeEmbeddable.state === "active";
  const rich = richOf(element)!;
  const code = isCodeOnly(rich.doc);
  const pad = code ? 0 : PAD_Y;
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Write content and height back to the element (one undo step per pause in typing). */
  const commit = (patch: { doc?: JSONContent; text?: string; height?: number }) => {
    if (!api) return;
    const all = api.getSceneElementsIncludingDeleted();
    const current = all.find((e) => e.id === element.id);
    if (!current || !isRichBlock(current)) return;
    const was = richOf(current)!;
    const next = { doc: patch.doc ?? was.doc, text: patch.text ?? was.text };
    const height = patch.height ?? current.height;
    if (next.doc === was.doc && Math.abs(height - current.height) < 1) return;
    const updated = newElementWith(current, { customData: { ...current.customData, drawlithRich: next }, height });
    const act = api.getAppState().activeEmbeddable;
    api.updateScene({
      elements: all.map((e) => (e.id === element.id ? updated : e)),
      // The engine knows the active block by reference: keep it active across the write.
      ...(act?.element.id === element.id ? { appState: { activeEmbeddable: { ...act, element: updated } } as never } : {}),
      // Height follows content, so it is not a step of its own (and must not clear redo).
      captureUpdate: patch.doc ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER,
    });
  };
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  const editor = useEditor({
    immediatelyRender: false,
    editable: canEdit && active,
    content: rich.doc,
    editorProps: { attributes: { class: "doc-prose rich-block-prose", "aria-label": "Rich text block", "data-type": "wysiwyg" } },
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      Mathematics.configure({ katexOptions: { throwOnError: false } }),
      CodeBlock,
      Callout,
      Placeholder.configure({ placeholder: ({ node }) => (node.type.name === "codeBlock" ? "Write or paste code" : "Write here. # for a heading, - for a list") }),
    ],
    onUpdate: ({ editor: ed }) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => commitRef.current({ doc: plain(ed.getJSON()), text: textOf(ed) }), 250);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(canEdit && active);
    if (active && canEdit) {
      editor.commands.focus("end");
      // The editor keeps an empty paragraph after a last code block; start in the code instead.
      const { $from } = editor.state.selection;
      if (editor.state.doc.childCount > 1 && $from.parent.type.name === "paragraph" && !$from.parent.content.size) editor.commands.setTextSelection($from.pos - 2);
    }
    // Leaving the block saves at once.
    if (!active && timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      commitRef.current({ doc: plain(editor.getJSON()), text: textOf(editor) });
    }
  }, [editor, active, canEdit]);

  // Someone else (or undo) changed the block: show it, unless you are typing in it.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(rich.doc)) editor.commands.setContent(rich.doc, { emitUpdate: false });
  }, [editor, rich.doc]);

  // Height follows the content; width is yours to drag.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const want = Math.ceil(el.scrollHeight + 2 * pad);
      if (Math.abs(want - element.height) > 1) commitRef.current({ height: want });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [element.height, pad]);

  return (
    <div
      className={`rich-block light-surface h-full w-full overflow-hidden rounded-[9px] text-[#1b1d23] ${code ? "rich-code" : ""}`}
      style={{ padding: code ? 0 : `${PAD_Y}px 18px`, background: element.backgroundColor }}
      onKeyDown={(e) => {
        // Escape hands the keyboard back to the canvas.
        if (e.key === "Escape" && api) {
          e.stopPropagation();
          editor?.commands.blur();
          api.updateScene({ appState: { activeEmbeddable: null } as never, captureUpdate: CaptureUpdateAction.NEVER });
          e.currentTarget.closest<HTMLElement>(".excalidraw-container")?.focus();
        }
      }}
    >
      <div ref={box}>
        <EditorContent editor={editor} />
        {/* The block is clipped and scaled with the board: the format menu floats above the page. */}
        {editor && active && canEdit && <FormatMenu editor={editor} appendTo={() => document.body} />}
      </div>
    </div>
  );
}
