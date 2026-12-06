-- Search board names and the text inside boards. Security invoker: RLS decides what is visible.
create or replace function public.search_scenes(p_query text)
returns table (id uuid, name text, folder_id uuid, owner_id uuid, updated_at timestamptz, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, s.folder_id, s.owner_id, s.updated_at, s.created_at
  from public.scenes s
  where s.deleted_at is null
    and (s.name || ' ' || s.search_text) ilike
        '%' || replace(replace(replace(left(btrim(p_query), 100), '\', '\'), '%', '\%'), '_', '\_') || '%'
  order by (s.name ilike '%' || replace(replace(replace(left(btrim(p_query), 100), '\', '\'), '%', '\%'), '_', '\_') || '%') desc,
           s.updated_at desc
  limit 100
$$;
revoke execute on function public.search_scenes(text) from public, anon;
grant execute on function public.search_scenes(text) to authenticated;
