-- Documents. A document page's content is a Yjs CRDT, stored as an append-only log of binary updates
-- (base64). Clients merge them in any order with the same result, so concurrent and offline edits
-- never conflict. A client that holds the whole log may compact it into one row.

create table public.doc_updates (
  scene_id   uuid not null references public.scenes on delete cascade,
  seq        bigint not null,
  data       text not null,
  created_at timestamptz not null default now(),
  primary key (scene_id, seq)
);

alter table public.scene_snapshots add column doc_updates jsonb;

create or replace function public.push_doc_update(p_scene uuid, p_update text, p_text text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_seq bigint; v_last timestamptz;
begin
  if not public.can_edit_scene(p_scene) or not exists (select 1 from public.scenes where id = p_scene and kind = 'doc') then
    raise exception 'you do not have edit access to this document' using errcode = '42501';
  end if;
  if p_update is null or octet_length(p_update) > 4 * 1024 * 1024 or p_update !~ '^[A-Za-z0-9+/]*={0,2}$' then
    raise exception 'malformed update' using errcode = '22023';
  end if;
  update public.scenes s
     set seq = s.seq + 1, updated_at = now(),
         search_text = case when p_text is null then s.search_text else left(p_text, 20000) end
   where s.id = p_scene
  returning s.seq into v_seq;

  -- Automatic safety snapshot of the state before this change, as for canvases.
  select max(created_at) into v_last from public.scene_snapshots where scene_id = p_scene;
  if (v_last is null or v_last < now() - make_interval(mins => (public.limits() ->> 'snapshot_interval_minutes')::int))
     and exists (select 1 from public.doc_updates where scene_id = p_scene) then
    perform public.snapshot_scene(p_scene);
  end if;

  insert into public.doc_updates (scene_id, seq, data) values (p_scene, v_seq, p_update);
  update public.scenes set updated_at = now() where id = (select board_id from public.scenes where id = p_scene);
  return v_seq;
end $$;

-- Replace every update up to p_upto with one merged state. Updates after it are kept.
create or replace function public.compact_doc(p_scene uuid, p_upto bigint, p_state text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_edit_scene(p_scene) then
    raise exception 'you do not have edit access to this document' using errcode = '42501';
  end if;
  if p_state is null or p_state !~ '^[A-Za-z0-9+/]*={0,2}$' then raise exception 'malformed state' using errcode = '22023'; end if;
  -- Only when the log really runs up to p_upto, so nothing unseen by the caller is dropped.
  if not exists (select 1 from public.doc_updates where scene_id = p_scene and seq = p_upto) then return; end if;
  delete from public.doc_updates where scene_id = p_scene and seq <= p_upto;
  insert into public.doc_updates (scene_id, seq, data) values (p_scene, p_upto, p_state);
end $$;

-- Snapshots of documents keep the update log as it was; restoring is done by the client, which
-- writes the old content back as a new edit so every collaborator converges on it.
create or replace function public.snapshot_scene(p_scene uuid, p_label text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.scene_snapshots (scene_id, label, created_by, element_count, elements, app_state, doc_updates)
  select p_scene, p_label, auth.uid(), count(e.*), coalesce(jsonb_agg(e.data order by e.data ->> 'index' collate "C"), '[]'::jsonb),
         (select s.app_state from public.scenes s where s.id = p_scene),
         case when (select kind from public.scenes where id = p_scene) = 'doc'
              then (select coalesce(jsonb_agg(u.data order by u.seq), '[]'::jsonb) from public.doc_updates u where u.scene_id = p_scene)
         end
  from public.scene_elements e where e.scene_id = p_scene and not e.is_deleted
  returning id into v_id;

  delete from public.scene_snapshots x
  where x.scene_id = p_scene and x.label is null and x.id not in (
    select y.id from public.scene_snapshots y
    where y.scene_id = p_scene and y.label is null
    order by y.created_at desc limit (public.limits() ->> 'max_snapshots_per_scene')::int
  );
  return v_id;
end $$;

-- Duplicating a board also copies its documents' content.
create or replace function public._copy_doc(p_from uuid, p_to uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.doc_updates (scene_id, seq, data)
  select p_to, seq, data from public.doc_updates
  where scene_id = p_from and public.scene_role(p_from) = 'owner' and public.scene_role(p_to) = 'owner'
$$;
revoke execute on function public._copy_doc(uuid, uuid) from public, anon, authenticated;

create or replace function public.duplicate_scene(p_scene uuid, p_new_id uuid default gen_random_uuid())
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
  insert into public.scenes (id, board_id, kind, title, name, position, app_state, search_text, seq)
  select (v_map ->> p.id::text)::uuid, p_new_id, p.kind, p.title, p.name, p.position, p.app_state, p.search_text, p.seq
  from public.scenes p where p.board_id = p_scene and p.deleted_at is null;
  update public.scenes n set
    parent_page_id = case when p.parent_page_id = p_scene then null else (v_map ->> p.parent_page_id::text)::uuid end,
    embedded_in = case when p.embedded_in = p_scene then null else (v_map ->> p.embedded_in::text)::uuid end
  from public.scenes p
  where p.board_id = p_scene and p.deleted_at is null and n.id = (v_map ->> p.id::text)::uuid
    and (p.parent_page_id is not null or p.embedded_in is not null);
  perform public._copy_elements(p.id, (v_map ->> p.id::text)::uuid), public._copy_doc(p.id, (v_map ->> p.id::text)::uuid)
  from public.scenes p where p.board_id = p_scene and p.deleted_at is null;
  return jsonb_build_object('id', p_new_id, 'pages', v_map);
end $$;

alter table public.doc_updates enable row level security;
create policy doc_updates_select on public.doc_updates for select to authenticated
  using (public.can_view_scene(scene_id));
revoke insert, update, delete on public.doc_updates from authenticated, anon;
revoke all on public.doc_updates from anon;

revoke execute on function public.push_doc_update(uuid, text, text), public.compact_doc(uuid, bigint, text) from public, anon;
grant execute on function public.push_doc_update(uuid, text, text), public.compact_doc(uuid, bigint, text) to authenticated;
revoke execute on function public.snapshot_scene(uuid, text) from public, anon, authenticated;
