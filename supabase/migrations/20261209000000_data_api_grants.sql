-- Explicit Data API grants. New Supabase projects may not expose public tables to the API roles by
-- default, so nothing here relies on default privileges. RLS still decides which rows each user sees;
-- these grants only decide which operations reach RLS at all. Guests sign in anonymously, so they are
-- "authenticated" too; the anon role gets nothing.

grant usage on schema public to anon, authenticated, service_role;

revoke all on all tables in schema public from anon, authenticated;

grant select, insert, update, delete on public.folders, public.libraries to authenticated;
grant select, insert, delete on public.scenes to authenticated;
grant update (name, folder_id, deleted_at) on public.scenes to authenticated;
grant select on public.scene_elements, public.doc_updates to authenticated;
grant select on public.scene_snapshots to authenticated;
grant update (label) on public.scene_snapshots to authenticated;
grant select, insert, delete on public.share_links to authenticated;
grant select, delete on public.scene_members to authenticated;

-- Server-only (the trash purge cron); bypasses RLS and never reaches the browser.
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
