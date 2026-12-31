<div align="center">

<img src="public/icon.svg" width="72" height="72" alt="Drawlith logo">

# Drawlith

**Whiteboards and documents that live together, work offline, and sync live.**

[Live demo](https://drawlith.vercel.app) · [Features](#features) · [Run it locally](#local-development) · [Deploy your own](docs/deployment.md) · [Contributing](CONTRIBUTING.md)

<br>

<img src="docs/screenshots/canvas.webp" alt="A Drawlith board: a hand-drawn architecture diagram with a sticky note and a SQL code block" width="100%">

</div>

<br>

Drawlith is a collaborative workspace for thinking in sketches and in words. A board holds any
number of pages: infinite canvases for diagrams and wireframes, and documents for plans, specs and
notes. Everything you draw or write is saved on your device first, so it works without a
connection, and merges with everyone else's changes when you're back online.

It is built on the [Excalidraw](https://github.com/excalidraw/excalidraw) drawing engine, with its
own editor interface, a document editor, a sync engine and a permission model enforced in
Postgres. It runs on free tiers (Vercel and Supabase) and you can host your own copy in a few
minutes.

**Try it at [drawlith.vercel.app](https://drawlith.vercel.app).** You can start as a guest; an
email code signs you in when you want your boards on every device.

## Features

### A canvas that keeps up with you

Shapes, arrows that stay attached, freehand with pen pressure, text, images, frames and a shape
library, with Excalidraw's hand-drawn look or clean lines. Drawlith adds:

- **Writing:** sticky notes (`N`), text boxes (`B`), rich text (`M`) and code blocks with syntax
  highlighting. Text is its own element wherever you type it; put it into a shape and the shape can grow
  with it. Bold, italic, colour and highlight work on single words, list shortcuts as you type.
- **Style:** fourteen typefaces, gradients, shadows, corner sizes, curved text, a style roller that copies one
  look to other shapes, and one switch between *sketch* and *polished*.
- **Order:** an outline of everything on the board, layers you can hide, lock and rename, exact position,
  size and spacing, a grid, and snapping to it or to other objects.
- **Finding:** find and replace (`Ctrl+F`, `Ctrl+H`) and a command palette with every action (`Ctrl+/`).
- **Presenting:** frames shown full screen in the order you choose, with a laser pointer.

Boards open where their content begins, or at a starting view you choose for each page.

### Yours to arrange

Order, pin and hide the tools, or take a ready-made toolbar for notes, diagrams, mathematics or computer
science. Star the shapes you use, give new shapes a style of your own, and choose a palette for a board.
Your library keeps components, templates, styles, palettes and pictures for every board, beside
thousands of icons and ready-made templates. *Settings* decides how new boards start and how
Drawlith looks. With an account all of it follows you to every device.

<img src="docs/screenshots/properties.webp" alt="A selected sticky note with the style bar and the properties panel" width="100%">

### Pages and documents

A board is a workspace of pages you can nest, reorder and share one at a time. Document pages are
a block editor with headings, lists, checklists, callouts, tables, math, images, code blocks in
20 languages and live drawings embedded in the text. An outline on the side follows your headings.

<img src="docs/screenshots/document.webp" alt="A document page with headings, a checklist, a callout and a code block" width="100%">

### Real-time collaboration

Share a view link or an edit link. People join without an account, under a name they choose, and
you see their cursors, selections and presence as they work. Document pages merge concurrent
edits through a CRDT, so two people typing in the same paragraph never overwrite each other.
Deleting a link removes everyone who joined through it.

<img src="docs/screenshots/collaboration.webp" alt="A guest named Robin working on the same board, with a live cursor and selection" width="100%">

### Organised, searchable, recoverable

- **Dashboard:** folders that nest, recent boards, thumbnails, drag to move, bulk actions, and
  search across board names and the words inside them, those in code, rich text and frame names included.
- **Version history:** automatic versions every 15 minutes while you edit, plus named versions,
  with preview and restore.
- **Trash:** restore or delete for good; items are purged automatically after 30 days.
- **Offline:** every change is written to IndexedDB first. The save indicator always tells you
  the truth: *Saved*, *Saved on this device*, *Offline*, *Reconnecting* or *Not saved*. Press it when
  something is wrong to try again or download a copy.
- **Import and export:** open `.excalidraw` files; export a board as PNG, SVG, a PDF with one page
  per frame, or a board file that keeps hidden layers and the board's palette and grid; export a
  document as one HTML page.
- **Dark by default, with a light theme** one click away; keyboard shortcuts throughout, and screen-reader announcements for
  the current tool and selection.

<img src="docs/screenshots/dashboard.webp" alt="The dashboard with folders, recent boards and thumbnails" width="100%">

<details>
<summary>Light theme</summary>
<br>
<img src="docs/screenshots/light.webp" alt="The same board in the light theme" width="100%">
</details>

## How it works

```
Browser                                            Supabase
┌───────────────────────────────┐                  ┌──────────────────────────────────┐
│ Canvas (Excalidraw engine)    │                  │ Postgres + row level security    │
│ Documents (Tiptap + Yjs)      │  push_elements   │   scene_elements (1 row/element) │
│   │ every change              │ ───────────────► │   merge: higher version wins,    │
│   ▼                           │  pull_elements   │   lower versionNonce breaks ties │
│ Sync engine (local-first)     │ ◄─────────────── │   doc_updates (CRDT log)         │
│   ├─ IndexedDB, always first  │                  │   snapshots, share links         │
│   └─ retry with backoff       │                  │ Storage: <scene>/<file>          │
│ Realtime: cursors, presence,  │ ◄──────────────► │ Realtime: private channels,      │
│   live element deltas         │                  │   authorised by the same RLS     │
└───────────────────────────────┘                  └──────────────────────────────────┘
```

- **Local-first.** The browser is the source of truth while you edit. The server is a merge
  target, so a dropped connection never costs work.
- **Per-element merging.** Each canvas element is a row. `push_elements` applies Excalidraw's own
  collaboration rule atomically and returns any element where the server's copy won, so every
  client converges. Randomised multi-client tests cover it
  (`src/features/sync/scene-sync.test.ts`).
- **Documents as CRDTs.** A document is a Yjs update log; clients merge updates in any order to
  the same result, and a client holding the whole log compacts it.
- **Security in the database.** Every table, storage object and realtime channel is checked
  through one SQL function, `scene_role()`. Viewers can read but not write, and only editors may
  broadcast edits. The access matrix is tested with pgTAP (`supabase/tests/`).
- **One small app.** Pages are static and client-rendered, and a service worker caches the app
  shell. The only server code is a daily trash purge.

### Tech stack

| Layer | Technology |
| --- | --- |
| App | [Next.js 16](https://nextjs.org) (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Canvas | [Excalidraw](https://github.com/excalidraw/excalidraw) 0.18 as the engine, with Drawlith's own UI |
| Documents | [Tiptap](https://tiptap.dev) 3, [Yjs](https://yjs.dev), lowlight, KaTeX |
| Backend | [Supabase](https://supabase.com): Postgres, Auth, Storage, Realtime |
| Local storage | IndexedDB (`idb`, `y-indexeddb`) |
| Testing | Vitest, pgTAP, Playwright with axe accessibility checks |
| Hosting | Vercel (Hobby) and Supabase (Free) |

## Local development

You need **Node.js 22.12+** (22, 24 or 26 and later) and **Docker** (for the local Supabase stack).

```bash
git clone https://github.com/dangerousEnigma1827/Drawlith.git
cd Drawlith
npm install
npx supabase start            # first run downloads the images
cp .env.example .env.local    # then fill it in (see below)
npm run dev                   # http://localhost:3000
```

Sign-in emails don't leave your machine: open the local inbox at
[http://127.0.0.1:54324](http://127.0.0.1:54324) to read the code.

### Environment variables

`npx supabase status` prints the local values. Never commit `.env.local`; it is ignored by Git
and by Vercel uploads.

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase API URL, e.g. `http://127.0.0.1:54321` locally |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anon key. Public by design: row level security protects the data |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Used by the trash purge and the e2e tests. Never expose it to the browser |
| `CRON_SECRET` | Production | Random string; Vercel Cron sends it as `Authorization: Bearer <CRON_SECRET>` |

```bash
# .env.local
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
CRON_SECRET=a-long-random-string
```

### Tests

```bash
npm test                      # unit tests: sync engine, merging, folder tree
npm run db:test               # database access and merge tests (pgTAP)
npm run build && npm start    # the e2e suite runs against a production build
npm run e2e                   # Playwright: sync, collaboration, offline, accessibility
```

### Project structure

```
src/
  app/                 routes: / (dashboard), /board, /trash, /settings, /login, /join, /api/cron/purge
  features/editor/     canvas editor: Excalidraw bridge, tools, sharing, history, export
  features/docs/       document editor: blocks, code, math, embedded drawings, Yjs sync
  features/pages/      pages within a board
  features/sync/       local-first sync engine, Supabase transport, realtime
  features/scenes/     dashboard, folders, trash, search
  features/landing/    the public home page
  lib/                 Supabase client, preferences, IndexedDB, session, theme
  ui/                  design-system components
supabase/migrations/   schema, RLS policies, RPCs, storage
supabase/tests/        pgTAP tests
e2e/                   Playwright tests
```

### Limits

Set in `public.limits()` and enforced by the database:

| Limit | Value |
| --- | --- |
| Boards per user | 2,000 |
| Pages per board | 500 |
| Folders per user | 1,000 |
| Elements per canvas | 50,000 |
| Storage per user | 300 MB |
| Size per image | 25 MB |
| Automatic versions kept | 100 per page (named versions are kept forever) |

## Deploy your own

Drawlith deploys to Vercel and Supabase on their free plans. The
[deployment guide](docs/deployment.md) covers the migrations, auth settings, SMTP, environment
variables and the daily cron.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the setup,
conventions and checks, and report security issues privately through GitHub's security tab.

## License

Drawlith is released under the [MIT License](LICENSE).

It builds on [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT). The editor fonts are
copied from the `@excalidraw/excalidraw` package at build time, or kept in `public/fonts/more`, and remain under their own open
licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
