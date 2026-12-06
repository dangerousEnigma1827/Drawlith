"use client";

import type { ReactNode } from "react";
import { Menu, MenuItem, MenuTrigger, Popover, Separator, type Placement } from "react-aria-components";
import { Icon, type IconName } from "./icons";

export type MenuEntry =
  | { id: string; label: string; icon?: IconName; shortcut?: string; danger?: boolean; disabled?: boolean; checked?: boolean }
  | "separator";

/** Every menu in Drawlith: a plate-coloured slip with icon, label and shortcut columns. */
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
      <Popover placement={placement} offset={4} className="pop-in min-w-52 rounded-[6px] border border-rule bg-plate p-1 text-ink shadow-pop outline-none">
        <Menu
          aria-label={label}
          onAction={(k) => onAction(String(k))}
          disabledKeys={items.flatMap((i) => (i !== "separator" && i.disabled ? [i.id] : []))}
          className="max-h-[70vh] overflow-auto outline-none"
        >
          {items.map((item, n) =>
            item === "separator" ? (
              <Separator key={`sep-${n}`} className="mx-2 my-1 border-t border-rule" />
            ) : (
              <MenuItem key={item.id} id={item.id} textValue={item.label} className={menuItemClass(item.danger)}>
                <MenuRow {...item} />
              </MenuItem>
            ),
          )}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

export function menuItemClass(danger?: boolean) {
  return `flex h-8 cursor-default items-center gap-2.5 rounded-[4px] px-2 text-[13px] outline-none data-[disabled]:opacity-40 data-[focused]:bg-bed-2 ${danger ? "text-danger" : ""}`;
}

export function MenuRow({ label, icon, shortcut, checked }: { label: string; icon?: IconName; shortcut?: string; checked?: boolean }) {
  return (
    <>
      <span className="grid w-[18px] shrink-0 place-items-center text-muted">
        {checked ? <Icon name="check" size={16} className="text-ink" /> : icon ? <Icon name={icon} size={18} /> : null}
      </span>
      <span className="flex-1 truncate">{label}</span>
      {shortcut && <kbd className="pl-4 text-[11px] text-muted">{shortcut}</kbd>}
    </>
  );
}
