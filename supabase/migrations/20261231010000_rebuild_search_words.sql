-- The search text of boards made before the last migration. Their dates stay as they are, so no list
-- changes its order. Safe to run again.
--
-- On its own, after the new functions are in use: a save still running the old one is waited for, and
-- the lock keeps others from saving between reading a board's words and writing them. Boards can be
-- read meanwhile. If a save holds it up for 5 seconds, nothing changes and it can be run again.
do $$
begin
  set local lock_timeout = '5s';
  lock table public.scenes in share row exclusive mode;
  update public.scenes s set search_text = w.words
  from (select id, public._scene_words(id) as words from public.scenes where kind <> 'doc') w
  where s.id = w.id and s.search_text is distinct from w.words;
end $$;
