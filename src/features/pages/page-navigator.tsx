"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Button, Dialog, DialogTrigger, Heading, Popover } from "react-aria-components";
import { IconButton } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { DropMenu, type MenuEntry } from "@/ui/menu";
import { flattenTree, pageHref, pageTree, type Page, type PageNode } from "./api";
import { usePages, type PagesApi } from "./pages-context";

const DOCS = true;

export const kindIcon = (p: Pick<Page, "kind">) => (p.kind === "doc" ? "docPage" : "canvasPage");

/**
 * The page you are on, in the board's path. Opens the navigator: the board's pages as an outline
 * you can reorder, nest, rename and trash, with new pages at the bottom. Ctrl+P opens it too.
 */
export function PageSwitch({ narrow }: { narrow: boolean }) {
  const pages = usePages();
  if (!pages?.current) return null;
  return (
    <DialogTrigger isOpen={pages.navigatorOpen} onOpenChange={pages.setNavigatorOpen}>
      <Button
        aria-label={`Page: ${pages.current.title}. Show all pages`}
        className="flex h-9 min-w-0 shrink items-center gap-1.5 rounded-[8px] px-2 text-[14px] outline-none hover:bg-inst-2 focus-visible:outline-2 focus-visible:outline-cobalt pressed:bg-inst-3"
      >
        <Icon name={kindIcon(pages.current)} size={16} className="shrink-0 text-on-inst-muted" />
        <span className={`truncate ${narrow ? "max-w-28" : "max-w-48"}`}>{pages.current.title}</span>
        <Icon name="down" size={14} className="shrink-0 text-on-inst-muted" />
      </Button>
      <Popover placement="bottom start" offset={8} className="rise w-[min(340px,calc(100vw-16px))] rounded-[12px] border border-rule bg-paper text-ink shadow-doc outline-none">
        <Dialog aria-label="Pages" className="outline-none">
          {({ close }) => <Navigator pages={pages} close={close} />}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

type Drop = { id: string; zone: "before" | "inside" | "after" } | null;

function Navigator({ pages, close }: { pages: PagesApi; close(): void }) {
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(() => pages.renameTarget);
  const { renameTarget, clearRenameTarget } = pages;
  useEffect(() => {
    if (renameTarget) clearRenameTarget();
  }, [renameTarget, clearRenameTarget]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showTrash, setShowTrash] = useState(false);
  // Deleting for good can't be undone, so the same button asks once more.
  const [sure, setSure] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const dragging = useRef<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);

  const tree = useMemo(() => pageTree(pages.pages), [pages.pages]);
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => {
    if (q) return flattenTree(tree).filter((n) => n.page.title.toLowerCase().includes(q)).map((n) => ({ ...n, depth: 0 }));
    const walk = (nodes: PageNode[]): PageNode[] => nodes.flatMap((n) => [n, ...(collapsed.has(n.page.id) ? [] : walk(n.children))]);
    return walk(tree);
  }, [tree, q, collapsed]);
  const trashed = useMemo(() => {
    const byId = new Map(pages.pages.map((p) => [p.id, p]));
    // Only what was trashed on its own; nested pages come back with it.
    return pages.pages
      .filter((p) => p.deletedAt && !p.embeddedIn && !(p.parentId && byId.get(p.parentId)?.deletedAt === p.deletedAt))
      .sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""));
  }, [pages.pages]);

  const onDragOver = (e: DragEvent, node: PageNode) => {
    const from = dragging.current;
    if (!from || from === node.page.id || q) return;
    // A page can't go inside itself or its own children.
    let up: Page | undefined = node.page;
    while (up) {
      if (up.id === from) return;
      up = pages.pages.find((p) => p.id === up!.parentId);
    }
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    const isBoard = node.page.id === pages.boardId;
    const zone = isBoard ? (y < 0.6 ? "inside" : "after") : y < 0.28 ? "before" : y > 0.72 ? "after" : "inside";
    if (drop?.id !== node.page.id || drop.zone !== zone) setDrop({ id: node.page.id, zone });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const from = dragging.current;
    dragging.current = null;
    setDragged(null);
    setDrop(null);
    if (!from || !drop) return;
    // Pages dropped "after" the board's own page go to the top level, first.
    if (drop.id === pages.boardId && drop.zone === "after") {
      const first = tree.find((n) => n.page.id !== pages.boardId);
      void pages.move(from, first ? { before: first.page.id } : { into: null });
    } else if (drop.zone === "inside") void pages.move(from, { into: drop.id === pages.boardId ? null : drop.id });
    else void pages.move(from, drop.zone === "before" ? { before: drop.id } : { after: drop.id });
  };

  /**
   * Where Move up / Move down take a page, in the outline as it reads (ignoring search and folded
   * pages): past its neighbour, or, at either end of a nested list, out beside its parent.
   * The same `pages.move` as dragging, so both order pages the same way.
   */
  const stepFor = (p: Page, dir: "up" | "down") => {
    const all = flattenTree(tree);
    const parent = all.find((n) => n.page.id === p.parentId);
    const sibs = (parent ? parent.children : tree).filter((n) => n.page.id !== pages.boardId);
    const at = sibs.findIndex((n) => n.page.id === p.id);
    const next = sibs[dir === "up" ? at - 1 : at + 1];
    if (next) return { target: dir === "up" ? { before: next.page.id } : { after: next.page.id }, note: undefined };
    if (parent) return { target: dir === "up" ? { before: parent.page.id } : { after: parent.page.id }, note: undefined };
    return {
      target: null,
      note: dir === "up" ? `Already first. ${tree[0]?.page.title ?? "The board's own page"} always stays on top.` : "Already the last page.",
    };
  };

  const menuFor = (node: PageNode, index: number): MenuEntry[] => {
    const p = node.page;
    const isBoard = p.id === pages.boardId;
    const prev = rows.slice(0, index).reverse().find((n) => n.depth === node.depth && n.page.id !== pages.boardId);
    const up = stepFor(p, "up");
    const down = stepFor(p, "down");
    return [
      { id: "rename", label: "Rename", icon: "pen" },
      { id: "add", label: "Add a page inside", icon: "plus", disabled: isBoard, submenu: [
        { id: "add-canvas", label: "Canvas", icon: "canvasPage" },
        ...(DOCS ? [{ id: "add-doc", label: "Document", icon: "docPage" } as const] : []),
      ] },
      ...(isBoard
        ? []
        : ([
            "separator",
            { id: "up", label: "Move up", icon: "moveUp", disabled: !up.target, note: up.note },
            { id: "down", label: "Move down", icon: "moveDown", disabled: !down.target, note: down.note },
            { id: "in", label: prev ? `Move into ${prev.page.title}` : "Move into the page above", icon: "next", disabled: !prev || p.parentId === prev.page.id },
            { id: "out", label: "Move out a level", icon: "back", disabled: !p.parentId },
            "separator",
            { id: "trash", label: "Move to trash", icon: "trash", danger: true },
          ] as MenuEntry[])),
    ];
  };
  const act = (node: PageNode, index: number, id: string) => {
    const p = node.page;
    if (id === "rename") setRenaming(p.id);
    else if (id === "add-canvas" || id === "add-doc") {
      setCollapsed((c) => new Set([...c].filter((x) => x !== p.id)));
      void pages.create(id === "add-doc" ? "doc" : "canvas", { parentId: p.id, openIt: false }).then(created);
    } else if (id === "up" || id === "down") {
      const step = stepFor(p, id);
      if (step.target) void pages.move(p.id, step.target);
    } else if (id === "in") {
      const prev = rows.slice(0, index).reverse().find((n) => n.depth === node.depth && n.page.id !== pages.boardId);
      if (prev) void pages.move(p.id, { into: prev.page.id });
    } else if (id === "out" && p.parentId) void pages.move(p.id, { after: p.parentId });
    else if (id === "trash") {
      // Trashing the page you are on takes you to the board's first page.
      if (p.id === pages.current?.id || rows.some((n) => n.page.id === pages.current?.id && n.page.parentId === p.id)) close();
      void pages.trash(p.id);
    }
  };

  const hovered = useRef<string | null>(null);
  // F2 renames the page your keyboard is on, else the one under the pointer, else the first match or the page you are on.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const inSearch = t.matches("input[type=search], input:not([aria-label='Page name'])");
    if (t.matches("input[aria-label='Page name']")) return;
    const links = [...e.currentTarget.querySelectorAll<HTMLElement>("nav li a")];
    if (e.key === "F2" && pages.canEdit) {
      e.preventDefault();
      e.stopPropagation();
      const id = t.closest<HTMLElement>("li[data-page]")?.dataset.page ?? hovered.current ?? (q ? rows[0]?.page.id : pages.current?.id);
      if (id) setRenaming(id);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (inSearch || links.includes(t))) {
      e.preventDefault();
      const i = inSearch ? -1 : links.indexOf(t);
      const next = e.key === "ArrowDown" ? links[i + 1] : i > 0 ? links[i - 1] : null;
      if (next) next.focus();
      else if (e.key === "ArrowUp") e.currentTarget.querySelector<HTMLElement>("input")?.focus();
    }
  };
  // A new page is named where it appears, then opened.
  const [fresh, setFresh] = useState<string | null>(null);
  const created = (id: string | null) => {
    if (!id) return;
    setFresh(id);
    setRenaming(id);
  };

  return (
    <div className="flex max-h-[min(640px,calc(100vh-96px))] flex-col" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <Heading slot="title" className="text-[15px] font-semibold">
          Pages
        </Heading>
        <span className="text-[13px] text-muted">{flattenTree(tree).length}</span>
      </div>
      <div className="px-3 pb-2">
        <label className="relative block">
          <span className="sr-only">Find a page</span>
          <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && rows[0]) {
                pages.open(rows[0].page.id);
                close();
              }
            }}
            placeholder="Find a page"
            className="field h-9 w-full rounded-[8px] pr-3 pl-8 text-[14px]"
          />
        </label>
      </div>

      <nav aria-label="Pages of this board" className="min-h-0 flex-1 overflow-auto px-1.5 pb-1.5">
        {rows.length === 0 && <p className="px-3 py-4 text-[14px] text-muted">No page is called that.</p>}
        <ul role="list" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDrop(null)}>
          {rows.map((node, i) => {
            const p = node.page;
            const isCurrent = p.id === pages.current?.id;
            const isBoard = p.id === pages.boardId;
            const z = drop?.id === p.id ? drop.zone : null;
            const canDrag = pages.canEdit && !isBoard && !q && renaming !== p.id;
            return (
              <li
                key={p.id}
                data-page={p.id}
                onPointerEnter={() => (hovered.current = p.id)}
                onPointerLeave={() => hovered.current === p.id && (hovered.current = null)}
                draggable={canDrag}
                title={canDrag ? "Drag to move" : undefined}
                onDragStart={(e) => {
                  dragging.current = p.id;
                  setDragged(p.id);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", p.title);
                }}
                onDragEnd={() => {
                  dragging.current = null;
                  setDragged(null);
                  setDrop(null);
                }}
                onDragOver={(e) => onDragOver(e, node)}
                onDrop={onDrop}
                className={`group relative flex h-9 items-center rounded-[8px] ${isCurrent ? "bg-table" : "hover:bg-table/70"} ${z === "inside" ? "bg-cobalt-soft ring-2 ring-cobalt ring-inset" : ""} ${dragged === p.id ? "opacity-40" : ""}`}
                style={{ paddingLeft: 16 + node.depth * 16 }}
              >
                {canDrag && (
                  <Icon
                    name="grip"
                    size={14}
                    aria-hidden="true"
                    className="absolute top-1/2 -translate-y-1/2 cursor-grab text-muted opacity-0 group-hover:opacity-100"
                    style={{ left: 2 + node.depth * 16 }}
                  />
                )}
                {(z === "before" || z === "after") && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute right-2 h-0.5 rounded bg-cobalt ${z === "before" ? "-top-px" : "-bottom-px"}`}
                    style={{ left: 16 + node.depth * 16 }}
                  >
                    <span className="absolute -top-[3px] -left-1 size-2 rounded-full border-2 border-cobalt bg-paper" />
                  </span>
                )}
                {isCurrent && <span aria-hidden="true" className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-ink" />}
                {node.children.length > 0 && !q ? (
                  <button
                    type="button"
                    aria-label={collapsed.has(p.id) ? `Show pages inside ${p.title}` : `Hide pages inside ${p.title}`}
                    aria-expanded={!collapsed.has(p.id)}
                    onClick={() => setCollapsed((c) => (c.has(p.id) ? new Set([...c].filter((x) => x !== p.id)) : new Set([...c, p.id])))}
                    className="grid size-6 shrink-0 place-items-center rounded-[6px] text-muted hover:bg-rule/60 hover:text-ink"
                  >
                    <Icon name="next" size={14} className={`transition-transform ${collapsed.has(p.id) ? "" : "rotate-90"}`} />
                  </button>
                ) : (
                  <span className="w-6 shrink-0" />
                )}
                {renaming === p.id ? (
                  <RenameField
                    page={p}
                    onDone={async (title) => {
                      setRenaming(null);
                      const named = title !== null && title.trim() && title.trim() !== p.title ? pages.rename(p.id, title) : null;
                      if (fresh === p.id) {
                        setFresh(null);
                        await named;
                        pages.open(p.id);
                        close();
                      }
                    }}
                  />
                ) : (
                  <Link
                    href={pageHref(pages.boardId, p.id)}
                    aria-current={isCurrent ? "page" : undefined}
                    onClick={close}
                    onDoubleClick={(e) => {
                      if (!pages.canEdit) return;
                      e.preventDefault();
                      setRenaming(p.id);
                    }}
                    className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-[6px] pr-1 outline-none focus-visible:outline-2 focus-visible:outline-cobalt"
                  >
                    <Icon name={kindIcon(p)} size={16} className={isCurrent ? "text-ink" : "text-muted"} />
                    <span className={`truncate text-[14px] ${isCurrent ? "font-semibold" : ""}`}>{p.title}</span>
                  </Link>
                )}
                {pages.canEdit && renaming !== p.id && (
                  <span className="shrink-0 pr-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100">
                    <DropMenu
                      label={`${p.title} actions`}
                      placement="bottom end"
                      items={menuFor(node, i)}
                      onAction={(id) => act(node, i, id)}
                      trigger={<IconButton icon="more" label={`${p.title} actions`} size={28} />}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      {pages.error && (
        <div role="alert" className="mx-3 mb-2 flex items-start gap-2 rounded-[8px] bg-red-50 py-2 pr-1.5 pl-3 text-[13px] text-red-800 dark:bg-red-950/40 dark:text-red-200">
          <span className="flex-1">{pages.error}</span>
          <IconButton icon="close" label="Dismiss" tooltip="top" size={28} className="-my-1" onPress={pages.dismissError} />
        </div>
      )}

      {pages.canEdit && (
        <div className={`grid gap-1.5 border-t border-rule p-2 ${DOCS ? "grid-cols-2" : ""}`}>
          <NewPageButton kind="canvas" pages={pages} onCreated={created} />
          {DOCS && <NewPageButton kind="doc" pages={pages} onCreated={created} />}
        </div>
      )}

      {pages.canEdit && trashed.length > 0 && (
        <div className="border-t border-rule px-1.5 py-1.5">
          <button
            type="button"
            aria-expanded={showTrash}
            onClick={() => setShowTrash((v) => !v)}
            className="flex h-8 w-full items-center gap-2 rounded-[8px] px-2 text-[13px] text-muted hover:bg-table hover:text-ink"
          >
            <Icon name="trash" size={16} />
            Recently deleted
            <span className="ml-auto">{trashed.length}</span>
            <Icon name="next" size={14} className={`transition-transform ${showTrash ? "rotate-90" : ""}`} />
          </button>
          {showTrash && (
            <ul role="list" className="max-h-48 overflow-auto">
              {trashed.map((p) => (
                <li key={p.id} className="flex h-9 items-center gap-2 rounded-[8px] pr-1 pl-2">
                  <Icon name={kindIcon(p)} size={16} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate text-[14px] text-muted line-through decoration-rule-strong">{p.title}</span>
                  <button type="button" onClick={() => void pages.restore(p.id)} className="h-7 rounded-[6px] px-2 text-[13px] font-medium hover:bg-table">
                    Restore
                  </button>
                  {pages.isOwner && (
                    <button
                      type="button"
                      aria-label={sure === p.id ? `Delete ${p.title} for good: press again to confirm` : `Delete ${p.title} for good`}
                      onBlur={() => setSure(null)}
                      onClick={() => {
                        if (sure !== p.id) return setSure(p.id);
                        setSure(null);
                        void pages.deleteForever(p.id);
                      }}
                      className={`h-7 shrink-0 rounded-[6px] px-2 text-[13px] font-medium ${sure === p.id ? "bg-danger text-white dark:text-paper" : "text-danger hover:bg-danger/10"}`}
                    >
                      {sure === p.id ? "Delete for good?" : "Delete"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function NewPageButton({ kind, pages, onCreated }: { kind: "canvas" | "doc"; pages: PagesApi; onCreated(id: string | null): void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const id = await pages.create(kind, { openIt: false });
        setBusy(false);
        onCreated(id);
      }}
      className="flex h-9 items-center justify-center gap-2 rounded-[8px] text-[14px] font-medium hover:bg-table disabled:opacity-60"
    >
      <Icon name={kind === "doc" ? "docPage" : "canvasPage"} size={16} />
      {kind === "doc" ? "New document" : "New canvas"}
    </button>
  );
}

function RenameField({ page, onDone }: { page: Page; onDone(title: string | null): void }) {
  const [value, setValue] = useState(page.title);
  const done = useRef(false);
  const finish = (title: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(title);
  };
  return (
    <input
      autoFocus
      aria-label="Page name"
      value={value}
      maxLength={200}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          finish(null);
        }
      }}
      className="field mr-1 h-7 min-w-0 flex-1 rounded-[6px] px-1.5 text-[14px]"
    />
  );
}
