# Deploying Drawlith

Drawlith runs entirely on free tiers: **Vercel Hobby** for the app and **Supabase Free** for the
database, auth, file storage and realtime. There is no other server.

## 1. Supabase

Create a project at [supabase.com](https://supabase.com), then from the repository root:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote --dry-run   # preview
npx supabase db push --remote             # apply the migrations
```

The migrations create every table with row level security, the private `scenes` storage bucket
and its policies, and the realtime channel policies. Nothing needs to be created by hand.

When you update, apply new migrations **before** deploying the app: each works with the version before it, while a
newer app may need what they add. (Without `dark_thumbnails`, for one, a board's dark preview is stored once and then
never follows the board.)

### Storage

Each canvas keeps two previews, one for each theme, at most 640 px wide or high. They count towards the same 300 MB per
person as images. On a local database, previews of boards with ten elements or more had a median of 13 KB and a 90th
percentile of 20 KB; ones with photos can reach about 100 KB. At 40 KB for a pair, 1,000 canvases take 40 MB of the
free plan's 1 GB. A preview is replaced, never added to, and only sent when the board changed.

### Auth settings

Auth settings live in `supabase/config.jsonc`. The `remotes.production` block overrides the local
values for your hosted project. Set its `project_id` to your project ref and `site_url` to your
deployed URL, then:

```bash
npx supabase config diff    # preview
npx supabase config push
```

This sets the Site URL, redirect URLs, 6-digit sign-in codes, the code email template
(`supabase/templates/code.html`) and anonymous sign-ins (guests use these).

### In the dashboard

- **Authentication → Emails → SMTP:** add an SMTP server (for example Gmail with an app password,
  or a free transactional provider). The built-in sender allows only a few emails an hour, and on
  the Free plan Supabase refuses custom templates without your own SMTP, so sign-in emails would
  carry a link instead of a code.
- **Realtime → Settings:** turn off *Allow public access*, so only private, authorised channels
  work.
- **Authentication → Attack Protection:** enable CAPTCHA (Cloudflare Turnstile) if you keep
  sign-ups open.

## 2. Vercel

Import the repository in Vercel (or run `npx vercel link`), and set these environment variables
for **Production**:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<your-project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the project's `anon` key (public; RLS protects the data) |
| `SUPABASE_SERVICE_ROLE_KEY` | the `service_role` key, as a **sensitive** variable |
| `CRON_SECRET` | any long random string, as a **sensitive** variable |

`vercel.json` declares the Next.js framework and schedules the trash purge (`/api/cron/purge`)
once a day, which the Hobby plan allows. Vercel sends `CRON_SECRET` with each run; the route
rejects any other caller.

Deploy with `npx vercel deploy --prod`, or connect the Git repository for automatic deploys.

## 3. Check the deployment

The Playwright suite can run against a deployment and its database:

```bash
E2E_BASE_URL=https://<your-app>.vercel.app \
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
npx playwright test --workers=1
```

Against a hosted project, sign-in codes come from the Auth admin API, so no email is sent. The
tests create throwaway `@test.local` users; remove them afterwards:

```bash
node scripts/e2e-cleanup.mjs --since=<run start time, ISO 8601>
```

## Backups and limits

Supabase Free has no downloadable backups. Export important boards (*Menu → Export*), or run
`npx supabase db dump` on a schedule.

A free Supabase project pauses after about a week without activity. Resume it from the dashboard;
Drawlith keeps working offline in the meantime and syncs when the project is back.
