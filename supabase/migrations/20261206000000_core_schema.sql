-- Drawlith core schema: folders, scenes, element-level sync, snapshots, sharing.
-- Every access decision goes through public.scene_role(); RLS is the only security layer.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Limits (single source of truth, also read by the client for friendly errors)
-- ---------------------------------------------------------------------------
create or replace function public.limits()
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'max_scenes_per_user',        2000,
    'max_folders_per_user',       1000,
    'max_elements_per_scene',     50000,
    'max_elements_per_push',      2000,
    'max_push_bytes',             8 * 1024 * 1024,
    'max_storage_bytes_per_user', 300 * 1024 * 1024,
    'max_snapshots_per_scene',    100,
    'snapshot_interval_minutes',  15
  )
$$;

create or replace function public.is_anonymous()
returns boolean language sql stable as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
$$;

-- ---------------------------------------------------------------------------
-- Folders
-- ---------------------------------------------------------------------------
create table public.folders (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  parent_id   uuid references public.folders on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index folders_owner_parent_idx on public.folders (owner_id, parent_id);

-- Parent must belong to the same owner and must not create a cycle.
create or replace function public.folders_validate()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.parent_id is null then return new; end if;
  if new.parent_id = new.id then raise exception 'folder cannot contain itself' using errcode = '23514'; end if;
  if not exists (select 1 from public.folders f where f.id = new.parent_id and f.owner_id = new.owner_id) then
    raise exception 'parent folder not found' using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and exists (
    with recursive ancestors as (
      select f.id, f.parent_id from public.folders f where f.id = new.parent_id
      union all
      select f.id, f.parent_id from public.folders f join ancestors a on f.id = a.parent_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'cannot move a folder into its own subfolder' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger folders_validate before insert or update on public.folders
  for each row execute function public.folders_validate();

-- ---------------------------------------------------------------------------
-- Scenes
-- ---------------------------------------------------------------------------
create table public.scenes (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users on delete cascade,
  folder_id         uuid references public.folders on delete cascade,
  name              text not null default 'Untitled' check (char_length(name) <= 200),
  seq               bigint not null default 0,
  app_state         jsonb not null default '{}'::jsonb,
  search_text       text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index scenes_owner_folder_idx on public.scenes (owner_id, folder_id) where deleted_at is null;
create index scenes_search_idx on public.scenes using gin ((name || ' ' || search_text) extensions.gin_trgm_ops);

create or replace function public.scenes_validate()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.folder_id is not null and not exists (
    select 1 from public.folders f where f.id = new.folder_id and f.owner_id = new.owner_id
  ) then
    raise exception 'folder not found' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.scenes s where s.owner_id = new.owner_id)
       >= (public.limits() ->> 'max_scenes_per_user')::int then
    raise exception 'scene limit reached' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger scenes_validate before insert or update of folder_id on public.scenes
  for each row execute function public.scenes_validate();

create or replace function public.folders_limit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.folders f where f.owner_id = new.owner_id)
       >= (public.limits() ->> 'max_folders_per_user')::int then
    raise exception 'folder limit reached' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger folders_limit before insert on public.folders
  for each row execute function public.folders_limit();

-- ---------------------------------------------------------------------------
-- Sharing
-- ---------------------------------------------------------------------------
create type public.share_role as enum ('viewer', 'editor');

create table public.share_links (
  id          uuid primary key default gen_random_uuid(),
  scene_id    uuid not null references public.scenes on delete cascade,
  role        public.share_role not null,
  -- 32 random bytes, base64url. Stored plainly so the owner can copy it again; only the owner can read it.
  token       text not null unique default replace(replace(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_'),
  created_at  timestamptz not null default now()
);
create index share_links_scene_idx on public.share_links (scene_id);

create table public.scene_members (
  scene_id    uuid not null references public.scenes on delete cascade,
  user_id     uuid not null references auth.users on delete cascade,
  role        public.share_role not null,
  -- Revoking (deleting) a link removes every membership it granted.
  link_id     uuid not null references public.share_links on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  joined_at   timestamptz not null default now(),
  primary key (scene_id, user_id)
);
create index scene_members_user_idx on public.scene_members (user_id);

-- 'owner' | 'editor' | 'viewer' | null. Members lose access while a scene is in the trash.
create or replace function public.scene_role(p_scene uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when s.owner_id = auth.uid() then 'owner'
    when s.deleted_at is null then (
      select m.role::text from public.scene_members m where m.scene_id = s.id and m.user_id = auth.uid()
    )
  end
  from public.scenes s where s.id = p_scene
$$;

create or replace function public.can_view_scene(p_scene uuid)
returns boolean language sql stable as $$ select public.scene_role(p_scene) is not null $$;

create or replace function public.can_edit_scene(p_scene uuid)
-- coalesce: NULL must never be mistaken for "allowed" in plpgsql `if not ...` checks.
returns boolean language sql stable as $$ select coalesce(public.scene_role(p_scene) in ('owner', 'editor'), false) $$;

create or replace function public.redeem_share_link(p_token text, p_display_name text default null)
returns table (scene_id uuid, role text)
language plpgsql security definer set search_path = '' as $$
declare
  v_link public.share_links;
  v_owner uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into v_link from public.share_links l where l.token = p_token;
  if not found then raise exception 'link not found or revoked' using errcode = 'P0002'; end if;
  select s.owner_id into v_owner from public.scenes s where s.id = v_link.scene_id and s.deleted_at is null;
  if not found then raise exception 'link not found or revoked' using errcode = 'P0002'; end if;

  if v_owner <> auth.uid() then
    insert into public.scene_members as m (scene_id, user_id, role, link_id, display_name)
    values (v_link.scene_id, auth.uid(), v_link.role, v_link.id, left(nullif(btrim(p_display_name), ''), 60))
    on conflict on constraint scene_members_pkey do update
      set role = case when m.role = 'editor' then m.role else excluded.role end,
          link_id = case when m.role = 'editor' and excluded.role = 'viewer' then m.link_id else excluded.link_id end,
          display_name = coalesce(excluded.display_name, m.display_name);
  end if;
  return query select v_link.scene_id, public.scene_role(v_link.scene_id);
end $$;

-- ---------------------------------------------------------------------------
-- Elements: one row per Excalidraw element, merged last-writer-wins exactly like
-- Excalidraw's reconcileElements (higher version wins, lower versionNonce breaks ties).
-- ---------------------------------------------------------------------------
create table public.scene_elements (
  scene_id       uuid not null references public.scenes on delete cascade,
  element_id     text not null check (char_length(element_id) between 1 and 64),
  version        integer not null,
  version_nonce  bigint not null,
  is_deleted     boolean not null,
  seq            bigint not null,
  data           jsonb not null,
  primary key (scene_id, element_id)
);
create index scene_elements_seq_idx on public.scene_elements (scene_id, seq);

create table public.scene_snapshots (
  id          uuid primary key default gen_random_uuid(),
  scene_id    uuid not null references public.scenes on delete cascade,
  label       text check (char_length(label) <= 100),
  created_by  uuid references auth.users on delete set null,
  created_at  timestamptz not null default now(),
  element_count integer not null,
  elements    jsonb not null,   -- non-deleted elements; Postgres TOAST compresses it
  app_state   jsonb not null default '{}'::jsonb
);
create index scene_snapshots_scene_idx on public.scene_snapshots (scene_id, created_at desc);

create or replace function public.snapshot_scene(p_scene uuid, p_label text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.scene_snapshots (scene_id, label, created_by, element_count, elements, app_state)
  select p_scene, p_label, auth.uid(), count(e.*), coalesce(jsonb_agg(e.data order by e.data ->> 'index' collate "C"), '[]'::jsonb),
         (select s.app_state from public.scenes s where s.id = p_scene)
  from public.scene_elements e where e.scene_id = p_scene and not e.is_deleted
  returning id into v_id;

  -- Keep named versions forever; prune automatic ones beyond the limit.
  delete from public.scene_snapshots x
  where x.scene_id = p_scene and x.label is null and x.id not in (
    select y.id from public.scene_snapshots y
    where y.scene_id = p_scene and y.label is null
    order by y.created_at desc limit (public.limits() ->> 'max_snapshots_per_scene')::int
  );
  return v_id;
end $$;

-- Allowed appState keys that are persisted with the scene.
create or replace function public.clean_app_state(p jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb))
  where key in ('viewBackgroundColor', 'gridSize', 'gridStep', 'gridModeEnabled')
$$;

-- Returns {"seq": n, "rejected": [server copies of elements that beat the pushed ones]}.
create or replace function public.push_elements(p_scene uuid, p_elements jsonb, p_app_state jsonb default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_seq bigint;
  v_last_snapshot timestamptz;
  v_bad int;
  v_rejected jsonb;
begin
  if not public.can_edit_scene(p_scene) then
    raise exception 'you do not have edit access to this scene' using errcode = '42501';
  end if;
  if jsonb_typeof(p_elements) is distinct from 'array' then
    raise exception 'elements must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_elements) > (public.limits() ->> 'max_elements_per_push')::int
     or octet_length(p_elements::text) > (public.limits() ->> 'max_push_bytes')::int then
    raise exception 'push too large' using errcode = '54000';
  end if;
  select count(*) into v_bad from jsonb_array_elements(p_elements) e
  where jsonb_typeof(e) <> 'object'
     or jsonb_typeof(e -> 'id') <> 'string' or char_length(e ->> 'id') not between 1 and 64
     or jsonb_typeof(e -> 'type') <> 'string'
     or jsonb_typeof(e -> 'version') <> 'number'
     or jsonb_typeof(e -> 'versionNonce') <> 'number';
  if v_bad > 0 then raise exception 'malformed element' using errcode = '22023'; end if;

  -- Row lock serialises pushes per scene, so seq is strictly increasing.
  update public.scenes s
     set seq = s.seq + 1,
         updated_at = now(),
         app_state = case when p_app_state is null then s.app_state else public.clean_app_state(p_app_state) end
   where s.id = p_scene
  returning s.seq into v_seq;

  -- Automatic safety snapshot of the state *before* this change.
  select max(created_at) into v_last_snapshot from public.scene_snapshots where scene_id = p_scene;
  if (v_last_snapshot is null or v_last_snapshot < now() - make_interval(mins => (public.limits() ->> 'snapshot_interval_minutes')::int))
     and exists (select 1 from public.scene_elements where scene_id = p_scene and not is_deleted) then
    perform public.snapshot_scene(p_scene);
  end if;

  insert into public.scene_elements as t (scene_id, element_id, version, version_nonce, is_deleted, seq, data)
  select distinct on (e ->> 'id')
         p_scene, e ->> 'id', (e ->> 'version')::int, (e ->> 'versionNonce')::bigint,
         coalesce((e ->> 'isDeleted')::boolean, false), v_seq, e
  from jsonb_array_elements(p_elements) e
  order by e ->> 'id', (e ->> 'version')::int desc, (e ->> 'versionNonce')::bigint asc
  on conflict (scene_id, element_id) do update
     set version = excluded.version, version_nonce = excluded.version_nonce,
         is_deleted = excluded.is_deleted, seq = excluded.seq, data = excluded.data
   where excluded.version > t.version
      or (excluded.version = t.version and excluded.version_nonce < t.version_nonce);

  if (select count(*) from public.scene_elements where scene_id = p_scene)
       > (public.limits() ->> 'max_elements_per_scene')::int then
    raise exception 'scene element limit reached' using errcode = '54000';
  end if;

  if exists (select 1 from jsonb_array_elements(p_elements) e
             where e ->> 'type' = 'text' or coalesce((e ->> 'isDeleted')::boolean, false)) then
    update public.scenes s set search_text = coalesce((
      select left(string_agg(e.data ->> 'text', ' '), 20000)
      from public.scene_elements e
      where e.scene_id = p_scene and not e.is_deleted and e.data ->> 'type' = 'text'
    ), '') where s.id = p_scene;
  end if;

  -- Anything the server kept instead of the pushed copy goes back to the client.
  select coalesce(jsonb_agg(t.data), '[]'::jsonb) into v_rejected
  from public.scene_elements t
  join jsonb_array_elements(p_elements) e on t.element_id = e ->> 'id'
  where t.scene_id = p_scene
    and (t.version <> (e ->> 'version')::int or t.version_nonce <> (e ->> 'versionNonce')::bigint);

  return jsonb_build_object('seq', v_seq, 'rejected', v_rejected);
end $$;

-- Keyset page of rows after (p_seq, p_id). Security invoker: RLS on scene_elements applies.
create or replace function public.pull_elements(p_scene uuid, p_seq bigint, p_id text, p_limit int default 1000)
returns table (seq bigint, data jsonb) language sql stable security invoker set search_path = '' as $$
  select e.seq, e.data from public.scene_elements e
  where e.scene_id = p_scene and (e.seq, e.element_id collate "C") > (p_seq, p_id collate "C")
  order by e.seq, e.element_id collate "C"
  limit least(greatest(p_limit, 1), 1000)
$$;

-- Restore = write the snapshot back as *new* versions so every client accepts it.
create or replace function public.restore_snapshot(p_snapshot uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_snap public.scene_snapshots;
  v_seq bigint;
begin
  select * into v_snap from public.scene_snapshots where id = p_snapshot;
  if not found or not public.can_edit_scene(v_snap.scene_id) then
    raise exception 'snapshot not found' using errcode = 'P0002';
  end if;
  perform public.snapshot_scene(v_snap.scene_id, 'Before restore');

  update public.scenes s set seq = s.seq + 1, updated_at = now(), app_state = v_snap.app_state
   where s.id = v_snap.scene_id returning s.seq into v_seq;

  -- Elements present in the snapshot: take snapshot content, version above anything seen.
  insert into public.scene_elements as t (scene_id, element_id, version, version_nonce, is_deleted, seq, data)
  select v_snap.scene_id, se ->> 'id', v, n, false, v_seq,
         se || jsonb_build_object('version', v, 'versionNonce', n, 'isDeleted', false)
  from jsonb_array_elements(v_snap.elements) se
  cross join lateral (
    select greatest((se ->> 'version')::int,
                    coalesce((select c.version from public.scene_elements c
                              where c.scene_id = v_snap.scene_id and c.element_id = se ->> 'id'), 0)) + 1 as v,
           floor(random() * 2147483647)::bigint as n
  ) x
  on conflict (scene_id, element_id) do update
     set version = excluded.version, version_nonce = excluded.version_nonce,
         is_deleted = false, seq = excluded.seq, data = excluded.data;

  -- Elements not in the snapshot: delete (tombstone) with a bumped version.
  update public.scene_elements t
     set version = t.version + 1, version_nonce = floor(random() * 2147483647)::bigint, is_deleted = true, seq = v_seq,
         data = t.data || jsonb_build_object('version', t.version + 1, 'isDeleted', true)
   where t.scene_id = v_snap.scene_id and not t.is_deleted
     and not exists (select 1 from jsonb_array_elements(v_snap.elements) se where se ->> 'id' = t.element_id);
  update public.scene_elements t set data = t.data || jsonb_build_object('versionNonce', t.version_nonce)
   where t.scene_id = v_snap.scene_id and t.seq = v_seq;

  return v_seq;
end $$;

create or replace function public.create_named_version(p_scene uuid, p_label text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_edit_scene(p_scene) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_label, ''))) = 0 then raise exception 'label required' using errcode = '22023'; end if;
  return public.snapshot_scene(p_scene, left(btrim(p_label), 100));
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard operations
-- ---------------------------------------------------------------------------
create or replace function public.duplicate_scene(p_scene uuid, p_new_id uuid default gen_random_uuid())
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_src public.scenes;
begin
  select * into v_src from public.scenes where id = p_scene and owner_id = auth.uid();
  if not found then raise exception 'scene not found' using errcode = 'P0002'; end if;
  insert into public.scenes (id, folder_id, name, app_state, search_text, seq)
  values (p_new_id, v_src.folder_id, left('Copy of ' || v_src.name, 200), v_src.app_state, v_src.search_text, 1);
  perform public._copy_elements(p_scene, p_new_id);
  return p_new_id;
end $$;

create or replace function public._copy_elements(p_from uuid, p_to uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.scene_elements (scene_id, element_id, version, version_nonce, is_deleted, seq, data)
  select p_to, element_id, version, version_nonce, is_deleted, 1, data
  from public.scene_elements where scene_id = p_from and not is_deleted
    and public.scene_role(p_from) = 'owner' and public.scene_role(p_to) = 'owner'
$$;
revoke execute on function public._copy_elements(uuid, uuid) from public, anon, authenticated;
grant execute on function public._copy_elements(uuid, uuid) to authenticated;

-- Folder subtree (including the folder itself).
create or replace function public.folder_subtree(p_folder uuid)
returns setof uuid language sql stable security invoker set search_path = '' as $$
  with recursive t as (
    select id from public.folders where id = p_folder
    union all
    select f.id from public.folders f join t on f.parent_id = t.id
  ) select id from t
$$;

-- Trash: everything trashed together shares one deleted_at, so it can be restored together.
create or replace function public.trash_items(p_folders uuid[], p_scenes uuid[])
returns void language plpgsql security invoker set search_path = '' as $$
declare v_now timestamptz := now(); v_sub uuid[];
begin
  select coalesce(array_agg(x), '{}') into v_sub from unnest(coalesce(p_folders, '{}')) f, public.folder_subtree(f) x;
  update public.folders set deleted_at = v_now where id = any(v_sub) and deleted_at is null;
  update public.scenes set deleted_at = v_now
   where deleted_at is null and (id = any(coalesce(p_scenes, '{}')) or folder_id = any(v_sub));
end $$;

create or replace function public.restore_items(p_folders uuid[], p_scenes uuid[])
returns void language plpgsql security invoker set search_path = '' as $$
declare r record; v_sub uuid[];
begin
  for r in select id, deleted_at from public.folders where id = any(coalesce(p_folders, '{}')) and deleted_at is not null loop
    select array_agg(x) into v_sub from public.folder_subtree(r.id) x;
    update public.folders set deleted_at = null where id = any(v_sub) and deleted_at = r.deleted_at;
    update public.scenes set deleted_at = null where folder_id = any(v_sub) and deleted_at = r.deleted_at;
    -- A restored folder whose parent is still in the trash moves to the root.
    update public.folders f set parent_id = null
     where f.id = r.id and exists (select 1 from public.folders p where p.id = f.parent_id and p.deleted_at is not null);
  end loop;
  update public.scenes s set deleted_at = null,
         folder_id = case when exists (select 1 from public.folders p where p.id = s.folder_id and p.deleted_at is not null)
                          then null else s.folder_id end
   where s.id = any(coalesce(p_scenes, '{}')) and s.deleted_at is not null;
end $$;

-- ---------------------------------------------------------------------------
-- Libraries (per user)
-- ---------------------------------------------------------------------------
create table public.libraries (
  owner_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  items       jsonb not null default '[]'::jsonb check (octet_length(items::text) < 20 * 1024 * 1024),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.folders         enable row level security;
alter table public.scenes          enable row level security;
alter table public.scene_elements  enable row level security;
alter table public.scene_snapshots enable row level security;
alter table public.share_links     enable row level security;
alter table public.scene_members   enable row level security;
alter table public.libraries       enable row level security;

create policy folders_owner on public.folders for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and not public.is_anonymous());

create policy scenes_select on public.scenes for select to authenticated
  using (public.can_view_scene(id));
create policy scenes_insert on public.scenes for insert to authenticated
  with check (owner_id = auth.uid() and not public.is_anonymous());
create policy scenes_update on public.scenes for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy scenes_delete on public.scenes for delete to authenticated
  using (owner_id = auth.uid());
-- Owners may only change organisational columns directly; sync columns go through push_elements.
revoke update on public.scenes from authenticated, anon;
grant update (name, folder_id, deleted_at) on public.scenes to authenticated;

create policy elements_select on public.scene_elements for select to authenticated
  using (public.can_view_scene(scene_id));
revoke insert, update, delete on public.scene_elements from authenticated, anon;

create policy snapshots_select on public.scene_snapshots for select to authenticated
  using (public.can_edit_scene(scene_id));
create policy snapshots_rename on public.scene_snapshots for update to authenticated
  using (public.can_edit_scene(scene_id));
revoke insert, update, delete on public.scene_snapshots from authenticated, anon;
grant update (label) on public.scene_snapshots to authenticated;

create policy share_links_owner on public.share_links for all to authenticated
  using (public.scene_role(scene_id) = 'owner') with check (public.scene_role(scene_id) = 'owner');
revoke update on public.share_links from authenticated, anon;

create policy members_select on public.scene_members for select to authenticated
  using (user_id = auth.uid() or public.scene_role(scene_id) = 'owner');
create policy members_delete on public.scene_members for delete to authenticated
  using (user_id = auth.uid() or public.scene_role(scene_id) = 'owner');
revoke insert, update on public.scene_members from authenticated, anon;

create policy libraries_owner on public.libraries for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and not public.is_anonymous());

-- Nothing is reachable without signing in (guests sign in anonymously).
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function
  public.limits(), public.is_anonymous(), public.scene_role(uuid), public.can_view_scene(uuid), public.can_edit_scene(uuid),
  public.redeem_share_link(text, text), public.push_elements(uuid, jsonb, jsonb), public.pull_elements(uuid, bigint, text, int), public.restore_snapshot(uuid),
  public.create_named_version(uuid, text), public.duplicate_scene(uuid, uuid), public.folder_subtree(uuid),
  public.trash_items(uuid[], uuid[]), public.restore_items(uuid[], uuid[])
  to authenticated;
-- Internal helpers are not callable from the API.
revoke execute on function public.snapshot_scene(uuid, text) from authenticated;

-- ---------------------------------------------------------------------------
-- Storage: bucket "scenes", object path "<scene_id>/<file>"
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scenes', 'scenes', false, 26214400,
        array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/avif'])
on conflict (id) do nothing;

create or replace function public.path_scene_id(p_name text)
returns uuid language plpgsql immutable as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end $$;

-- Bytes stored for all scenes owned by the owner of p_scene (actual object sizes).
create or replace function public.storage_used_by_scene_owner(p_scene uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)
  from storage.objects o
  join public.scenes s on s.id = public.path_scene_id(o.name)
  where o.bucket_id = 'scenes'
    and s.owner_id = (select owner_id from public.scenes where id = p_scene)
$$;
revoke execute on function public.storage_used_by_scene_owner(uuid) from public, anon;
grant execute on function public.path_scene_id(text), public.storage_used_by_scene_owner(uuid) to authenticated;

create policy scene_files_select on storage.objects for select to authenticated
  using (bucket_id = 'scenes' and public.can_view_scene(public.path_scene_id(name)));
create policy scene_files_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'scenes'
    and public.can_edit_scene(public.path_scene_id(name))
    and public.storage_used_by_scene_owner(public.path_scene_id(name)) < (public.limits() ->> 'max_storage_bytes_per_user')::bigint
  );
-- Only the thumbnail is ever overwritten; image files are content-addressed and immutable.
create policy scene_files_update on storage.objects for update to authenticated
  using (bucket_id = 'scenes' and public.can_edit_scene(public.path_scene_id(name)) and name like '%/thumbnail.webp')
  with check (bucket_id = 'scenes' and public.can_edit_scene(public.path_scene_id(name)) and name like '%/thumbnail.webp');
create policy scene_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'scenes' and public.scene_role(public.path_scene_id(name)) = 'owner');

-- ---------------------------------------------------------------------------
-- Realtime: private channels
--   "scene:<id>"       presence + cursors   (viewers may send)
--   "scene-edit:<id>"  element deltas       (only editors may send)
-- ---------------------------------------------------------------------------
create policy scene_channels_read on realtime.messages for select to authenticated
  using (
    (realtime.topic() like 'scene:%' and public.can_view_scene(public.path_scene_id(substr(realtime.topic(), 7))))
    or (realtime.topic() like 'scene-edit:%' and public.can_view_scene(public.path_scene_id(substr(realtime.topic(), 12))))
  );
create policy scene_channels_write on realtime.messages for insert to authenticated
  with check (
    (realtime.topic() like 'scene:%' and public.can_view_scene(public.path_scene_id(substr(realtime.topic(), 7))))
    or (realtime.topic() like 'scene-edit:%' and public.can_edit_scene(public.path_scene_id(substr(realtime.topic(), 12))))
  );
