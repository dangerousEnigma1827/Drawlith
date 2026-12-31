# Contributing to Drawlith

Thanks for taking the time. Bug reports, fixes and focused improvements are all welcome.

## Before you start

- **Bugs:** open an issue with the steps to reproduce, what you expected and what happened. A
  board exported as `.excalidraw` (*Menu → Export → Board file*) helps a lot for canvas bugs.
- **Features:** open an issue first so we can agree on the shape of it before you write code.
  Drawlith deliberately stays small: one Next.js app, one Supabase project, free tiers.
- **Security issues:** please don't open a public issue. Use GitHub's
  [private vulnerability reporting](../../security/advisories/new) instead.

## Development setup

Follow [Local development](README.md#local-development) in the README. You need Node 22.12+ and
Docker (for the local Supabase stack).

## Making a change

1. Fork the repository and create a branch from `main`.
2. Keep the change focused. Unrelated refactors belong in their own pull request.
3. Database changes go in a **new** file in `supabase/migrations/`. Never edit a migration that
   has already shipped. Every table needs row level security, and access rules belong in SQL, not
   in the UI.
4. Add or update tests next to what you changed:
   - unit tests (`*.test.ts`, Vitest) for logic such as sync and merging,
   - pgTAP tests in `supabase/tests/` for anything that touches permissions,
   - Playwright specs in `e2e/` for user-facing flows.
5. Run the checks locally:

   ```bash
   npm run typecheck && npm run lint && npm test
   npm run db:test
   npm run build && npm run e2e
   ```

6. Open a pull request that explains what changed and why. Screenshots help for UI changes.

## Conventions

- TypeScript everywhere; Prettier formatting (`npx prettier --write <file>`).
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat(docs): …`, `fix(sync): …`).
- Tools are defined once in `src/features/editor/chrome/tools.ts` and actions (name, icon, keys) in
  `actions.ts` beside it. Menus, tooltips, the command palette and the shortcut list read them: add
  yours there, not in each place.
- The editor talks to Excalidraw through `src/features/editor/engine.ts`. If you upgrade
  `@excalidraw/excalidraw`, start there.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
