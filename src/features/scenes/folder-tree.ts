import type { FolderItem } from "./api";

export interface FolderNode extends FolderItem {
  depth: number;
  children: FolderNode[];
}

/** Builds the tree; folders whose parent is missing (e.g. trashed) become roots. */
export function buildTree(folders: FolderItem[]): FolderNode[] {
  const nodes = new Map<string, FolderNode>(folders.map((f) => [f.id, { ...f, depth: 0, children: [] }]));
  const roots: FolderNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  const sort = (list: FolderNode[], depth: number) => {
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    for (const n of list) {
      n.depth = depth;
      sort(n.children, depth + 1);
    }
  };
  sort(roots, 0);
  return roots;
}

export function flatten(tree: FolderNode[]): FolderNode[] {
  return tree.flatMap((n) => [n, ...flatten(n.children)]);
}

/** Root-first path to the folder (for breadcrumbs). */
export function pathTo(folders: FolderItem[], id: string | null): FolderItem[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: FolderItem[] = [];
  const seen = new Set<string>();
  let cur = id ? byId.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return out;
}

/** Ids of the folder and everything below it. */
export function descendants(folders: FolderItem[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}
