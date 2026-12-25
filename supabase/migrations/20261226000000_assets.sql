-- What a person keeps to use again on any board: components (pictures too), their own templates,
-- saved styles and colour palettes. Only additions; nothing that exists is changed or moved.
create table public.assets (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  kind        text not null check (kind in ('component', 'template', 'style', 'palette')),
  name        text not null check (char_length(name) between 1 and 120),
  data        jsonb not null check (octet_length(data::text) < 5 * 1024 * 1024),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index assets_owner_idx on public.assets (owner_id);

-- At most 500 things and 40 MB of them for each person.
create or replace function public.assets_validate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  n int;
  bytes bigint;
begin
  new.updated_at := now();
  select count(*), coalesce(sum(octet_length(a.data::text)), 0) into n, bytes
    from public.assets a where a.owner_id = new.owner_id and a.id <> new.id;
  if n >= 500 or bytes + octet_length(new.data::text) > 40 * 1024 * 1024 then
    raise exception 'library_full';
  end if;
  return new;
end $$;
revoke execute on function public.assets_validate() from public, anon, authenticated;
create trigger assets_validate before insert or update on public.assets
  for each row execute function public.assets_validate();

alter table public.assets enable row level security;
create policy assets_owner on public.assets for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and not public.is_anonymous());
revoke all on public.assets from anon;
grant select, insert, update, delete on public.assets to authenticated;
grant all on public.assets to service_role;

-- ---------------------------------------------------------------------------
-- Their pictures: bucket "scenes", object path "assets/<user id>/<file>". They count towards the
-- same storage limit as the pictures on boards.
-- ---------------------------------------------------------------------------
create or replace function public._storage_used(p_owner uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)
  from storage.objects o
  left join public.scenes s on s.id = public.path_scene_id(o.name)
  where o.bucket_id = 'scenes'
    and (s.owner_id = p_owner or (split_part(o.name, '/', 1) = 'assets' and split_part(o.name, '/', 2) = p_owner::text))
$$;
revoke execute on function public._storage_used(uuid) from public, anon, authenticated;

create or replace function public.storage_used_by_scene_owner(p_scene uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select public._storage_used((select owner_id from public.scenes where id = p_scene))
$$;
create or replace function public.storage_used_by_me()
returns bigint language sql stable security definer set search_path = '' as $$
  select public._storage_used(auth.uid())
$$;
revoke execute on function public.storage_used_by_me() from public, anon;
grant execute on function public.storage_used_by_me() to authenticated;

create policy asset_files_select on storage.objects for select to authenticated
  using (bucket_id = 'scenes' and name like 'assets/' || auth.uid()::text || '/%');
create policy asset_files_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'scenes'
    and name like 'assets/' || auth.uid()::text || '/%'
    and not public.is_anonymous()
    and public.storage_used_by_me() < (public.limits() ->> 'max_storage_bytes_per_user')::bigint
  );
create policy asset_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'scenes' and name like 'assets/' || auth.uid()::text || '/%');

-- A board remembers which palette it uses.
create or replace function public.clean_app_state(p jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb))
  where key in ('viewBackgroundColor', 'gridSize', 'gridStep', 'gridModeEnabled', 'snapToGrid', 'palette')
$$;
