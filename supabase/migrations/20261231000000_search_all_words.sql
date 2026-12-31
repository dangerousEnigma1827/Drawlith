-- Search looked only at text elements. Rich text and code blocks and the names of frames are words on
-- a board too, and a restored version has other words than the board had. Nothing is removed: these
-- replace two functions with ones that take the same arguments. The next migration works the index
-- out again for boards made before now.

-- What an element says, as typed (the same as wordsOf in src/features/editor/replace.ts).
create function public._element_words(d jsonb)
returns text language sql immutable set search_path = '' as $$
  select case d ->> 'type'
    when 'text' then coalesce(nullif(d ->> 'originalText', ''), d ->> 'text')
    when 'embeddable' then d #>> '{customData,drawlithRich,text}'
    when 'frame' then d ->> 'name'
    when 'magicframe' then d ->> 'name'
  end
$$;

create function public._scene_words(p_scene uuid)
returns text language sql stable set search_path = '' as $$
  -- Text first, then the shortest: one long code block must not push out what was found before.
  select coalesce(left(string_agg(w.words, ' ' order by w.block, char_length(w.words), w.element_id), 20000), '')
  from (select e.element_id, public._element_words(e.data) as words, e.data ->> 'type' <> 'text' as block
        from public.scene_elements e where e.scene_id = p_scene and not e.is_deleted) w
$$;
revoke execute on function public._element_words(jsonb), public._scene_words(uuid) from public, anon, authenticated;

-- As before, but for the search text.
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
             where e ->> 'type' in ('text', 'embeddable', 'frame', 'magicframe') or coalesce((e ->> 'isDeleted')::boolean, false)) then
    update public.scenes s set search_text = public._scene_words(p_scene) where s.id = p_scene;
  end if;

  -- Anything the server kept instead of the pushed copy goes back to the client.
  select coalesce(jsonb_agg(t.data), '[]'::jsonb) into v_rejected
  from public.scene_elements t
  join jsonb_array_elements(p_elements) e on t.element_id = e ->> 'id'
  where t.scene_id = p_scene
    and (t.version <> (e ->> 'version')::int or t.version_nonce <> (e ->> 'versionNonce')::bigint);

  return jsonb_build_object('seq', v_seq, 'rejected', v_rejected);
end $$;

-- As before, and the search text follows.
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

  update public.scenes s set search_text = public._scene_words(s.id) where s.id = v_snap.scene_id and s.kind <> 'doc';
  return v_seq;
end $$;
