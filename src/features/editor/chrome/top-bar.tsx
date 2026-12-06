"use client";

import Link from "next/link";
import { useState } from "react";
import { Button as AriaButton } from "react-aria-components";
import type { Peer } from "@/features/sync/realtime";
import type { SyncStatus } from "@/features/sync/scene-sync";
import { IconButton, buttonClass } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { DropMenu, type MenuEntry } from "@/ui/menu";
import { Presence, SyncState } from "../sync-pill";

/** Where you are, who's here, whether it's saved, and the board's actions. */
export function TopBar({
  name,
  folder,
  canRename,
  onRename,
  showBack,
  status,
  peers,
  narrow,
  onShare,
  onHistory,
  panel,
  menu,
  onMenu,
  onUndo,
  onRedo,
}: {
  name: string;
  folder: { id: string; name: string } | null;
  canRename: boolean;
  onRename(name: string): void;
  showBack: boolean;
  status: SyncStatus;
  peers: Peer[];
  narrow: boolean;
  onShare?: () => void;
  onHistory?: () => void;
  panel?: { open: boolean; toggle(): void };
  menu: MenuEntry[];
  onMenu(id: string): void;
  onUndo?: () => void;
  onRedo?: () => void;
}) {
  return (
    <header className="flex h-11 items-center gap-1 border-b border-rule bg-bed pr-1.5 pl-1.5">
      {showBack && (
        <Link
          href={folder ? `/?folder=${folder.id}` : "/"}
          aria-label={folder ? `Back to ${folder.name}` : "Back to all boards"}
          className="grid size-8 shrink-0 place-items-center rounded-[4px] hover:bg-bed-2"
        >
          <Icon name="boards" size={18} />
        </Link>
      )}
      <nav aria-label="Location" className="flex min-w-0 flex-1 items-center gap-1 text-[14px]">
        {showBack && !narrow && (
          <>
            <Link href={folder ? `/?folder=${folder.id}` : "/"} className="shrink-0 truncate rounded-[3px] px-1 text-muted hover:text-ink">
              {folder?.name ?? "All boards"}
            </Link>
            <span aria-hidden="true" className="text-rule">
              /
            </span>
          </>
        )}
        <BoardName name={name} canRename={canRename} onRename={onRename} />
      </nav>

      {narrow && onUndo && (
        <>
          <IconButton icon="undo" label="Undo" onPress={onUndo} />
          <IconButton icon="redo" label="Redo" onPress={onRedo} />
        </>
      )}
      <Presence peers={peers} />
      <SyncState status={status} compact={narrow} />
      {onHistory && !narrow && <IconButton icon="history" label="Version history" onPress={onHistory} />}
      {panel && !narrow && (
        <IconButton icon="sidebar" label={panel.open ? "Hide side panel" : "Show side panel"} shortcut="Ctrl+." aria-expanded={panel.open} onPress={panel.toggle} />
      )}
      {onShare && (
        <button type="button" onClick={onShare} className={buttonClass("primary", "md", "ml-1")}>
          Share
        </button>
      )}
      <DropMenu
        label="Board menu"
        trigger={
          <AriaButton aria-label="Board menu" className="grid size-8 shrink-0 place-items-center rounded-[4px] outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-ink data-[hovered]:bg-bed-2 data-[pressed]:bg-bed-2">
            <Icon name="more" />
          </AriaButton>
        }
        items={menu}
        onAction={onMenu}
      />
    </header>
  );
}

/** The board's name, edited in place. Enter or leaving the field saves; Escape cancels. */
function BoardName({ name, canRename, onRename }: { name: string; canRename: boolean; onRename(n: string): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (!canRename) return <h1 className="truncate px-1 font-semibold">{name}</h1>;
  return (
    <input
      aria-label="Board name"
      value={draft ?? name}
      maxLength={200}
      onFocus={(e) => {
        setDraft(name);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        const cancelled = e.currentTarget.dataset.cancel === "1";
        delete e.currentTarget.dataset.cancel;
        if (!cancelled && draft !== null && draft.trim() && draft.trim() !== name) onRename(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.currentTarget.dataset.cancel = "1";
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
      }}
      className="h-8 max-w-[min(420px,100%)] min-w-16 truncate rounded-[4px] border border-transparent bg-transparent px-1 font-semibold [field-sizing:content] hover:border-rule focus:border-ink focus:bg-plate focus:outline-none"
    />
  );
}
