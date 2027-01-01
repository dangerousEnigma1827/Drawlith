begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.local', false),
  ('00000000-0000-0000-0000-00000000000b', null, true),
  ('00000000-0000-0000-0000-00000000000c', 'viewer@test.local', false),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@test.local', false),
  ('00000000-0000-0000-0000-00000000000e', 'editor@test.local', false);
insert into public.scenes (id, name, owner_id) values ('10000000-0000-0000-0000-000000000009', 'Board', '00000000-0000-0000-0000-00000000000a');
insert into public.share_links (id, scene_id, role) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000009', 'editor'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000009', 'viewer');
insert into public.scene_members (scene_id, user_id, role, link_id) values
  ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000b', 'editor', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000e', 'editor', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000c', 'viewer', '20000000-0000-0000-0000-000000000002');
insert into storage.objects (bucket_id, name) values
  ('scenes', '10000000-0000-0000-0000-000000000009/thumbnail.webp'),
  ('scenes', '10000000-0000-0000-0000-000000000009/thumbnail-dark.webp'),
  ('scenes', '10000000-0000-0000-0000-000000000009/deeper/thumbnail.webp'),
  ('scenes', '10000000-0000-0000-0000-000000000009/picture');

-- How many files of the board this person can overwrite.
create or replace function pg_temp.overwrites(p_id uuid, p_file text) returns int language plpgsql as $$
declare n int;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  update storage.objects set updated_at = now() where name = '10000000-0000-0000-0000-000000000009/' || p_file;
  get diagnostics n = row_count;
  return n;
end $$;

select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000a', 'thumbnail.webp'), 1, 'the owner renews the light preview');
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000a', 'thumbnail-dark.webp'), 1, 'and the dark one');
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000e', 'thumbnail-dark.webp'), 1, 'so does an editor');
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000b', 'thumbnail-dark.webp'), 1, 'and a guest who may edit');
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000c', 'thumbnail-dark.webp'), 0, 'a viewer does not');
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000d', 'thumbnail-dark.webp'), 0, 'nor a stranger');
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000a', 'picture'), 0, 'a picture on the board is never overwritten');
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000a', 'deeper/thumbnail.webp'), 0, 'nor a file of that name further in');
select throws_ok($$update storage.objects set name = '10000000-0000-0000-0000-000000000009/other' where name = '10000000-0000-0000-0000-000000000009/thumbnail.webp'$$, '42501', null, 'and a preview stays where it is');

-- Taking the link away ends it.
reset role;
delete from public.share_links where id = '20000000-0000-0000-0000-000000000001';
select is(pg_temp.overwrites('00000000-0000-0000-0000-00000000000e', 'thumbnail-dark.webp'), 0, 'nor someone whose access was removed');

select * from finish();
rollback;
