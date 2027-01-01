"use client";

import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { TextSelection } from "@tiptap/pm/state";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { common, createLowlight } from "lowlight";
import { useState } from "react";
import { Select } from "@/ui/select";
import { enterInsert, indentUnit, outdentAt, touchedLines } from "./code-indent";

const lowlight = createLowlight(common);

/** The languages offered first; anything else lowlight knows still highlights if pasted in. */
const LANGUAGES: [string, string][] = [
  ["", "Auto-detect"],
  ["plaintext", "Plain text"],
  ["bash", "Bash"],
  ["c", "C"],
  ["cpp", "C++"],
  ["csharp", "C#"],
  ["css", "CSS"],
  ["go", "Go"],
  ["html", "HTML"],
  ["java", "Java"],
  ["javascript", "JavaScript"],
  ["json", "JSON"],
  ["kotlin", "Kotlin"],
  ["markdown", "Markdown"],
  ["php", "PHP"],
  ["python", "Python"],
  ["ruby", "Ruby"],
  ["rust", "Rust"],
  ["sql", "SQL"],
  ["swift", "Swift"],
  ["typescript", "TypeScript"],
  ["yaml", "YAML"],
];

/**
 * Code as its own kind of block: highlighted with lowlight, monospaced, indentation kept. Each
 * block carries its language, an optional file name, line numbers and wrapping, all in the
 * document, so they sync, undo and export with it. Tab and Shift+Tab indent the lines you're on;
 * Enter keeps the indent (deeper after an opening bracket); Enter on two blank lines at the end
 * leaves the block.
 */
export const CodeBlock = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      filename: { default: "", parseHTML: (el) => el.getAttribute("data-filename") ?? "", renderHTML: (a) => (a.filename ? { "data-filename": a.filename } : {}) },
      lineNumbers: { default: false, parseHTML: (el) => el.hasAttribute("data-line-numbers"), renderHTML: (a) => (a.lineNumbers ? { "data-line-numbers": "" } : {}) },
      wrap: { default: false, parseHTML: (el) => el.hasAttribute("data-wrap"), renderHTML: (a) => (a.wrap ? { "data-wrap": "" } : {}) },
    };
  },
  addKeyboardShortcuts() {
    const inCode = () => {
      const { $from, $to } = this.editor.state.selection;
      return $from.parent.type === this.type && $from.sameParent($to) ? $from : null;
    };
    const shift = (dir: 1 | -1) => () => {
      const $from = inCode();
      if (!$from) return false;
      const { from, to, empty } = this.editor.state.selection;
      const start = $from.start();
      const text = $from.parent.textContent;
      const unit = indentUnit(text, $from.parent.attrs.language);
      return this.editor.commands.command(({ tr }) => {
        if (dir === 1 && empty) {
          tr.insertText(unit, from);
          return true;
        }
        // Back to front, so earlier offsets stay valid; the selection maps along.
        for (const line of touchedLines(text, from - start, to - start).reverse()) {
          if (dir === 1) tr.insertText(unit, start + line);
          else {
            const n = outdentAt(text, line, unit);
            if (n) tr.delete(start + line, start + line + n);
          }
        }
        return true;
      });
    };
    return {
      ...this.parent?.(),
      Tab: shift(1),
      "Shift-Tab": shift(-1),
      Enter: () => {
        const $from = inCode();
        if (!$from || !this.editor.state.selection.empty) return false;
        const start = $from.start();
        const text = $from.parent.textContent;
        const at = $from.pos - start;
        // Two blank lines at the very end: leave the block, taking the blank lines away.
        const tail = /\n[ \t]*\n[ \t]*$/.exec(text.slice(0, at));
        if (at === text.length && tail) {
          return this.editor.chain().command(({ tr }) => {
            tr.delete(start + tail.index, start + at);
            return true;
          }).exitCode().run();
        }
        const { insert, cursor } = enterInsert(text, at, indentUnit(text, $from.parent.attrs.language));
        return this.editor.commands.command(({ tr }) => {
          tr.insertText(insert, $from.pos);
          tr.setSelection(TextSelection.create(tr.doc, $from.pos + cursor));
          return true;
        });
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeView);
  },
}).configure({ lowlight, defaultLanguage: null });

function CodeView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const { language, filename, lineNumbers, wrap } = node.attrs as { language: string | null; filename: string; lineNumbers: boolean; wrap: boolean };
  const editable = editor.isEditable;
  const [name, setName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const lines = node.textContent.split("\n").length;
  const known = LANGUAGES.some(([v]) => v === (language ?? ""));
  const saveName = () => {
    if (name !== null && name.trim() !== filename) updateAttributes({ filename: name.trim().slice(0, 120) });
    setName(null);
  };
  return (
    <NodeViewWrapper className="code-block" data-wrap={wrap ? "" : undefined}>
      <div className="code-head" contentEditable={false}>
        {editable ? (
          <input
            aria-label="File name"
            placeholder="File name"
            value={name ?? filename}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveName();
                editor.commands.focus();
              } else if (e.key === "Escape") setName(null);
            }}
            spellCheck={false}
            className="code-name"
          />
        ) : (
          <span className="code-name">{filename}</span>
        )}
        <Select
          label="Language"
          value={language ?? ""}
          disabled={!editable}
          options={[...(known ? [] : [{ value: language ?? "", label: language ?? "" }]), ...LANGUAGES.map(([value, label]) => ({ value, label }))]}
          onChange={(v) => updateAttributes({ language: v || null })}
          className="code-lang"
        />
        {editable && (
          <>
            <button type="button" aria-pressed={wrap} onClick={() => updateAttributes({ wrap: !wrap })} className="code-btn">
              Wrap
            </button>
            <button
              type="button"
              aria-pressed={lineNumbers && !wrap}
              disabled={wrap}
              data-tip={wrap ? "Line numbers show when wrapping is off" : undefined}
              onClick={() => updateAttributes({ lineNumbers: !lineNumbers })}
              className="code-btn"
            >
              Lines
              {wrap && <span className="sr-only">: show when wrapping is off</span>}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(node.textContent).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="code-btn"
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <span role="status" className="sr-only">
          {copied ? "Code copied" : ""}
        </span>
      </div>
      <div className="code-body">
        {lineNumbers && !wrap && (
          <div className="code-gutter" aria-hidden="true" contentEditable={false}>
            {Array.from({ length: lines }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        )}
        <pre spellCheck={false}>
          <NodeViewContent<"code"> as="code" className={language ? `language-${language}` : undefined} />
        </pre>
      </div>
    </NodeViewWrapper>
  );
}
