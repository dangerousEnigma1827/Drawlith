-- A board has two previews: "<scene id>/thumbnail.webp" and, for the dark theme, "<scene id>/thumbnail-dark.webp".
-- Only these two files are ever overwritten, only by someone who can edit that board, and only right in its
-- own folder (the old rule took any path that ended in "/thumbnail.webp"). Pictures on boards stay immutable.
-- Reading, adding and deleting files keep their rules.
alter policy scene_files_update on storage.objects
  using (
    bucket_id = 'scenes'
    and public.can_edit_scene(public.path_scene_id(name))
    and name in (public.path_scene_id(name)::text || '/thumbnail.webp', public.path_scene_id(name)::text || '/thumbnail-dark.webp')
  )
  with check (
    bucket_id = 'scenes'
    and public.can_edit_scene(public.path_scene_id(name))
    and name in (public.path_scene_id(name)::text || '/thumbnail.webp', public.path_scene_id(name)::text || '/thumbnail-dark.webp')
  );
