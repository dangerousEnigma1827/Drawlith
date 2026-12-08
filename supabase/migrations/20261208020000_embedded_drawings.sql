-- A drawing that belongs to a document (embedded_in) is part of that document: whoever has the
-- document, including through a link to that document alone, has the drawing too.
create or replace function public.scene_role(p_scene uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when s.owner_id = auth.uid() then 'owner'
    when b.deleted_at is null then (
      select max(m.role)::text from public.scene_members m
      where m.user_id = auth.uid()
        and (m.scene_id = b.id
             or (m.scene_id = s.id and s.deleted_at is null)
             or (m.scene_id = s.embedded_in and s.deleted_at is null
                 and exists (select 1 from public.scenes d where d.id = s.embedded_in and d.deleted_at is null)))
    )
  end
  from public.scenes s join public.scenes b on b.id = coalesce(s.board_id, s.id)
  where s.id = p_scene
$$;
