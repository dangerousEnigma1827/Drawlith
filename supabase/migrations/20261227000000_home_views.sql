-- The view a person chose for a canvas page to open at (their Home). It is theirs alone, so it is
-- kept apart from the page: setting one is no edit, and people who can only view may have one too.
create table public.home_views (
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  scene_id  uuid not null references public.scenes on delete cascade,
  scroll_x  double precision not null,
  scroll_y  double precision not null,
  zoom      double precision not null check (zoom > 0 and zoom <= 100),
  primary key (user_id, scene_id)
);
create index home_views_scene_idx on public.home_views (scene_id);

alter table public.home_views enable row level security;
create policy home_views_own on public.home_views for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and not public.is_anonymous() and public.can_view_scene(scene_id));
revoke all on public.home_views from anon;
grant select, insert, update, delete on public.home_views to authenticated;
grant all on public.home_views to service_role;
