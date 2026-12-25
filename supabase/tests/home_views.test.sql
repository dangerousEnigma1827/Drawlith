begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.local', false),
  ('00000000-0000-0000-0000-00000000000b', 'other@test.local', false),
  ('00000000-0000-0000-0000-00000000000c', null, true);

create or replace function pg_temp.as_user(p_id uuid, p_anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'is_anonymous', p_anon)::text, true);
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.scenes (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'One'),
  ('10000000-0000-0000-0000-000000000002', 'Two');
select lives_ok($$insert into public.home_views (scene_id, scroll_x, scroll_y, zoom) values
  ('10000000-0000-0000-0000-000000000001', 10, 20, 1), ('10000000-0000-0000-0000-000000000002', 30, 40, 0.5)$$, 'each page has its own Home');
select lives_ok($$insert into public.home_views (scene_id, scroll_x, scroll_y, zoom) values ('10000000-0000-0000-0000-000000000001', 11, 21, 2)
  on conflict (user_id, scene_id) do update set scroll_x = excluded.scroll_x, scroll_y = excluded.scroll_y, zoom = excluded.zoom$$, 'and can be set again');
select is((select scroll_x from public.home_views where scene_id = '10000000-0000-0000-0000-000000000001'), 11::double precision, 'the last one is kept');
select throws_ok($$update public.home_views set zoom = 0$$, '23514', null, 'a zoom is more than nothing');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.home_views), 0, 'others do not see it');
with d as (delete from public.home_views returning 1) select is((select count(*)::int from d), 0, 'nor reset it');
select throws_ok($$insert into public.home_views (user_id, scene_id, scroll_x, scroll_y, zoom) values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 0, 0, 1)$$, '42501', null, 'nor set one for its owner');
select throws_ok($$insert into public.home_views (scene_id, scroll_x, scroll_y, zoom) values ('10000000-0000-0000-0000-000000000001', 0, 0, 1)$$, '42501', null, 'nor keep one for a board they cannot open');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', true);
select throws_ok($$insert into public.home_views (scene_id, scroll_x, scroll_y, zoom) values ('10000000-0000-0000-0000-000000000001', 0, 0, 1)$$, '42501', null, 'guests keep nothing on the server');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
delete from public.scenes where id = '10000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.home_views), 1, 'it goes with its page');
with d as (delete from public.home_views returning 1) select is((select count(*)::int from d), 1, 'its owner can reset it');
select * from finish();
rollback;
