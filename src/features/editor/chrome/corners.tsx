"use client";

import Link from "next/link";
import { useCallback, useEffect, type ReactNode } from "react";
import {
  Button as AriaButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Separator,
  TooltipTrigger,
  type PressEvent,
} from "react-aria-components";
import type { Peer } from "@/features/sync/realtime";
import type { SyncStatus } from "@/features/sync/scene-sync";
import { IconButton, Tip } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { DropMenu, menuItemClass, MenuRow, type MenuEntry } from "@/ui/menu";
import { InlineRename } from "@/ui/inline-rename";
import { Mark } from "@/ui/wordmark";
import { troubleOf } from "../save-notice";
import { Presence, SyncState } from "../sync-pill";
import { ACTIONS } from "./actions";

/** A floating instrument: dark, compact, sitting on the canvas. */
export function Instrument({
  children,
  className = "",
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role={label ? "group" : undefined}
      aria-label={label}
      className={`rise pointer-events-auto flex h-11 items-center gap-0.5 rounded-[12px] bg-inst p-1 text-on-inst shadow-inst ${className}`}
    >
      {children}
    </div>
  );
}

export function Sep() {
  return (
    <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-inst-rule" />
  );
}

/** The chevron at the end of an instrument: folds it to its essentials, and back. It stays put, so keyboard focus does too. */
function Fold({ open, what, hint, shortcut, tooltip, toward, onPress }: { open: boolean; what: string; hint: string; shortcut?: string; tooltip: "top" | "bottom"; /** The side it folds to. */ toward: "left" | "right"; onPress(e: PressEvent): void }) {
  const label = `${open ? "Collapse" : "Expand"} the ${what}`;
  return (
    <TooltipTrigger delay={350} closeDelay={0}>
      <AriaButton
        aria-label={label}
        aria-expanded={open}
        onPress={onPress}
        className="grid h-9 w-7 shrink-0 place-items-center rounded-[8px] text-on-inst-muted outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2 data-[hovered]:text-on-inst"
      >
        <Icon name={open === (toward === "right") ? "next" : "back"} size={16} />
      </AriaButton>
      <Tip placement={tooltip} title={label} hint={open ? hint : undefined} shortcut={shortcut} />
    </TooltipTrigger>
  );
}

/** Top left: back to your boards, where this board lives, and its name. */
export function BoardChip({
  name,
  folder,
  canRename,
  onRename,
  showBack,
  narrow,
  collapsed = false,
  onFold,
  onNaming,
  page,
  renameRequest = 0,
}: {
  page?: ReactNode;
  /** Bumped by F2 or the menu's Rename. */
  renameRequest?: number;
  name: string;
  folder: { id: string; name: string } | null;
  canRename: boolean;
  onRename(name: string): void;
  showBack: boolean;
  narrow: boolean;
  /** Folded to the way back; the rest waits behind the chevron. */
  collapsed?: boolean;
  onFold?: (e: PressEvent) => void;
  /** The name is being written, or no longer is. */
  onNaming?: (naming: boolean) => void;
}) {
  const home = folder ? `/?folder=${folder.id}` : "/";
  return (
    <Instrument className="min-w-0 pr-1.5" label="Board">
      {showBack ? (
        <TooltipTrigger delay={350} closeDelay={0}>
          <Link
            href={home}
            aria-label={
              folder ? `Back to ${folder.name}` : "Back to all boards"
            }
            className="group flex h-9 shrink-0 items-center gap-1 rounded-[8px] pr-1.5 pl-1.5 outline-none hover:bg-inst-2 focus-visible:outline-2 focus-visible:outline-cobalt"
          >
            <Icon
              name="back"
              size={16}
              className="text-on-inst-muted group-hover:text-on-inst"
            />
            {/* A phone gives the room to the name. */}
            {!narrow && <Mark size={24} />}
          </Link>
          <Tip
            placement="bottom"
            title={folder ? `Back to ${folder.name}` : "All boards"}
          />
        </TooltipTrigger>
      ) : (
        <span className="grid h-9 place-items-center px-1.5">
          <Mark size={24} />
        </span>
      )}
      {!narrow && !collapsed && showBack && (
        <Link
          href={home}
          className="ml-1 max-w-40 shrink-0 truncate text-[14px] text-on-inst-muted hover:text-on-inst"
        >
          {folder?.name ?? "All boards"}
        </Link>
      )}
      {!narrow && !collapsed && showBack && (
        <span aria-hidden="true" className="px-1.5 text-on-inst-muted">
          /
        </span>
      )}
      {/* On a phone there's room for one name: the page you are on (its navigator shows the rest). */}
      {name && !(narrow && page) && <BoardName name={name} canRename={canRename} onRename={onRename} request={renameRequest} hidden={collapsed} onNaming={onNaming} />}
      {page && (
        <>
          {name && !narrow && !collapsed && <Sep />}
          {page}
        </>
      )}
      {onFold && <Fold open={!collapsed} what="top left bar" hint="Keeps the way back to your boards." shortcut={ACTIONS.boardBar.shortcut} tooltip="bottom" toward="left" onPress={onFold} />}
    </Instrument>
  );
}

/** The board's name: click, double-click or F2 to rename in place. */
/** Once named, keys go back to the board so you can start drawing straight away. */
const backToBoard = (editing: boolean) => {
  if (!editing && document.activeElement === document.body) document.querySelector<HTMLElement>(".excalidraw-container")?.focus();
};

function BoardName({ name, canRename, onRename, request, hidden, onNaming }: { name: string; canRename: boolean; onRename(n: string): void; request: number; /** Out of sight in a folded bar, yet still there for F2 to rename. */ hidden: boolean; onNaming?: (naming: boolean) => void }) {
  const onEditing = useCallback(
    (editing: boolean) => {
      onNaming?.(editing);
      backToBoard(editing);
    },
    [onNaming],
  );
  useEffect(() => () => onNaming?.(false), [onNaming]);
  if (!canRename) return <h1 className={hidden ? "sr-only" : "truncate px-1.5 text-[14px] font-semibold"}>{name}</h1>;
  return (
    <InlineRename
      value={name}
      label="Board name"
      request={request}
      clickToRename
      onCommit={onRename}
      onEditingChange={onEditing}
      className={`${hidden ? "hidden" : ""} h-9 max-w-[min(360px,40vw)] truncate rounded-[8px] px-2 text-[14px] font-semibold outline-none hover:bg-inst-2 focus-visible:outline-2 focus-visible:outline-cobalt`}
      // Important, as .rename-field is unlayered. The margin leaves the 3px halo clear of the bar's edge.
      inputClassName="mx-1.5! h-8 min-w-[12ch]! max-w-[360px]! px-2! text-[14px]! font-semibold!"
    />
  );
}

/** Top right: who's here, whether it's saved, history, sharing and the board menu. */
export function BoardActions({
  status,
  onStatus,
  peers,
  narrow,
  open = true,
  onFold,
  onShare,
  onHistory,
  menu,
  onMenu,
  onUndo,
  onRedo,
  onPresent,
}: {
  status: SyncStatus;
  /** Pressing the save state while saving is in trouble. */
  onStatus?: () => void;
  peers: Peer[];
  narrow: boolean;
  /** Whole, or folded to its essentials: the rest is then in the menu. */
  open?: boolean;
  onFold?: (e: PressEvent) => void;
  onShare?: () => void;
  onHistory?: () => void;
  menu: MenuEntry[];
  onMenu(id: string): void;
  onUndo?: () => void;
  onRedo?: () => void;
  onPresent?: () => void;
}) {
  return (
    <Instrument className="shrink-0" label="Board actions">
      {narrow && onUndo && (
        <>
          <IconButton
            tone="inst"
            icon="undo"
            label="Undo"
            size={36}
            onPress={onUndo}
          />
          <IconButton
            tone="inst"
            icon="redo"
            label="Redo"
            size={36}
            onPress={onRedo}
          />
          <Sep />
        </>
      )}
      <Presence peers={peers} />
      <SyncState status={status} compact={narrow || (!open && !troubleOf(status))} onOpen={onStatus} />
      {onHistory && !narrow && open && (
        <IconButton
          tone="inst"
          icon="history"
          label="Version history"
          hint="See earlier versions of this board and restore one."
          size={36}
          onPress={onHistory}
        />
      )}
      {onPresent && !narrow && open && (
        <IconButton
          tone="inst"
          icon="present"
          label="Present"
          hint="Show each frame full screen, in order, with the laser pointer ready."
          size={36}
          onPress={onPresent}
        />
      )}
      <DropMenu
        label="Board menu"
        trigger={
          <TooltipTrigger delay={350} closeDelay={0}>
            <AriaButton
              aria-label="Board menu"
              className="grid size-9 shrink-0 place-items-center rounded-[8px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2 data-[pressed]:bg-inst-rule aria-expanded:bg-inst-2"
            >
              <Icon name="more" />
            </AriaButton>
            <Tip
              placement="bottom"
              title="Board menu"
              hint="Files, pages, find, colours, grid, theme and layout."
            />
          </TooltipTrigger>
        }
        items={menu}
        onAction={onMenu}
      />
      {onShare && (narrow || open) && (
        <AriaButton
          onPress={onShare}
          className="ml-1 flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] bg-cobalt px-3.5 text-[14px] font-semibold text-on-cobalt max-[430px]:w-9 max-[430px]:justify-center max-[430px]:px-0 outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-cobalt-hover"
          aria-label="Share"
        >
          <Icon name="user" size={18} className="min-[431px]:hidden" />
          <span className="max-[430px]:hidden">Share</span>
        </AriaButton>
      )}
      {!narrow && onFold && <Fold open={open} what="top right bar" hint="Keeps the save state and the menu, which then holds the rest." shortcut={ACTIONS.topBar.shortcut} tooltip="bottom" toward="right" onPress={onFold} />}
    </Instrument>
  );
}

/** Bottom left: undo and redo, and how close you are to the board. Folded, as it starts, the zoom's menu holds the rest. */
export function ViewControls({
  zoom,
  canEdit,
  stacked,
  open,
  onFold,
  run,
  onGoHome,
  onSetHome,
  onResetHome,
  onShortcuts,
  outlineOpen,
  onOutline,
}: {
  zoom: number;
  canEdit: boolean;
  /** Stack vertically when the tray needs the width. */
  stacked: boolean;
  open: boolean;
  onFold(e: PressEvent): void;
  run(action: string): void;
  onGoHome(): void;
  onSetHome(): void;
  /** Only when a Home is set. */
  onResetHome?(): void;
  onShortcuts(): void;
  outlineOpen: boolean;
  onOutline(): void;
}) {
  const history = canEdit && (
    <>
      <IconButton tone="inst" icon="undo" label="Undo" shortcut={ACTIONS.undo.shortcut} tooltip="top" size={36} onPress={() => run("undo")} />
      <IconButton tone="inst" icon="redo" label="Redo" shortcut={ACTIONS.redo.shortcut} tooltip="top" size={36} onPress={() => run("redo")} />
    </>
  );
  return (
    <div className={`pointer-events-auto flex gap-2 ${stacked ? "flex-col-reverse items-start" : ""}`}>
      {open && history && <Instrument label="History">{history}</Instrument>}
      <Instrument label="Zoom">
        {!open && history && (
          <>
            {history}
            <Sep />
          </>
        )}
        {open && (
          <IconButton
            tone="inst"
            icon="minus"
            label="Zoom out"
            shortcut={ACTIONS.zoomOut.shortcut}
            tooltip="top"
            size={36}
            onPress={() => run("zoomOut")}
          />
        )}
        <MenuTrigger>
          <TooltipTrigger delay={350} closeDelay={0}>
            <AriaButton
              aria-label={`Zoom ${zoom}%`}
              className="h-9 min-w-14 rounded-[8px] px-1.5 text-[13px] font-semibold tabular-nums outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:bg-inst-2 aria-expanded:bg-inst-2"
            >
              {zoom}%
            </AriaButton>
            <Tip
              placement="top"
              title="Zoom"
              hint={open ? "Fit everything, go back to 100%, or go to the start. Choose where this board opens." : "Zoom in or out, fit everything, the outline and keyboard shortcuts."}
            />
          </TooltipTrigger>
          <Popover
            placement="top start"
            offset={10}
            className="rise min-w-60 rounded-[12px] border border-rule bg-paper p-1 text-ink shadow-doc outline-none"
          >
            <Menu
              aria-label="Zoom"
              className="outline-none"
              onAction={(k) => (k === "outline" ? onOutline() : k === "shortcuts" ? onShortcuts() : k === "home" ? onGoHome() : k === "set-home" ? onSetHome() : k === "reset-home" ? onResetHome?.() : run(String(k)))}
            >
              {!open && (
                <MenuItem id="zoomIn" textValue="Zoom in" className={menuItemClass()}>
                  <MenuRow label="Zoom in" icon="plus" shortcut={ACTIONS.zoomIn.shortcut} />
                </MenuItem>
              )}
              {!open && (
                <MenuItem id="zoomOut" textValue="Zoom out" className={menuItemClass()}>
                  <MenuRow label="Zoom out" icon="minus" shortcut={ACTIONS.zoomOut.shortcut} />
                </MenuItem>
              )}
              <MenuItem
                id="zoomToFit"
                textValue="Fit everything"
                className={menuItemClass()}
              >
                <MenuRow
                  label="Fit everything"
                  icon="fit"
                  shortcut={ACTIONS.zoomToFit.shortcut}
                />
              </MenuItem>
              <MenuItem
                id="zoomToFitSelection"
                textValue="Fit selection"
                className={menuItemClass()}
              >
                <MenuRow
                  label="Fit selection"
                  icon="select"
                  shortcut={ACTIONS.zoomToFitSelection.shortcut}
                />
              </MenuItem>
              <MenuItem
                id="resetZoom"
                textValue="Zoom to 100%"
                className={menuItemClass()}
              >
                <MenuRow
                  label="Zoom to 100%"
                  icon="search"
                  shortcut={ACTIONS.resetZoom.shortcut}
                />
              </MenuItem>
              <Separator className="mx-2.5 my-1 border-t border-rule" />
              <MenuItem
                id="home"
                textValue="Go to start"
                className={menuItemClass()}
              >
                <MenuRow label="Go to start" icon="home" />
              </MenuItem>
              <MenuItem
                id="set-home"
                textValue="Set starting view"
                className={menuItemClass()}
              >
                <MenuRow label="Set starting view" />
              </MenuItem>
              {onResetHome && (
                <MenuItem
                  id="reset-home"
                  textValue="Reset starting view"
                  className={menuItemClass()}
                >
                  <MenuRow label="Reset starting view" />
                </MenuItem>
              )}
              {!open && <Separator className="mx-2.5 my-1 border-t border-rule" />}
              {!open && (
                <MenuItem id="outline" textValue="Outline and layers" className={menuItemClass()}>
                  <MenuRow label="Outline and layers" icon="outline" shortcut={ACTIONS.leftPanel.shortcut} checked={outlineOpen} />
                </MenuItem>
              )}
              {!open && (
                <MenuItem id="shortcuts" textValue="Keyboard shortcuts" className={menuItemClass()}>
                  <MenuRow label="Keyboard shortcuts" icon="help" shortcut="?" />
                </MenuItem>
              )}
            </Menu>
          </Popover>
        </MenuTrigger>
        {open && (
          <IconButton
            tone="inst"
            icon="plus"
            label="Zoom in"
            shortcut={ACTIONS.zoomIn.shortcut}
            tooltip="top"
            size={36}
            onPress={() => run("zoomIn")}
          />
        )}
        <Fold open={open} what="zoom controls" hint="Keeps undo, redo and the zoom, whose menu holds the rest." shortcut={ACTIONS.zoomBar.shortcut} tooltip="top" toward="left" onPress={onFold} />
      </Instrument>
      {open && <Instrument label="Outline and help">
        <IconButton
          tone="inst"
          icon="outline"
          label="Outline"
          hint="Everything written on the board, in order, and its layers."
          shortcut={ACTIONS.leftPanel.shortcut}
          on={outlineOpen}
          tooltip="top"
          size={36}
          onPress={onOutline}
        />
        <IconButton
          tone="inst"
          icon="help"
          label="Keyboard shortcuts"
          hint="Every key Drawlith knows, searchable."
          shortcut="?"
          tooltip="top"
          size={36}
          onPress={onShortcuts}
        />
      </Instrument>}
    </div>
  );
}

/** A small tab where a hidden panel lives, to bring it back. */
export function RestoreTab({ label, shortcut, onPress, side = "bottom" }: { label: string; shortcut: string; onPress(e: PressEvent): void; side?: "bottom" | "right" }) {
  return (
    <TooltipTrigger delay={250} closeDelay={0}>
      <AriaButton
        aria-label={label}
        onPress={onPress}
        className={`rise pointer-events-auto grid place-items-center bg-inst text-on-inst-muted shadow-inst outline-none transition-colors data-[focus-visible]:outline-2 data-[focus-visible]:outline-cobalt data-[hovered]:text-on-inst ${
          side === "bottom" ? "h-7 w-16 rounded-full" : "h-16 w-6 rounded-l-[10px]"
        }`}
      >
        <Icon name={side === "bottom" ? "moveUp" : "back"} size={16} />
      </AriaButton>
      <Tip placement={side === "bottom" ? "top" : "left"} title={label} shortcut={shortcut} />
    </TooltipTrigger>
  );
}
