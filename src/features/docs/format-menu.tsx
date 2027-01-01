"use client";

import { PluginKey } from "@tiptap/pm/state";
import { useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useState, type ReactNode } from "react";
import { MOD, SHIFT } from "@/features/editor/chrome/keys";
import { huesOf, useBoardPalette } from "@/features/editor/palette";
import { Tipped } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { CALLOUT_TONES, type CalloutTone } from "./extensions";

// Text colours and highlights. Highlights are the sticky-note papers of the canvas.
const INKS = [
  { name: "Default", value: null },
  { name: "Grey", value: "#6b7180" },
  { name: "Red", value: "#e03131" },
  { name: "Orange", value: "#e8590c" },
  { name: "Green", value: "#2f9e44" },
  { name: "Blue", value: "#1971c2" },
  { name: "Violet", value: "#7048e8" },
] as const;
const PAPERS = [
  { name: "Yellow", value: "#ffec99" },
  { name: "Green", value: "#b2f2bb" },
  { name: "Pink", value: "#fcc2d7" },
  { name: "Blue", value: "#a5d8ff" },
  { name: "Orange", value: "#ffd8a8" },
  { name: "Violet", value: "#d0bfff" },
] as const;
const TONE: Record<CalloutTone, string> = { yellow: "#fcc419", blue: "#4dabf7", green: "#51cf66", pink: "#f06595", violet: "#9775fa" };

/** The same colours by name from the board's own palette, if it has one. */
function useInks() {
  const palette = useBoardPalette();
  if (!palette) return { inks: INKS, papers: PAPERS };
  const shade = (name: string, i: number) => huesOf(palette).find((h) => h.name === name)!.shades[i];
  return {
    inks: INKS.map((c) => ({ ...c, value: c.value && c.name !== "Grey" ? shade(c.name, 2) : c.value })),
    papers: PAPERS.map((c) => ({ ...c, value: shade(c.name, 0) })),
  };
}

function Tool({ label, shortcut, active, onPress, children, wide }: { label: string; shortcut?: string; active?: boolean; onPress(): void; children: ReactNode; wide?: boolean }) {
  return (
    <Tipped title={label} shortcut={shortcut} placement="top">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onPress}
        className={`grid h-8 shrink-0 place-items-center rounded-[7px] text-[14px] ${wide ? "px-2" : "w-8"} ${active ? "bg-cobalt text-on-cobalt" : "hover:bg-inst-2"}`}
      >
        {children}
      </button>
    </Tipped>
  );
}

const bar = "rise flex max-w-[calc(100vw-16px)] items-center overflow-x-auto [scrollbar-width:none] gap-0.5 rounded-[11px] bg-inst p-1 text-on-inst shadow-inst";
const Sep = () => <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-inst-rule" />;

/** On a text selection: block type, marks, link and colour, on the dark instrument of the canvas. */
export function FormatMenu({ editor, appendTo }: { editor: Editor; /** Where the menu mounts, when the editor sits in a clipped box. */ appendTo?: () => HTMLElement }) {
  const [panel, setPanel] = useState<null | "link" | "colour" | "block">(null);
  // The highlighter button repeats the last highlight colour picked.
  const { inks, papers } = useInks();
  const [picked, setPaper] = useState<string | null>(null);
  const paper = picked ?? papers[0].value;
  const [href, setHref] = useState("");
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      block: e.isActive("heading", { level: 1 }) ? "Heading 1" : e.isActive("heading", { level: 2 }) ? "Heading 2" : e.isActive("heading", { level: 3 }) ? "Heading 3" : "Text",
      color: (e.getAttributes("textStyle").color as string | undefined) ?? null,
      highlight: e.isActive("highlight"),
    }),
  });
  const chain = () => editor.chain().focus();
  const setBlock = (b: string) => {
    if (b === "Text") chain().setParagraph().run();
    else if (b === "Code block") chain().setCodeBlock().run();
    else chain().setHeading({ level: Number(b.slice(-1)) as 1 | 2 | 3 }).run();
  };
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={new PluginKey("formatMenu")}
      appendTo={appendTo}
      options={{ placement: "top", offset: 8 }}
      // Text selections only: a selected block (drawing, image, equation) has its own controls.
      shouldShow={({ editor: e, state, from, to }) => from !== to && e.isEditable && !("node" in state.selection) && !e.isActive("codeBlock")}
      className="z-40"
    >
      <div role="toolbar" aria-label="Format text" className={bar} onKeyDown={(e) => e.key === "Escape" && setPanel(null)}>
        {panel === "link" ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const url = href.trim();
              if (url) chain().extendMarkRange("link").setLink({ href: /^[a-z]+:/i.test(url) ? url : `https://${url}` }).run();
              else chain().extendMarkRange("link").unsetLink().run();
              setPanel(null);
            }}
          >
            <input
              autoFocus
              aria-label="Link address"
              placeholder="Paste or type a link"
              value={href}
              onChange={(e) => setHref(e.target.value)}
              className="field-inst h-8 w-64 rounded-[7px] bg-inst-2! px-2 text-[14px] text-on-inst placeholder:text-on-inst-muted"
            />
            <Tool label="Apply link" wide onPress={() => {}}>
              <span className="text-[13px] font-medium">{href.trim() ? "Link" : "Remove"}</span>
            </Tool>
          </form>
        ) : panel === "block" ? (
          <div className="flex items-center gap-0.5" role="group" aria-label="Block type">
            {["Text", "Heading 1", "Heading 2", "Heading 3", "Code block"].map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={s.block === b}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setBlock(b);
                  setPanel(null);
                }}
                className={`h-8 shrink-0 rounded-[7px] px-2 text-[13.5px] font-medium ${s.block === b ? "bg-cobalt text-on-cobalt" : "hover:bg-inst-2"}`}
              >
                {b}
              </button>
            ))}
            <Tool label="Back" onPress={() => setPanel(null)}>
              <Icon name="close" size={16} />
            </Tool>
          </div>
        ) : panel === "colour" ? (
          <div className="flex items-center gap-0.5" role="group" aria-label="Colour">
            {inks.map((c) => (
              <Tool key={c.name} label={`${c.name} text`} active={s.color === c.value} onPress={() => (c.value ? chain().setColor(c.value).run() : chain().unsetColor().run())}>
                <span className="text-[15px] font-semibold" style={{ color: c.value ?? undefined }}>
                  A
                </span>
              </Tool>
            ))}
            <Sep />
            {papers.map((c) => (
              <Tool
                key={c.name}
                label={`${c.name} highlight`}
                active={editor.isActive("highlight", { color: c.value })}
                onPress={() => {
                  setPaper(c.value);
                  chain().setHighlight({ color: c.value }).run();
                }}
              >
                <span className="size-4 rounded-[4px]" style={{ background: c.value }} />
              </Tool>
            ))}
            <Tool label="No highlight" active={!s.highlight} onPress={() => chain().unsetHighlight().run()}>
              <span className="relative size-4 rounded-[4px] shadow-[inset_0_0_0_1.5px_currentColor]">
                <span className="absolute top-1/2 left-[-1px] h-[1.5px] w-[18px] -translate-y-1/2 -rotate-45 bg-current" />
              </span>
            </Tool>
            <Tool label="Back" onPress={() => setPanel(null)}>
              <Icon name="close" size={16} />
            </Tool>
          </div>
        ) : (
          <>
            {/* In the bar itself, like Link and Colour: a list of its own would take the focus and close the bar. */}
            <button
              type="button"
              aria-label={`Block type: ${s.block}`}
              aria-expanded={false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setPanel("block")}
              className="flex h-8 shrink-0 items-center gap-1 rounded-[7px] px-2 text-[13.5px] font-medium hover:bg-inst-2"
            >
              {s.block}
              <Icon name="down" size={14} className="text-on-inst-muted" />
            </button>
            <Sep />
            <Tool label="Bold" shortcut={`${MOD}B`} active={s.bold} onPress={() => chain().toggleBold().run()}>
              <span className="font-bold">B</span>
            </Tool>
            <Tool label="Italic" shortcut={`${MOD}I`} active={s.italic} onPress={() => chain().toggleItalic().run()}>
              <span className="font-serif italic">I</span>
            </Tool>
            <Tool label="Underline" shortcut={`${MOD}U`} active={s.underline} onPress={() => chain().toggleUnderline().run()}>
              <span className="underline underline-offset-2">U</span>
            </Tool>
            <Tool label="Strikethrough" active={s.strike} onPress={() => chain().toggleStrike().run()}>
              <span className="line-through">S</span>
            </Tool>
            <Tool label="Code" shortcut={`${MOD}E`} active={s.code} onPress={() => chain().toggleCode().run()}>
              <span className="font-mono text-[13px]">{"</>"}</span>
            </Tool>
            <Sep />
            <Tool
              label="Link"
              active={s.link}
              onPress={() => {
                setHref((editor.getAttributes("link").href as string | undefined) ?? "");
                setPanel("link");
              }}
            >
              <Icon name="link" size={17} />
            </Tool>
            <Tool label="Highlight" shortcut={`${MOD}${SHIFT}H`} active={s.highlight} onPress={() => (s.highlight ? chain().unsetHighlight().run() : chain().setHighlight({ color: paper }).run())}>
              <span className="flex flex-col items-center leading-none">
                <Icon name="highlighter" size={16} />
                <span className="mt-0.5 h-[3px] w-3.5 rounded-full" style={{ background: paper }} />
              </span>
            </Tool>
            <Tool label="Colour and highlight" onPress={() => setPanel("colour")}>
              <span className="flex flex-col items-center leading-none">
                <span className="text-[14px] font-semibold">A</span>
                <span className="mt-0.5 h-[3px] w-3.5 rounded-full" style={{ background: s.color ?? "#ffec99" }} />
              </span>
            </Tool>
          </>
        )}
      </div>
    </BubbleMenu>
  );
}

/** With the caret in a table or callout: what you can do to it. */
export function TableMenu({ editor }: { editor: Editor }) {
  const where = useEditorState({ editor, selector: ({ editor: e }) => (e.isActive("table") ? "table" : e.isActive("callout") ? "callout" : null) });
  const chain = () => editor.chain().focus();
  const tone = editor.getAttributes("callout").tone as CalloutTone | undefined;
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={new PluginKey("blockMenu")}
      options={{ placement: "top-start", offset: 10 }}
      shouldShow={({ editor: e, from, to }) => from === to && e.isEditable && (e.isActive("table") || e.isActive("callout"))}
      getReferencedVirtualElement={() => {
        // Anchor to the whole table or callout, not the caret.
        const { $from } = editor.state.selection;
        for (let d = $from.depth; d > 0; d--) {
          const name = $from.node(d).type.name;
          if (name === "table" || name === "callout") {
            const dom = editor.view.nodeDOM($from.before(d)) as HTMLElement | null;
            if (dom) return { getBoundingClientRect: () => dom.getBoundingClientRect(), getClientRects: () => dom.getClientRects() };
          }
        }
        return null;
      }}
      className="z-40"
    >
      {where === "table" ? (
        <div role="toolbar" aria-label="Table" className={bar}>
          <Tool label="Add a row above" wide onPress={() => chain().addRowBefore().run()}>
            <span className="text-[13px]">Row above</span>
          </Tool>
          <Tool label="Add a row below" wide onPress={() => chain().addRowAfter().run()}>
            <span className="text-[13px]">Row below</span>
          </Tool>
          <Sep />
          <Tool label="Add a column on the left" wide onPress={() => chain().addColumnBefore().run()}>
            <span className="text-[13px]">Column left</span>
          </Tool>
          <Tool label="Add a column on the right" wide onPress={() => chain().addColumnAfter().run()}>
            <span className="text-[13px]">Column right</span>
          </Tool>
          <Sep />
          <Tool label="Delete row" wide onPress={() => chain().deleteRow().run()}>
            <span className="text-[13px]">Delete row</span>
          </Tool>
          <Tool label="Delete column" wide onPress={() => chain().deleteColumn().run()}>
            <span className="text-[13px]">Delete column</span>
          </Tool>
          <Tool label="Delete table" onPress={() => chain().deleteTable().run()}>
            <Icon name="trash" size={16} />
          </Tool>
        </div>
      ) : where === "callout" ? (
        <div role="toolbar" aria-label="Callout" className={bar}>
          {CALLOUT_TONES.map((t) => (
            <Tool key={t} label={`${t[0].toUpperCase()}${t.slice(1)} callout`} active={tone === t} onPress={() => chain().setCalloutTone(t).run()}>
              <span className="size-4 rounded-full" style={{ background: TONE[t] }} />
            </Tool>
          ))}
          <Sep />
          <Tool label="Remove the callout, keep the text" wide onPress={() => chain().lift("callout").run()}>
            <span className="text-[13px]">Unwrap</span>
          </Tool>
        </div>
      ) : null}
    </BubbleMenu>
  );
}
