-- Snap to grid is its own board setting, apart from showing the grid: keep it with the scene too.
create or replace function public.clean_app_state(p jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb))
  where key in ('viewBackgroundColor', 'gridSize', 'gridStep', 'gridModeEnabled', 'snapToGrid')
$$;
