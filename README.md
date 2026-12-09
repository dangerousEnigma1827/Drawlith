# Drawlith

A personal, self-hosted alternative to Excalidraw+: Excalidraw-quality whiteboards with cloud
storage, folders, version history, offline editing and link-based collaboration.

It runs on free tiers: **Vercel Hobby** for the app and **Supabase Free** for the database, auth,
file storage and realtime.

## What it does

- **Drawing:** Excalidraw's drawing engine (shapes, arrows with binding, freehand with pen
  pressure, text, images, frames, grouping, layers, snapping, alignment, libraries, clean or
  sketched lines, undo/redo, light/dark) inside Drawlith's own editor interface: a labelled tool
  tray, a style bar that appears beside the selection and a properties panel on the right (styles
  apply to the selection only, never to the next shape), a library panel, a command palette (`Ctrl+/`), find on board (`Ctrl+F`), an
  export dialog and its own context menu. Excalidraw's built-in UI is hidden; Drawlith drives the
  engine through its public API plus a small bridge pinned to `@excalidraw/excalidraw` 0.18.1
  (`src/features/editor/engine.ts`), so check that file when upgrading. `scripts/patch-excalidraw.mjs`
  (run before `dev` and `build`) raises the engine's 5px padding for text inside shapes to 12px;
  it stops the build if an engine upgrade moves that constant. Drawlith keeps images at full resolution up to 4096px, where Excalidraw would downscale
  them to 1440px.
- **Notes and teaching:** sticky notes (`N`) in six colours, ready to type on; text boxes (`B`);
  shapes that fit their text: a rectangle you write in grows wider and then taller as you type,
  wrapping at 480px, and shrinks back (never below the size you drew), measured with the real
  font. Dragging a side fixes the width you chose; *Shape size* in the properties panel switches
  between *Fit text* and *Fixed*. List shortcuts while typing (`- ` bullet, `[] ` checkbox,
  `Alt+Enter` ticks it, `Enter` continues the list); an outline of everything written on the board, by frame, to read,
  filter and jump to; and a present mode that shows each frame full screen with the laser on.
  Screen readers hear the current tool and selection.
- **Boards:** a home page with a folder tree (nested folders that open in place), recent boards,
  cards or a list, drag-to-move onto folders, search across board names and the
  text inside boards, sorting, thumbnails, duplicate, rename, bulk move and bulk trash.
- **Trash:** restore or permanently delete, individually or in bulk. Items are deleted
  automatically 30 days after you trash them.
- **Version history:** automatic versions every 15 minutes while editing, plus named versions,
  with preview and restore. Restoring saves the current state as a version first.
- **Offline:** every change is written to the browser (IndexedDB) first. Boards you've opened, and
  new boards you create, work without a connection and sync when you're back. The save indicator
  always shows the current state: *Saved*, *Saved on this device*, *Offline*, or an error.
- **Collaboration:** share a view link or an edit link. Guests join without an account, under a
  name they choose. You see live cursors and who's present. Deleting a link removes everyone who
  joined through it.
- **Import/export:** open `.excalidraw` and JSON files, insert images, and export PNG, SVG, JSON or
  PDF (one page per frame).

## How it works

```
Browser                                            Supabase
┌───────────────────────────────┐                  ┌──────────────────────────────────┐
│ Excalidraw editor             │                  │ Postgres + RLS                   │
│   │ onChange                  │  push_elements   │   scene_elements (1 row/element) │
│   ▼                           │ ───────────────► │   merge: higher version wins,    │
│ SceneSync (local-first)       │  pull_elements   │   lower versionNonce breaks ties │
│   ├─ IndexedDB (always first) │ ◄─────────────── │   snapshots, share links, ...    │
│   └─ retry/backoff, status    │                  │ Storage: <scene>/<file>          │
│ Realtime: cursors, presence,  │ ◄──────────────► │ Realtime: private channels       │
│   live element deltas         │                  │   authorised by the same RLS     │
└───────────────────────────────┘                  └──────────────────────────────────┘
```

- **Conflict resolution** is per element and uses the same rule as Excalidraw's own
  collaboration. The server applies it atomically in `push_elements` and returns any element
  where its copy won, so every client converges. It is covered by randomised multi-client
  convergence tests (`src/features/sync/scene-sync.test.ts`).
- **Security** is enforced only in the database. Every table, storage object and realtime
  channel is checked through `scene_role()`. Viewers can read but cannot push, and only editors
  may broadcast edits. See `supabase/tests/` for the access matrix.
- **App shape:** a single Next.js app with no monorepo or worker. Pages are static and
  client-rendered so they work offline. A small service worker (`public/sw.js`) caches the app
  shell, and Excalidraw's fonts are self-hosted. The only server code is a daily trash purge.

```
src/
  app/                 routes: / (dashboard), /board, /trash, /login, /join, /api/cron/purge
  features/sync/       SceneSync engine, Supabase transport, image files, realtime
  features/editor/     Excalidraw integration, sharing, history, exports, sticky notes
  features/scenes/     dashboard, folders, trash, search
  lib/                 Supabase client, IndexedDB, session, theme
  ui/                  design-system components
supabase/migrations/   schema, RLS, RPCs
supabase/tests/        pgTAP tests
e2e/                   Playwright tests
```

## Local development

Requirements: Node 20+, Docker (for the local Supabase stack).

```bash
npm install
npx supabase start            # first run downloads the images
cp .env.example .env.local    # fill in values from `npx supabase status`
npm run dev                   # http://localhost:3000
```

Sign-in emails go to the local inbox at http://127.0.0.1:54324.

### Tests

```bash
npm test                      # unit tests (sync engine, folder tree)
npm run db:test               # database access/merge tests (pgTAP)
npm run build && npm start    # e2e runs against a production build
npm run e2e                   # Playwright: sync, collaboration, offline
```

## Deploying (free tier)

1. **Supabase:** create a project, then:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push --remote
   npx supabase config push    # auth settings from "remotes.production" in supabase/config.jsonc
   ```
   `config push` sets the Site URL, redirect URLs, 6-digit codes and anonymous (guest) sign-ins.
   In the dashboard:
   - **Authentication → Emails → SMTP:** add your own SMTP server. Until then, the Free plan
     refuses template changes, so emails carry Supabase's default sign-in *link* instead of
     Drawlith's code (the link still signs you in). Once SMTP is set, remove the `template`
     override under `remotes.production` and run `config push` again.
   - **Authentication → Attack Protection:** enable CAPTCHA (Cloudflare Turnstile) if you keep
     sign-ups open.
   - **Realtime settings:** turn off "Allow public access" so only private, authorised channels
     work.
   - Free-tier email is rate-limited. For more than a few sign-ins per hour, configure your own
     SMTP.
2. **Vercel:** import the repository and set these environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server only, used by the trash purge)
   - `CRON_SECRET` (any long random string)

   `vercel.json` schedules the purge daily (the Hobby plan allows one run a day).

   To run the e2e suite against a deployment, set `E2E_BASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` to the hosted values and use `--workers=1`. Sign-in codes come from
   the Auth admin API, so no email is sent. Afterwards, run
   `node scripts/e2e-cleanup.mjs --since=<run start, ISO time>` to delete the test users.
3. **Backups:** Supabase Free has no downloadable backups. Export important boards (*Menu →
   Export*), or run `npx supabase db dump` on a schedule.

### Limits

These are set in `public.limits()` and enforced by the database:

| Limit | Value |
| --- | --- |
| Boards per user | 2,000 |
| Folders per user | 1,000 |
| Elements per board | 50,000 |
| Storage per user | 300 MB |
| Size per image | 25 MB |
| Automatic versions kept per board | 100 (named versions are kept forever) |

A free Supabase project pauses after about a week of inactivity. You can resume it from the
dashboard, and Drawlith keeps working offline in the meantime.

## Credits

Built on [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT). The editor fonts are
copied from the `@excalidraw/excalidraw` package at build time and remain under their own open
licences. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
