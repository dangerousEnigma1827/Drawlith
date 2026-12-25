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
select lives_ok($$insert into public.assets (id, kind, name, data) values ('10000000-0000-0000-0000-000000000001', 'component', 'Card', '{"elements":[]}')$$, 'keeps a component');
select throws_ok($$insert into public.assets (kind, name, data) values ('other', 'x', '{}')$$, '23514', null, 'only known kinds');
select throws_ok($$insert into public.assets (kind, name, data, owner_id) values ('style', 'x', '{}', '00000000-0000-0000-0000-00000000000b')$$, '42501', null, 'not in another person''s name');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('scenes', 'assets/00000000-0000-0000-0000-00000000000a/f1')$$, 'keeps its pictures');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('scenes', 'assets/00000000-0000-0000-0000-00000000000b/f1')$$, '42501', null, 'not in another person''s folder');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.assets), 0, 'others do not see it');
select is((select count(*)::int from storage.objects where name like 'assets/%'), 0, 'nor its pictures');
with u as (update public.assets set name = 'Mine' returning 1) select is((select count(*)::int from u), 0, 'nor change it');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', true);
select throws_ok($$insert into public.assets (kind, name, data) values ('style', 'x', '{}')$$, '42501', null, 'guests keep nothing on the server');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('scenes', 'assets/00000000-0000-0000-0000-00000000000c/f1')$$, '42501', null, 'nor pictures');

select is(public.clean_app_state('{"palette":{"name":"Harbour"},"x":1}'), '{"palette":{"name":"Harbour"}}'::jsonb, 'a board keeps its palette');
select * from finish();
rollback;
