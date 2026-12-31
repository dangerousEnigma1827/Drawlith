"use client";

import { Extension, Node, mergeAttributes, type Editor, type Range } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
// Their command types (setHeading, insertTable, ...) come with the packages.
import type {} from "@tiptap/starter-kit";
import type {} from "@tiptap/extension-list";
import type {} from "@tiptap/extension-details";
import type {} from "@tiptap/extension-table";
import type {} from "@tiptap/extension-mathematics";
import type {} from "@tiptap/extension-code-block-lowlight";

// ---------------------------------------------------------------------------
// Callouts: a block set off on a coloured slip, in the colours of the canvas's sticky notes.

export const CALLOUT_TONES = ["yellow", "blue", "green", "pink", "violet"] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (tone?: CalloutTone) => ReturnType;
      setCalloutTone: (tone: CalloutTone) => ReturnType;
    };
    findReplace: {
      setFind: (query: string, caseSensitive?: boolean) => ReturnType;
      findStep: (dir: 1 | -1) => ReturnType;
      replaceCurrent: (text: string) => ReturnType;
      replaceAll: (text: string) => ReturnType;
    };
  }
}

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      tone: {
        default: "yellow",
        parseHTML: (el) => el.getAttribute("data-tone") ?? "yellow",
        renderHTML: (a) => ({ "data-tone": a.tone }),
      },
    };
  },
  parseHTML: () => [{ tag: "aside[data-callout]" }],
  renderHTML: ({ HTMLAttributes }) => ["aside", mergeAttributes(HTMLAttributes, { "data-callout": "", class: "callout" }), 0],
  addCommands() {
    return {
      setCallout:
        (tone = "yellow") =>
        ({ commands }) =>
          commands.wrapIn(this.name, { tone }),
      setCalloutTone:
        (tone) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, { tone }),
    };
  },
  addKeyboardShortcuts() {
    return {
      // Enter on an empty last line leaves the callout, as it leaves a list.
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parent.content.size || $from.depth < 2) return false;
        const box = $from.node($from.depth - 1);
        if (box.type.name !== this.name || $from.index($from.depth - 1) !== box.childCount - 1 || box.childCount < 2) return false;
        return editor.commands.lift("paragraph");
      },
      // Backspace at the very start of an empty callout lifts the text out of it.
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parentOffset !== 0) return false;
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === this.name) return $from.index(d) === 0 && editor.commands.lift(this.name);
        }
        return false;
      },
    };
  },
});

// ---------------------------------------------------------------------------
// Find and replace: matches are highlighted in place; the current one is marked and scrolled to.

type FindState = { query: string; caseSensitive: boolean; index: number; matches: { from: number; to: number }[] };
export const findKey = new PluginKey<FindState>("drawlithFind");

function findAll(doc: EditorState["doc"], query: string, caseSensitive: boolean) {
  const out: { from: number; to: number }[] = [];
  if (!query) return out;
  const q = caseSensitive ? query : query.toLowerCase();
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const text = caseSensitive ? node.text! : node.text!.toLowerCase();
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) out.push({ from: pos + i, to: pos + i + q.length });
  });
  return out;
}

export const FindReplace = Extension.create({
  name: "findReplace",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => ({ query: "", caseSensitive: false, index: 0, matches: [] }),
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(findKey) as Partial<FindState> | undefined;
            if (!meta && !tr.docChanged) return prev;
            const next = { ...prev, ...meta };
            const matches = findAll(state.doc, next.query, next.caseSensitive);
            return { ...next, matches, index: matches.length ? Math.min(next.index, matches.length - 1) : 0 };
          },
        },
        props: {
          decorations(state) {
            const s = findKey.getState(state);
            if (!s?.matches.length) return null;
            return DecorationSet.create(
              state.doc,
              s.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === s.index ? "find-hit find-current" : "find-hit" })),
            );
          },
        },
      }),
    ];
  },
  addCommands() {
    const reveal = (editor: Editor) =>
      requestAnimationFrame(() => editor.view.dom.querySelector(".find-current")?.scrollIntoView({ block: "center" }));
    return {
      setFind:
        (query, caseSensitive = false) =>
        ({ tr, dispatch }) => {
          dispatch?.(tr.setMeta(findKey, { query, caseSensitive, index: 0 }));
          return true;
        },
      findStep:
        (dir) =>
        ({ editor, tr, dispatch }) => {
          const s = findKey.getState(editor.state);
          if (!s?.matches.length) return false;
          dispatch?.(tr.setMeta(findKey, { index: (s.index + dir + s.matches.length) % s.matches.length }));
          reveal(editor);
          return true;
        },
      replaceCurrent:
        (text) =>
        ({ editor, tr, dispatch }) => {
          const s = findKey.getState(editor.state);
          const m = s?.matches[s.index];
          if (!m) return false;
          if (text) tr.insertText(text, m.from, m.to);
          else tr.delete(m.from, m.to);
          // On to the next one, past what was just written even if it has the same words in it.
          const next = findAll(tr.doc, s.query, s.caseSensitive).findIndex((n) => n.from >= m.from + text.length);
          dispatch?.(tr.setMeta(findKey, { index: Math.max(next, 0) }));
          reveal(editor);
          return true;
        },
      replaceAll:
        (text) =>
        ({ editor, tr, dispatch }) => {
          const s = findKey.getState(editor.state);
          if (!s?.matches.length) return false;
          // Back to front, so earlier positions stay valid.
          for (const m of [...s.matches].reverse()) {
            if (text) tr.insertText(text, m.from, m.to);
            else tr.delete(m.from, m.to);
          }
          dispatch?.(tr);
          return true;
        },
    };
  },
});

// ---------------------------------------------------------------------------
// Blocks offered by the slash menu.

export interface BlockItem {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  icon: string;
  run(editor: Editor, range: Range): void;
}

export function blockItems(opts: { pickImage(): void; editMath(kind: "block" | "inline", run: (latex: string) => void): void; insertDrawing?(): void }): BlockItem[] {
  const c = (e: Editor, r: Range) => e.chain().focus().deleteRange(r);
  const items: BlockItem[] = [
    { id: "p", label: "Text", hint: "Plain writing", keywords: "paragraph text plain", icon: "T", run: (e, r) => c(e, r).setParagraph().run() },
    { id: "h1", label: "Heading 1", hint: "#", keywords: "title heading h1 big", icon: "H1", run: (e, r) => c(e, r).setHeading({ level: 1 }).run() },
    { id: "h2", label: "Heading 2", hint: "##", keywords: "heading subtitle h2", icon: "H2", run: (e, r) => c(e, r).setHeading({ level: 2 }).run() },
    { id: "h3", label: "Heading 3", hint: "###", keywords: "heading h3 small", icon: "H3", run: (e, r) => c(e, r).setHeading({ level: 3 }).run() },
    { id: "ul", label: "Bulleted list", hint: "-", keywords: "bullet list unordered ul", icon: "•", run: (e, r) => c(e, r).toggleBulletList().run() },
    { id: "ol", label: "Numbered list", hint: "1.", keywords: "numbered ordered list ol", icon: "1.", run: (e, r) => c(e, r).toggleOrderedList().run() },
    { id: "todo", label: "Checklist", hint: "[ ]", keywords: "todo task check checkbox list", icon: "☐", run: (e, r) => c(e, r).toggleTaskList().run() },
    { id: "toggle", label: "Toggle", hint: "Folds away", keywords: "toggle details collapse fold disclosure", icon: "▸", run: (e, r) => c(e, r).setDetails().run() },
    { id: "quote", label: "Quote", hint: ">", keywords: "quote blockquote citation", icon: "❝", run: (e, r) => c(e, r).toggleBlockquote().run() },
    { id: "callout", label: "Callout", hint: "A note on a coloured slip", keywords: "callout note info warning tip", icon: "!", run: (e, r) => c(e, r).setCallout().run() },
    { id: "hr", label: "Divider", hint: "---", keywords: "divider rule line separator hr", icon: "—", run: (e, r) => c(e, r).setHorizontalRule().run() },
    { id: "table", label: "Table", hint: "3 × 3", keywords: "table grid rows columns", icon: "▦", run: (e, r) => c(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { id: "code", label: "Code block", hint: "```", keywords: "code snippet program syntax programming", icon: "</>", run: (e, r) => c(e, r).toggleCodeBlock().run() },
    {
      id: "math",
      label: "Equation",
      hint: "LaTeX on its own line",
      keywords: "math equation latex formula katex block",
      icon: "∑",
      run: (e, r) => {
        c(e, r).run();
        opts.editMath("block", (latex) => e.chain().focus().insertBlockMath({ latex }).run());
      },
    },
    {
      id: "imath",
      label: "Inline equation",
      hint: "LaTeX within a line",
      keywords: "math inline latex formula katex",
      icon: "x²",
      run: (e, r) => {
        c(e, r).run();
        opts.editMath("inline", (latex) => e.chain().focus().insertInlineMath({ latex }).run());
      },
    },
    {
      id: "image",
      label: "Image",
      hint: "From your computer",
      keywords: "image picture photo upload",
      icon: "▣",
      run: (e, r) => {
        c(e, r).run();
        opts.pickImage();
      },
    },
  ];
  if (opts.insertDrawing) {
    const insert = opts.insertDrawing;
    items.splice(1, 0, {
      id: "drawing",
      label: "Drawing",
      hint: "A canvas inside the page",
      keywords: "drawing canvas sketch diagram excalidraw board embed",
      icon: "✎",
      run: (e, r) => {
        c(e, r).run();
        insert();
      },
    });
  }
  return items;
}

export const matchItems = (items: BlockItem[], query: string) => {
  const q = query.toLowerCase().trim();
  if (!q) return items;
  return items.filter((i) => i.label.toLowerCase().includes(q) || i.keywords.includes(q));
};
