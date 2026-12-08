# Pages, documents and embedded drawings: architecture

Drawlith grows from "a board is one canvas" to "a board is a workspace of pages". This note is the
plan the implementation follows, written after auditing the existing code.

## What exists (and is reused)

- **`scenes`** rows are the unit of everything: element sync (`scene_elements`, `push_elements`,
  `pull_elements`, per-scene `seq`), realtime (`scene:<id>`, `scene-edit:<id>` private channels),
  files in Storage (`<scene_id>/<file>`), snapshots (`scene_snapshots`), sharing
  (`share_links`, `scene_members`) and search (`search_text`).
- **Every permission decision** goes through one SQL function, `scene_role(scene_id)`; RLS on
  tables, Storage and Realtime all call it.
- **Local-first**: IndexedDB per user, keyed by scene id; the server is a merge target.

## Decision: a page is a `scenes` row

Each page, canvas or document, is a row in `scenes`. The board is the row with `board_id is null`
(its own first page); other pages point at it with `board_id`.

| column | meaning |
|---|---|
| `board_id` | null for the board itself; the board's id for every other page |
| `parent_page_id` | nesting inside the board's page tree |
| `kind` | `canvas` or `doc` |
| `title` | the page title (the board keeps its name in `name`) |
| `position` | order among siblings (a float; new pages go between neighbours) |
| `embedded_in` | set for a drawing that belongs to a document (an *inline drawing*); hidden from the page tree |

Why: canvas pages then get sync, realtime, files, snapshots, thumbnails and permissions with no new
code paths; the existing sync engine is keyed by scene id and simply receives a page id.

`scene_role(page)` becomes: owner of the **board** → `owner`; otherwise the best membership on the
**page or its board** (editor beats viewer), and only while neither is in the trash. That gives
board-wide sharing and single-page sharing with one rule, enforced in SQL for tables, Storage and
Realtime alike.

**Migration (additive, not destructive).** Columns are added with defaults; every existing board
becomes a board whose first page is its canvas (`kind = 'canvas'`, `title = 'Canvas'`). No row,
element, file or snapshot is moved, rewritten or deleted, and the old URL `/board?id=<id>` still
opens the same drawing. Rolling the app back leaves the data readable by the old code (it ignores
the new columns, and would list pages as separate boards: the one visible side effect).

## Documents

- **Editor:** Tiptap 3 (MIT) on ProseMirror. All extensions used are open source, including those
  that were paid in v2 (mathematics, details, table of contents, drag handle, unique id).
  KaTeX for maths, lowlight for code highlighting.
- **State:** a Yjs document per doc page (CRDT, so concurrent edits merge without conflicts).
- **Server storage:** `doc_updates(scene_id, seq, data)`, append-only Yjs updates, written by the
  `push_doc_update` RPC (checks `can_edit_scene`, size limits, bumps `seq`, updates `search_text`
  and the page's outgoing links). Readers pull rows after their cursor, the same way elements are
  pulled. A client that holds everything up to `seq` may compact older rows into one state row.
- **Live:** Yjs updates and awareness (cursors, selections, names) ride the page's existing private
  Realtime channels; anything missed is recovered by pulling.
- **Offline:** `y-indexeddb` keeps the document on the device; on reconnect the client pushes
  everything the server has not acknowledged (Yjs updates are idempotent, so resending is safe).
- **History:** document versions are stored in `scene_snapshots.doc_state`; restoring applies the
  old content as a new edit, so collaborators converge on it.

## Drawings inside documents

A `drawing` block in a document points at a canvas page:
- **Linked drawing:** an existing canvas page of the board. Editing it anywhere updates every
  document that shows it. Removing the block leaves the page alone.
- **Inline drawing:** a canvas page created from the document, marked `embedded_in` the document.
  It belongs to the document: it is not listed in the page tree, and it is labelled as such.

The block shows the drawing as SVG rendered from the page's elements (cheap; many can be on screen),
pans and zooms in place, can be resized, and **Edit** opens the full canvas editor over the
document; on close the block re-renders. Previews follow live changes through the page's Realtime
channel. Only one full editor exists at a time.

## Rich text on the canvas

A **Note block** tool places an Excalidraw `embeddable` element whose content (ProseMirror JSON and
its plain text) lives in the element's `customData`, rendered by a small Tiptap editor through the
engine's `renderEmbeddable`. Living on the element means undo/redo, persistence, duplication,
copy/paste and collaboration all come from the existing element pipeline. Concurrent typing in the
*same* block is last-writer-wins per block (as for every canvas element); documents are the place
for character-level co-editing. Height follows content; width is dragged. Exports and thumbnails
render the block's content.

## Navigation

No permanent sidebar. The board's top-left instrument becomes a path, *All boards / Board / Page*;
the page name opens the **page navigator**, a floating panel with the page tree (drag to reorder or
nest, new canvas or document, rename, duplicate, delete, recently deleted). Keyboard: `Ctrl+P`
opens a page switcher (recent pages first), `Ctrl+Alt+↑/↓` moves to the previous or next page.

## Search and links

`search_scenes` searches board names, page titles, document text, canvas text and note-block text,
and returns the page and its board. `page_links(from_page, to_page)` is maintained on every
document push; backlinks are the rows pointing at a page that the reader is allowed to see.

## Costs and risks (flagged)

- **No new paid services.** Supabase and Vercel free tiers as before. Document collaboration sends
  Realtime messages (throttled to at most ~20 per second per editor); the free tier allows 2 million
  per month, which is ample for personal use but is the first quota heavy co-editing would hit.
- **Database growth:** document updates are compacted; the free tier's 500 MB is unchanged.
- **Engine coupling:** note blocks rely on Excalidraw's embeddable API; the patch script and
  `engine.ts` already list the engine internals Drawlith depends on.
- **Not destructive:** no migration deletes or rewrites data.
