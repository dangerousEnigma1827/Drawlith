"use client";

import type { ReactNode } from "react";
import { Menu, MenuItem, MenuTrigger, Popover, Separator, SubmenuTrigger, type Placement } from "react-aria-components";
import { Icon, type IconName } from "./icons";

export type MenuEntry =
  | {
      id: string;
      label: string;
      icon?: IconName;
      /** A colour chip instead of an icon. */
      swatch?: string;
      shortcut?: string;
      danger?: boolean;
      disabled?: boolean;
      /** A second line, e.g. why the item can't be used right now. */
      note?: string;
      checked?: boolean;
      /** Opens a submenu; its items report their own ids to onAction. */
      submenu?: MenuEntry[];
    }
  | "separator"
  | { heading: string };

/** Every dropdown in Drawlith: a paper slip with icon, label and key columns. */
export function DropMenu({
  trigger,
  items,
  onAction,
  placement = "bottom end",
  label,
}: {
  /** A react-aria Button (or IconButton) that opens the menu. */
  trigger: ReactNode;
  items: MenuEntry[];
  onAction(id: string): void;
  placement?: Placement;
  label: string;
}) {
  return (
    <MenuTrigger>
      {trigger}
      <MenuPopover placement={placement} items={items} onAction={onAction} label={label} />
    </MenuTrigger>
  );
}

function MenuPopover({ placement, items, onAction, label }: { placement: Placement; items: MenuEntry[]; onAction(id: string): void; label: string }) {
  return (
    <Popover placement={placement} offset={6} className="rise min-w-60 rounded-[12px] border border-rule bg-paper p-1 text-ink shadow-doc outline-none">
      <Menu
        aria-label={label}
        onAction={(k) => onAction(String(k))}
        disabledKeys={items.flatMap((i) => (typeof i === "object" && "id" in i && i.disabled ? [i.id] : []))}
        className="max-h-[min(70vh,560px)] overflow-auto outline-none"
      >
        {items.map((item, n) =>
          item === "separator" ? (
            <Separator key={`sep-${n}`} className="mx-2.5 my-1 border-t border-rule" />
          ) : "heading" in item ? (
            <MenuItem key={`h-${n}`} id={`h-${n}`} isDisabled textValue={item.heading} className="px-2.5 pt-2.5 pb-1 text-[12.5px] font-medium text-muted outline-none">
              {item.heading}
            </MenuItem>
          ) : item.submenu ? (
            <SubmenuTrigger key={item.id}>
              <MenuItem id={item.id} textValue={item.label} className={menuItemClass()}>
                <MenuRow {...item} />
                <Icon name="next" size={16} className="text-muted" />
              </MenuItem>
              <MenuPopover placement="end top" items={item.submenu} onAction={onAction} label={item.label} />
            </SubmenuTrigger>
          ) : (
            <MenuItem key={item.id} id={item.id} textValue={item.note ? `${item.label}. ${item.note}` : item.label} className={`${menuItemClass(item.danger)} ${item.note ? "h-auto! py-1.5" : ""}`}>
              <MenuRow {...item} />
            </MenuItem>
          ),
        )}
      </Menu>
    </Popover>
  );
}

export function menuItemClass(danger?: boolean) {
  return `flex h-9 cursor-pointer items-center gap-3 rounded-[8px] px-2.5 text-[14px] outline-none transition-colors duration-75 data-[disabled]:cursor-default data-[disabled]:opacity-40 data-[focused]:bg-hover data-[pressed]:bg-press ${danger ? "text-danger data-[focused]:bg-danger/10" : ""}`;
}

export function MenuRow({ label, note, icon, swatch, shortcut, checked }: { label: string; note?: string; icon?: IconName; swatch?: string; shortcut?: string; checked?: boolean }) {
  return (
    <>
      <span className="grid w-5 shrink-0 place-items-center text-muted">
        {swatch ? (
          <span className="size-4 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]" style={{ background: swatch }} />
        ) : icon ? (
          <Icon name={icon} size={18} />
        ) : null}
      </span>
      {note ? (
        <span className="min-w-0 flex-1">
          <span className="block truncate">{label}</span>
          <span className="block text-[12.5px] leading-snug text-muted">{note}</span>
        </span>
      ) : (
        <span className="flex-1 truncate">{label}</span>
      )}
      {shortcut && <kbd className="pl-4 text-[12.5px] tracking-[0.02em] text-muted tabular-nums">{shortcut}</kbd>}
      {checked !== undefined && <span className="sr-only">{checked ? ", on" : ", off"}</span>}
      {checked !== undefined && (
        <span aria-hidden="true" className={`relative ml-1 h-[18px] w-8 shrink-0 rounded-full transition-colors ${checked ? "bg-cobalt" : "bg-paper-3"}`}>
          <span className={`absolute top-[2px] size-[14px] rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-[16px]" : "translate-x-[2px]"}`} />
        </span>
      )}
    </>
  );
}
