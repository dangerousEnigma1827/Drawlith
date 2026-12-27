"use client";

import type { ReactNode, RefObject } from "react";
import { Button as AriaButton, Dialog, DropIndicator, GridList, GridListItem, Heading, Popover, TooltipTrigger, useDragAndDrop } from "react-aria-components";
import { changePreferences, DEFAULT_PREFERENCES, readPreferences, usePreferences, type ToolSlot } from "@/lib/preferences";
import { buttonClass, Tip } from "@/ui/button";
import { Icon, type IconName } from "@/ui/icons";
import { reorder, toggled } from "../toolbar";
import { PRESETS, presetOf, resetToolbar, takeWorkspace, workspaceIn, type PresetId } from "../workspaces";
import { Options } from "./panel-parts";
import { offerUndo } from "./undo-notice";

const SLOTS: Record<ToolSlot, [string, IconName]> = {
  select: ["Select", "select"],
  hand: ["Hand", "hand"],
  shapes: ["Shapes", "shapes"],
  lines: ["Lines and arrows", "arrow"],
  draw: ["Draw and highlight", "draw"],
  text: ["Text", "text"],
  note: ["Note", "note"],
  frame: ["Frame", "frame"],
  image: ["Image", "image"],
  eraser: ["Eraser", "eraser"],
  laser: ["Laser", "laser"],
  library: ["Library", "library"],
};

/** Over the toolbar, which follows every change at once: drag to reorder, keep in view, or move under More. */
export function CustomizeToolbar({ anchor, open, onOpenChange }: { anchor: RefObject<HTMLElement | null>; open: boolean; onOpenChange(open: boolean): void }) {
  const prefs = usePreferences();
  const { toolOrder, toolHidden, toolPinned } = prefs;
  const preset = presetOf(prefs);
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((k) => ({ "drawlith/tool": String(k) })),
    onReorder: (e) =>
      changePreferences({ toolOrder: reorder(readPreferences().toolOrder, e.keys, e.target.key as ToolSlot, e.target.dropPosition === "after" ? "after" : "before") }),
    renderDropIndicator: (target) => <DropIndicator target={target} className="h-0 outline-1 outline-transparent data-[drop-target]:outline-cobalt" />,
  });
  const { toolOrder: order, toolHidden: hidden, toolPinned: pinned } = DEFAULT_PREFERENCES;
  const changed = [toolOrder, toolHidden, toolPinned].join("|") !== [order, hidden, pinned].join("|");
  const reset = () => {
    onOpenChange(false);
    changePreferences(resetToolbar(prefs));
    offerUndo("The toolbar is back to how it came.", () => changePreferences(workspaceIn(prefs)));
  };

  return (
    <Popover triggerRef={anchor} isOpen={open} onOpenChange={onOpenChange} placement="top" offset={10} className="rise flex w-[min(336px,calc(100vw-16px))] flex-col rounded-[12px] border border-rule bg-paper text-ink shadow-doc outline-none">
      <Dialog className="flex min-h-0 flex-col outline-none">
        <header className="px-4 pt-3 pb-2">
          <Heading slot="title" className="text-[16px] leading-[22px] font-semibold">
            Customize toolbar
          </Heading>
          <p className="text-[13px] leading-[18px] text-muted">Drag to reorder. Hidden tools stay under More, and their keys still work.</p>
        </header>
        <div className="px-4 pb-2">
          <Options<PresetId | "own" | "standard">
            title="Set up for"
            value={preset}
            named="Standard"
            cols={2}
            options={[
              ...PRESETS.map(({ id, name, hint }): [PresetId, string, ReactNode, string] => [id, name, <Name key={id}>{name}</Name>, hint]),
              ...(preset === "own" || prefs.ownWorkspace ? [["own", "Your own", <Name key="own">Your own</Name>, "The arrangement you made yourself."] as ["own", string, ReactNode, string]] : []),
            ]}
            onPick={(to) => to !== "standard" && changePreferences(takeWorkspace(readPreferences(), to))}
          />
        </div>
        <GridList
          aria-label="Tools in the toolbar"
          items={toolOrder.map((id) => ({ id }))}
          dependencies={[toolHidden, toolPinned]}
          dragAndDropHooks={dragAndDropHooks}
          className="min-h-0 overflow-y-auto px-1.5 outline-none"
        >
          {({ id }) => {
            const [label, icon] = SLOTS[id];
            const hides = toolHidden.includes(id);
            const pins = toolPinned.includes(id);
            return (
              <GridListItem
                id={id}
                textValue={hides ? `${label}, hidden` : label}
                className="flex h-9 cursor-grab items-center gap-2 rounded-[8px] pr-1 pl-1 text-[14px] outline-none data-[dragging]:opacity-40 data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-cobalt hover:bg-hover pointer-coarse:h-11"
              >
                <AriaButton slot="drag" aria-label={`Move ${label}`} className="grid size-7 shrink-0 place-items-center rounded-[6px] text-muted outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt">
                  <Icon name="grip" size={16} />
                </AriaButton>
                <Icon name={icon} size={18} className={hides ? "text-muted" : ""} />
                <span className={`min-w-0 flex-1 truncate ${hides ? "text-muted" : ""}`}>{label}</span>
                {id === "select" ? (
                  <span className="pr-2 text-[13px] text-muted">Always shown</span>
                ) : (
                  <>
                    {!hides && (
                      <Toggle
                        icon="pin"
                        on={pins}
                        label={`Pin ${label}`}
                        hint="When there is little room, pinned tools are the last to move under More."
                        onPress={() => changePreferences({ toolPinned: toggled(toolPinned, id) })}
                      />
                    )}
                    <Toggle
                      icon={hides ? "eyeOff" : "eye"}
                      label={hides ? `Show ${label}` : `Hide ${label}`}
                      onPress={() => changePreferences({ toolHidden: toggled(toolHidden, id) })}
                    />
                  </>
                )}
              </GridListItem>
            );
          }}
        </GridList>
        <footer className="mt-1.5 flex items-center justify-between border-t border-rule px-3 py-2">
          <button type="button" disabled={!changed} onClick={reset} className={buttonClass("quiet", "sm")}>
            Reset
          </button>
          <button type="button" onClick={() => onOpenChange(false)} className={buttonClass("secondary", "sm")}>
            Done
          </button>
        </footer>
      </Dialog>
    </Popover>
  );
}

const Name = ({ children }: { children: ReactNode }) => <span className="text-[13px] font-medium">{children}</span>;

function Toggle({ icon, label, hint, on, onPress }: { icon: IconName; label: string; hint?: string; /** Left out where the label itself changes. */ on?: boolean; onPress(): void }) {
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton
        aria-label={label}
        aria-pressed={on}
        onPress={onPress}
        className={`grid size-8 shrink-0 place-items-center rounded-[6px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-press pointer-coarse:size-10 ${on ? "text-cobalt" : "text-muted data-[hovered]:text-ink"}`}
      >
        <Icon name={icon} size={18} fill={on ? "currentColor" : "none"} />
      </AriaButton>
      <Tip placement="top" title={label} hint={hint} />
    </TooltipTrigger>
  );
}
