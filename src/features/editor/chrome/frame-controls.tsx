"use client";

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { Button as AriaButton } from "react-aria-components";
import { Icon } from "@/ui/icons";
import { FRAME_SIZES } from "../frame-actions";
import { isFrame, isSkipped, slideOf, slidesOf } from "../frames";
import { Section, type Run } from "./panel-parts";

const quiet = "flex h-9 items-center justify-center gap-2 rounded-[9px] bg-paper-2 px-3 text-[14px] font-medium outline-none data-[disabled]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-3";

/** The sheet's proportions, drawn to scale with the others. */
function Sheet({ w, h }: { w: number; h: number }) {
  const k = 22 / Math.max(w, h);
  return (
    <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center">
      <span className="block rounded-[2px] border-[1.5px] border-current" style={{ width: Math.max(7, w * k), height: Math.max(7, h * k) }} />
    </span>
  );
}

/** Sizes offered while the Frame tool is in hand: one click puts such a frame on the board. */
export function FrameSizes({ run }: { run: Run }) {
  return (
    <Section title="Size" value="Or drag your own">
      <ul className="-mx-2">
        {FRAME_SIZES.map((s) => (
          <li key={s.id}>
            <AriaButton
              onPress={() => run("drawlith:addFrame", { size: s })}
              className="flex h-10 w-full items-center gap-2.5 rounded-[8px] px-2 text-left text-[14px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-paper-2"
            >
              <span className="text-muted">
                <Sheet w={s.w} h={s.h} />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
              <span className="shrink-0 text-[13px] text-muted">
                {s.w} × {s.h}
              </span>
            </AriaButton>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** One selected frame: the next one like it, and its place when presenting. */
export function FrameControls({ frame, all, run }: { frame: ExcalidrawElement; all: readonly ExcalidrawElement[]; run: Run }) {
  if (!isFrame(frame)) return null;
  const order = slidesOf(all);
  const at = order.findIndex((f) => f.id === frame.id);
  const skipped = isSkipped(frame);
  return (
    <>
      <AriaButton onPress={() => run("drawlith:addFrame", { size: { name: (frame.name || "Frame").replace(/ \d+$/, ""), w: frame.width, h: frame.height }, after: frame.id })} className={`${quiet} w-full`}>
        <Icon name="plus" size={16} /> Add a frame after this
      </AriaButton>
      <Section title="When presenting" value={`${at + 1} of ${order.length}${skipped ? ", skipped" : ""}`}>
        <div className="grid grid-cols-2 gap-2">
          <AriaButton isDisabled={at <= 0} onPress={() => run("drawlith:slide", { id: frame.id, by: -1 })} className={quiet}>
            <Icon name="back" size={16} /> Earlier
          </AriaButton>
          <AriaButton isDisabled={at >= order.length - 1} onPress={() => run("drawlith:slide", { id: frame.id, by: 1 })} className={quiet}>
            Later <Icon name="next" size={16} />
          </AriaButton>
        </div>
        <label className="flex h-7 cursor-pointer items-center gap-2.5 text-[14px]">
          <input type="checkbox" checked={skipped} onChange={(e) => run("drawlith:skipSlide", { id: frame.id, skip: e.target.checked })} className="size-4 accent-[var(--cobalt)]" />
          Skip this frame
        </label>
        {order.some((f) => slideOf(f) !== undefined) && (
          <AriaButton onPress={() => run("drawlith:slideOrder")} className="text-[13px] text-muted underline underline-offset-2 outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:text-ink">
            Use the order on the board
          </AriaButton>
        )}
      </Section>
    </>
  );
}
