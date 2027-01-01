<div align="center">

<a href="https://drawlith.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.svg">
    <img src="docs/brand/banner-light.svg" alt="Drawlith. Draw it out, together. A whiteboard with documents built in." width="100%">
  </picture>
</a>

<br>

**[Open Drawlith](https://drawlith.vercel.app)** &nbsp;·&nbsp; [Take the tour](#on-the-canvas) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [Run it locally](#local-development) &nbsp;·&nbsp; [Deploy your own](docs/deployment.md)

[![CI](https://github.com/dangerousEnigma1827/Drawlith/actions/workflows/ci.yml/badge.svg)](https://github.com/dangerousEnigma1827/Drawlith/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-2b50ff)](LICENSE)

</div>

Some ideas need a diagram, some need a paragraph, and most need both. A Drawlith board holds as
many pages as you like, and each one is either an **infinite canvas** or a **document**. Sketch the
system on one page, write the plan on the next, and place the sketch inside the plan, where it
follows the canvas it came from.

Everything you draw or write is saved on your device first. Lose the connection and you keep
working; get it back and your changes merge with everyone else's.

You can start without an account. Signing in, with a code sent to your email, adds sharing and
puts your boards on every device.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark.webp">
  <img src="docs/screenshots/hero-light.webp" alt="A board planning a market: a flowchart, a phone sketch, a code block, sticky notes and a bar chart" width="100%">
</picture>

## On the canvas

**Draw it rough, or draw it clean.** One switch takes shapes between a hand-drawn _sketch_ and a
_polished_ finish. There are 37 shapes, from flowchart symbols to speech bubbles, arrows that stay
attached when things move, a pressure-sensitive pen and a highlighter.

**Write where you draw.** Sticky notes, text boxes, rich text with headings and checklists, and code
blocks with syntax highlighting all live on the board. Format a single word, or curve a whole line.

**Style it once.** Pick from fourteen typefaces, gradients, shadows and six palettes, or build a
palette of your own. The style roller copies one shape's look onto others, and a look worth keeping
can be saved.

**Don't start from nothing.** The library has twelve templates, more than 5,000 icons, and the
components you save yourself.

<img src="docs/screenshots/canvas.webp" alt="An illustration of the water cycle, with the sun selected and its gradient and shadow in the properties panel" width="100%">

When a board gets big, the outline lists what's on it, layers can be hidden and locked, and find and
replace reaches the text. Frames become slides when you present, and pages when you export a PDF.

| Press                         | To                            |
| ----------------------------- | ----------------------------- |
| <kbd>Ctrl</kbd> <kbd>/</kbd>  | search every command          |
| <kbd>N</kbd>                  | add a sticky note             |
| <kbd>Ctrl</kbd> <kbd>F</kbd>  | find on the board             |
| <kbd>Ctrl</kbd> <kbd>\\</kbd> | hide everything but the board |
| <kbd>?</kbd>                  | see the rest of the shortcuts |

On a Mac, use <kbd>⌘</kbd> for <kbd>Ctrl</kbd>.

## In the document

Type <kbd>/</kbd> for headings, checklists, callouts, toggles, tables, images, LaTeX equations and
code in 20 languages. Embed a drawing from one of your canvases and it updates as the canvas does.
An outline follows your headings, and the finished page exports as a single HTML file.

<img src="docs/screenshots/document.webp" alt="A document with an embedded flowchart, a checklist, a callout and an outline of its headings" width="100%">

## With other people

Share a board or a single page with a link, to view or to edit. People who open it choose a name and
they're in, with no account needed. You see their cursors and selections as they work, and two people
can type in the same paragraph of a document without overwriting each other. Delete the link and
everyone who joined through it loses access.

<img src="docs/screenshots/collaboration.webp" alt="Two guests, Mira and Tomás, each with a note selected on a shared trip plan" width="100%">

## Nothing gets lost

**Offline is a normal state.** Boards open and save without a connection, and the save indicator
always says where your work is: on this device, or synced.

**Go back to any version.** Drawlith keeps one every 15 minutes while you edit. Name the ones that
matter, then preview or restore them. Deleted boards wait in the trash for 30 days.

**Take it with you.** Boards export as PNG, SVG, PDF or an editable `.excalidraw` file, and Drawlith
opens `.excalidraw` files too.

## Set up your way

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/settings.webp" alt="The Canvas section of Settings with its snapping preview"></td>
    <td width="50%"><img src="docs/screenshots/toolbar.webp" alt="Customize toolbar, set up for diagrams"></td>
  </tr>
  <tr>
    <td valign="top"><b>Settings you can see.</b> Drag a shape to feel the snapping, and watch the typeface, finish, grid and workspace previews change as you choose.</td>
    <td valign="top"><b>A toolbar that fits the work.</b> Reorder, pin and hide tools, or start from a setup for notes, diagrams, mathematics or computer science.</td>
  </tr>
</table>

Give new shapes a style of your own, choose how new boards begin, and switch between light and dark.
With an account, your preferences follow you to every device.

Your boards are kept in nested folders, and search looks inside them as well as at their names.

## How it works

```mermaid
flowchart LR
  subgraph browser["Your browser"]
    canvas["Canvas<br/>Excalidraw engine"]
    document["Documents<br/>Tiptap and Yjs"]
    sync["Sync engine"]
    local[("IndexedDB")]
  end
  subgraph supabase["Supabase"]
    db[("Postgres<br/>row level security")]
    files[("Storage<br/>images")]
    live["Realtime<br/>cursors and live edits"]
  end
  canvas --> sync
  document --> sync
  sync -->|"first"| local
  sync <-->|"then merge"| db
  sync <--> files
  sync <--> live
```

- **The device comes first.** Edits go to IndexedDB, then to the server, with retries. You never wait
  for the network to draw.
- **Your boards open from the device** while the server is asked what is new. A board someone shared with you
  waits for the server to confirm that you still have access.
- **Everyone ends up with the same board.** Canvases merge element by element, by version, with ties
  broken the same way everywhere. Documents are [Yjs](https://yjs.dev) CRDTs.
  [Randomised multi-client tests](src/features/sync/scene-sync.test.ts) cover the canvas merging.
- **Access is decided in the database.** One SQL function, `scene_role()`, stands behind the tables,
  image storage and realtime channels, and [pgTAP tests](supabase/tests) check who can do what.
- **There is very little server.** Pages are static, a service worker keeps the app available offline,
  and the only server route is a daily job that empties old trash.

New to the code? Start with the [sync engine](src/features/sync/scene-sync.ts), or the
[bridge to Excalidraw](src/features/editor/engine.ts).

**Built with** [Next.js 16](https://nextjs.org), React 19, TypeScript and Tailwind CSS 4.
[Excalidraw](https://github.com/excalidraw/excalidraw) 0.18 is the drawing engine, under an interface
of Drawlith's own. [Tiptap 3](https://tiptap.dev), Yjs, lowlight and KaTeX power the documents;
React Aria Components handles accessible controls; [Supabase](https://supabase.com) provides Postgres,
sign-in, storage and realtime.

More detail: [pages and documents](docs/pages-architecture.md) ·
[design language](docs/design.md) · [customization](docs/customization.md)

## Local development

You need **Node.js 22.12+** (22, 24 or 26 and later) and **Docker**, which runs Supabase on your machine.

```bash
git clone https://github.com/dangerousEnigma1827/Drawlith.git
cd Drawlith
npm install
npx supabase start            # the first run downloads the images
cp .env.example .env.local    # then fill it in, see below
npm run dev                   # http://localhost:3000
```

`npx supabase status` prints the values for `.env.local`:

| Variable                        | Needed               | What it is                                                                 |
| ------------------------------- | -------------------- | -------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Always               | The API URL, `http://127.0.0.1:54321` locally                              |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Always               | The anon key. It is public by design; row level security protects the data |
| `SUPABASE_SERVICE_ROLE_KEY`     | Trash job, e2e tests | Server only. Never expose it to the browser                                |
| `CRON_SECRET`                   | Production           | Any long random string. It authorises the daily trash job                  |

Sign-in emails stay on your machine. Read the code at [127.0.0.1:54324](http://127.0.0.1:54324).

### Checks

```bash
npm run typecheck && npm run lint && npm test    # types, lint and unit tests
npm run db:test                                  # database access and merging (pgTAP)
```

The Playwright suite runs against a production build and needs local Supabase. Run
`npx playwright install chromium` once, then:

```bash
npm run build && npm start    # in one terminal
npm run e2e                   # in another
```

### Project structure

```
src/
  app/                 routes: home, board, join, login, settings, trash, and the trash job
  features/
    editor/            the canvas: tools, styles, layers, library, sharing, history, export
    docs/              the document editor: blocks, code, equations, embedded drawings
    pages/             pages within a board
    sync/              local-first sync, the Supabase transport and realtime
    scenes/            dashboard, folders and search
    landing/           the public home page
  lib/                 preferences, session, theme, IndexedDB and the Supabase client
  ui/                  shared controls: buttons, selects, menus, dialogs, tooltips
supabase/              migrations, access policies and pgTAP tests
e2e/                   Playwright tests
docs/                  deployment, design and architecture notes
```

<details>
<summary><b>Limits</b></summary>
<br>

Most are set in `public.limits()` and enforced by the database; change them in a migration if you
host your own.

|                             |                                      |
| --------------------------- | ------------------------------------ |
| Boards per person           | 2,000                                |
| Pages per board             | 500                                  |
| Folders per person          | 1,000                                |
| Elements per canvas         | 50,000                               |
| Image storage per person    | 300 MB, with board previews          |
| Size of one image           | 25 MB                                |
| Automatic versions per page | 100 (named versions are always kept) |

</details>

## Deploy your own

Drawlith runs on Vercel and Supabase, and fits their free plans. The
[deployment guide](docs/deployment.md) covers the database, sign-in emails, environment variables and
the daily job.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) has the conventions and
checks. Please report security problems privately, through the repository's Security tab.

## License

[MIT](LICENSE). Drawlith is built on [Excalidraw](https://github.com/excalidraw/excalidraw), also MIT.
Fonts and icons keep their own open licences, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
