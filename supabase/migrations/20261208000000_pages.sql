-- Pages. A board is a workspace of pages; every page is a row in public.scenes so it reuses element
-- sync, realtime, files, snapshots and permissions. The board is the row with board_id null (it is
-- also its own first page); other pages point at it.
--
-- Additive only: existing rows get defaults (a canvas page titled "Canvas") and nothing is moved,
-- rewritten or deleted.

alter table public.scenes
  add column board_id       uuid references public.scenes on delete cascade,
  add column parent_page_id uuid references public.scenes on delete set null,
  add column kind           text not null default 'canvas' check (kind in ('canvas', 'doc')),
  add column title          text not null default 'Canvas' check (char_length(title) <= 200),
  add column position       double precision not null default 0,
  -- A drawing that belongs to a document (an inline drawing): not listed in the page tree.
  add column embedded_in    uuid references public.scenes on delete cascade;
create index scenes_board_idx on public.scenes (board_id, position) where board_id is not null;

create or replace function public.limits()
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'max_scenes_per_user',        2000,
    'max_pages_per_board',        500,
    'max_folders_per_user',       1000,
    'max_elements_per_scene',     50000,
    'max_elements_per_push',      2000,
    'max_push_bytes',             8 * 1024 * 1024,
    'max_storage_bytes_per_user', 300 * 1024 * 1024,
    'max_snapshots_per_scene',    100,
    'snapshot_interval_minutes',  15
  )
$$;

-- Boards count towards the per-user limit; pages towards the per-board limit.
create or replace function public.scenes_validate()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.board_id is not null then
    if new.board_id = new.id then raise exception 'a page cannot be its own board' using errcode = '23514'; end if;
    -- Pages belong to their board's owner and live wherever the board lives.
    select b.owner_id into new.owner_id from public.scenes b where b.id = new.board_id and b.board_id is null;
    if not found then raise exception 'board not found' using errcode = '23503'; end if;
    new.folder_id := null;
    if new.parent_page_id is not null and not exists (
      select 1 from public.scenes p where p.id = new.parent_page_id and p.board_id = new.board_id
    ) then
      raise exception 'parent page not found' using errcode = '23503';
    end if;
    if tg_op = 'INSERT' and (select count(*) from public.scenes p where p.board_id = new.board_id)
         >= (public.limits() ->> 'max_pages_per_board')::int then
      raise exception 'page limit reached' using errcode = '54000';
    end if;
    return new;
  end if;
  if new.folder_id is not null and not exists (
    select 1 from public.folders f where f.id = new.folder_id and f.owner_id = new.owner_id
  ) then
    raise exception 'folder not found' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.scenes s where s.owner_id = new.owner_id and s.board_id is null)
       >= (public.limits() ->> 'max_scenes_per_user')::int then
    raise exception 'scene limit reached' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger scenes_validate on public.scenes;
create trigger scenes_validate before insert or update of folder_id, board_id, parent_page_id on public.scenes
  for each row execute function public.scenes_validate();

-- 'owner' | 'editor' | 'viewer' | null.
-- Owner of the board owns every page. Otherwise the best membership on the board or on the page
-- itself (single-page sharing). Nothing is reachable while the board is in the trash, and a page
-- shared on its own is not reachable while that page is in the trash.
create or replace function public.scene_role(p_scene uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when s.owner_id = auth.uid() then 'owner'
    when b.deleted_at is null then (
      select max(m.role)::text from public.scene_members m
      where m.user_id = auth.uid() and (m.scene_id = b.id or (m.scene_id = s.id and s.deleted_at is null))
    )
  end
  from public.scenes s join public.scenes b on b.id = coalesce(s.board_id, s.id)
  where s.id = p_scene
$$;

-- ---------------------------------------------------------------------------
-- Page operations. Editors of a board may add, rename, move and trash pages, so these run as
-- definer after checking access; owners alone delete pages for good (RLS on delete).
-- ---------------------------------------------------------------------------
create or replace function public.create_page(
  p_board uuid, p_kind text, p_title text default null, p_parent uuid default null,
  p_position double precision default null, p_id uuid default gen_random_uuid(), p_embedded_in uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_board public.scenes;
begin
  select * into v_board from public.scenes where id = p_board;
  if not found or v_board.board_id is not null or not public.can_edit_scene(p_board) or v_board.deleted_at is not null then
    raise exception 'you do not have edit access to this board' using errcode = '42501';
  end if;
  if p_kind not in ('canvas', 'doc') then raise exception 'unknown page kind' using errcode = '22023'; end if;
  if p_embedded_in is not null and not exists (
    select 1 from public.scenes d where d.id = p_embedded_in and coalesce(d.board_id, d.id) = p_board and d.kind = 'doc'
  ) then
    raise exception 'document not found' using errcode = '23503';
  end if;
  insert into public.scenes (id, owner_id, board_id, parent_page_id, kind, title, name, position, embedded_in)
  values (
    p_id, v_board.owner_id, p_board, p_parent, p_kind,
    left(coalesce(nullif(btrim(p_title), ''), case p_kind when 'doc' then 'Untitled document' else 'Untitled canvas' end), 200),
    'Page',
    coalesce(p_position, (select coalesce(max(position), 0) + 1 from public.scenes where board_id = p_board)),
    p_embedded_in
  );
  update public.scenes set updated_at = now() where id = p_board;
  return p_id;
end $$;

create or replace function public.update_page(
  p_page uuid, p_title text default null, p_parent uuid default null, p_position double precision default null,
  p_move boolean default false
) returns void language plpgsql security definer set search_path = '' as $$
declare v_page public.scenes; v_board uuid;
begin
  select * into v_page from public.scenes where id = p_page;
  if not found or not public.can_edit_scene(p_page) then
    raise exception 'you do not have edit access to this page' using errcode = '42501';
  end if;
  v_board := coalesce(v_page.board_id, v_page.id);
  if p_move and v_page.board_id is null then
    raise exception 'the first page stays first' using errcode = '23514';
  end if;
  if p_move and p_parent is not null and exists (
    with recursive up as (
      select s.id, s.parent_page_id from public.scenes s where s.id = p_parent
      union all
      select s.id, s.parent_page_id from public.scenes s join up on s.id = up.parent_page_id
    ) select 1 from up where up.id = p_page
  ) then
    raise exception 'cannot move a page into itself' using errcode = '23514';
  end if;
  update public.scenes s set
    title = case when p_title is null then s.title else left(coalesce(nullif(btrim(p_title), ''), 'Untitled'), 200) end,
    parent_page_id = case when p_move then p_parent else s.parent_page_id end,
    position = case when p_move then coalesce(p_position, s.position) else s.position end,
    updated_at = now()
  where s.id = p_page;
  update public.scenes set updated_at = now() where id = v_board and v_board <> p_page;
end $$;

-- Trashes a page with the pages nested inside it (one timestamp, so they come back together).
create or replace function public.trash_page(p_page uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := now();
begin
  if not public.can_edit_scene(p_page) or not exists (select 1 from public.scenes where id = p_page and board_id is not null) then
    raise exception 'you do not have edit access to this page' using errcode = '42501';
  end if;
  with recursive t as (
    select id from public.scenes where id = p_page
    union all
    select s.id from public.scenes s join t on s.parent_page_id = t.id or s.embedded_in = t.id
  )
  update public.scenes set deleted_at = v_now where id in (select id from t) and deleted_at is null;
end $$;

create or replace function public.restore_page(p_page uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_page public.scenes;
begin
  select * into v_page from public.scenes where id = p_page;
  if not found or v_page.deleted_at is null or v_page.board_id is null or not public.can_edit_scene(v_page.board_id) then
    raise exception 'page not found' using errcode = 'P0002';
  end if;
  with recursive t as (
    select id from public.scenes where id = p_page
    union all
    select s.id from public.scenes s join t on s.parent_page_id = t.id or s.embedded_in = t.id
  )
  update public.scenes set deleted_at = null where id in (select id from t) and deleted_at = v_page.deleted_at;
  -- A page whose parent is still in the trash comes back at the top level.
  update public.scenes s set parent_page_id = null
   where s.id = p_page and exists (select 1 from public.scenes p where p.id = s.parent_page_id and p.deleted_at is not null);
end $$;

-- ---------------------------------------------------------------------------
-- Duplicating a board copies all of its pages. Returns {"id": new board, "pages": {old: new}} so
-- the client can copy each page's files.
-- ---------------------------------------------------------------------------
drop function public.duplicate_scene(uuid, uuid);
create or replace function public.duplicate_scene(p_scene uuid, p_new_id uuid default gen_random_uuid())
-- Definer: page columns are not directly writable; the owner check below is the gate.
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_src public.scenes; v_map jsonb;
begin
  select * into v_src from public.scenes where id = p_scene and owner_id = auth.uid() and board_id is null;
  if not found then raise exception 'scene not found' using errcode = 'P0002'; end if;
  insert into public.scenes (id, folder_id, name, title, app_state, search_text, seq)
  values (p_new_id, v_src.folder_id, left('Copy of ' || v_src.name, 200), v_src.title, v_src.app_state, v_src.search_text, 1);
  perform public._copy_elements(p_scene, p_new_id);

  select coalesce(jsonb_object_agg(id, gen_random_uuid()), '{}'::jsonb) into v_map
  from public.scenes where board_id = p_scene and deleted_at is null;
  -- Insert parents before children: positions in a tree are inserted with null parents first, then linked.
  insert into public.scenes (id, board_id, kind, title, name, position, app_state, search_text, seq)
  select (v_map ->> p.id::text)::uuid, p_new_id, p.kind, p.title, p.name, p.position, p.app_state, p.search_text, 1
  from public.scenes p where p.board_id = p_scene and p.deleted_at is null;
  update public.scenes n set
    parent_page_id = case when p.parent_page_id = p_scene then null else (v_map ->> p.parent_page_id::text)::uuid end,
    embedded_in = case when p.embedded_in = p_scene then null else (v_map ->> p.embedded_in::text)::uuid end
  from public.scenes p
  where p.board_id = p_scene and p.deleted_at is null and n.id = (v_map ->> p.id::text)::uuid
    and (p.parent_page_id is not null or p.embedded_in is not null);
  perform public._copy_elements(p.id, (v_map ->> p.id::text)::uuid)
  from public.scenes p where p.board_id = p_scene and p.deleted_at is null;
  return jsonb_build_object('id', p_new_id, 'pages', v_map);
end $$;

-- Search finds a board when its name or any of its live pages match.
create or replace function public.search_scenes(p_query text)
returns table (id uuid, name text, folder_id uuid, owner_id uuid, updated_at timestamptz, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select '%' || replace(replace(replace(left(btrim(p_query), 100), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
  )
  select s.id, s.name, s.folder_id, s.owner_id, s.updated_at, s.created_at
  from public.scenes s, q
  where s.deleted_at is null and s.board_id is null
    and exists (
      select 1 from public.scenes p
      where (p.id = s.id or p.board_id = s.id) and p.deleted_at is null
        and (case when p.id = s.id then s.name || ' ' else '' end || p.title || ' ' || p.search_text) ilike q.pat
    )
  order by (s.name ilike q.pat) desc, s.updated_at desc
  limit 100
$$;

revoke execute on function
  public.create_page(uuid, text, text, uuid, double precision, uuid, uuid),
  public.update_page(uuid, text, uuid, double precision, boolean),
  public.trash_page(uuid), public.restore_page(uuid), public.duplicate_scene(uuid, uuid)
  from public, anon;
grant execute on function
  public.create_page(uuid, text, text, uuid, double precision, uuid, uuid),
  public.update_page(uuid, text, uuid, double precision, boolean),
  public.trash_page(uuid), public.restore_page(uuid), public.duplicate_scene(uuid, uuid)
  to authenticated;
