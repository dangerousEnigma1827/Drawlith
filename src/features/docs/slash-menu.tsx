"use client";

import { Extension, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { matchItems, type BlockItem } from "./extensions";

type Handle = { onKeyDown(e: KeyboardEvent): boolean };
type Props = SuggestionProps<BlockItem, BlockItem>;

/** "/" at a word start opens the block menu; typing filters it, Enter inserts. */
export function slashCommand(getItems: () => BlockItem[]) {
  return Extension.create({
    name: "slashCommand",
    addProseMirrorPlugins() {
      return [
        Suggestion<BlockItem, BlockItem>({
          editor: this.editor,
          pluginKey: new PluginKey("slash"),
          char: "/",
          allowSpaces: false,
          // Only where a block may start: not inside code.
          allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
          items: ({ query }) => matchItems(getItems(), query),
          command: ({ editor, range, props }: { editor: Editor; range: Range; props: BlockItem }) => props.run(editor, range),
          render: () => {
            let renderer: ReactRenderer<Handle, Props> | null = null;
            const place = (p: Props) => {
              const rect = p.clientRect?.();
              const el = renderer?.element as HTMLElement | undefined;
              if (!rect || !el) return;
              // Below the caret, or above it when there's no room underneath.
              const below = rect.bottom + 6;
              const top = below + 360 > window.innerHeight ? Math.max(8, rect.top - 6 - Math.min(360, el.offsetHeight || 360)) : below;
              Object.assign(el.style, { position: "fixed", left: `${Math.min(rect.left, window.innerWidth - 300)}px`, top: `${top}px`, zIndex: "60" });
            };
            return {
              onStart: (p) => {
                renderer = new ReactRenderer(SlashMenu, { props: p, editor: p.editor });
                document.body.appendChild(renderer.element);
                place(p);
              },
              onUpdate: (p) => {
                renderer?.updateProps(p);
                place(p);
              },
              onKeyDown: ({ event }) => {
                if (event.key === "Escape") {
                  renderer?.destroy();
                  renderer?.element.remove();
                  renderer = null;
                  return true;
                }
                return renderer?.ref?.onKeyDown(event) ?? false;
              },
              onExit: () => {
                renderer?.destroy();
                renderer?.element.remove();
                renderer = null;
              },
            };
          },
        }),
      ];
    },
  });
}

const SlashMenu = forwardRef<Handle, Props>(function SlashMenu({ items, command }, ref) {
  const [active, setActive] = useState(0);
  const [prevItems, setPrevItems] = useState(items);
  if (prevItems !== items) {
    setPrevItems(items);
    setActive(0);
  }
  useImperativeHandle(ref, () => ({
    onKeyDown(e) {
      if (e.key === "ArrowDown") setActive((a) => (a + 1) % Math.max(1, items.length));
      else if (e.key === "ArrowUp") setActive((a) => (a - 1 + items.length) % Math.max(1, items.length));
      else if (e.key === "Enter" || e.key === "Tab") {
        if (!items[active]) return false;
        command(items[active]);
      } else return false;
      return true;
    },
  }));
  useEffect(() => {
    document.getElementById(`slash-${items[active]?.id}`)?.scrollIntoView({ block: "nearest" });
  }, [active, items]);

  if (!items.length) {
    return <div className="rise w-72 rounded-[10px] border border-rule bg-paper p-3 text-[14px] text-muted shadow-doc">No block by that name.</div>;
  }
  return (
    <div role="listbox" aria-label="Blocks" className="rise max-h-[360px] w-72 overflow-auto rounded-[10px] border border-rule bg-paper p-1.5 text-ink shadow-doc">
      {items.map((item, i) => (
        <button
          key={item.id}
          id={`slash-${item.id}`}
          type="button"
          role="option"
          aria-selected={i === active}
          onMouseEnter={() => setActive(i)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command(item)}
          className={`flex w-full items-center gap-3 rounded-[7px] px-2 py-1.5 text-left ${i === active ? "bg-table" : ""}`}
        >
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-[6px] border border-rule bg-paper text-[13px] font-semibold">
            {item.icon}
          </span>
          <span className="min-w-0">
            <span className="block text-[14px] font-medium">{item.label}</span>
            <span className="block truncate text-[12.5px] text-muted">{item.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
});
