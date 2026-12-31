begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- Users: owner, editor guest, viewer guest, stranger, anonymous guest
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.local', false),
  ('00000000-0000-0000-0000-00000000000b', 'editor@test.local', false),
  ('00000000-0000-0000-0000-00000000000c', null, true),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@test.local', false);

create or replace function pg_temp.as_user(p_id uuid, p_anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'is_anonymous', p_anon)::text, true);
end $$;

create or replace function pg_temp.el(p_id text, p_version int, p_nonce bigint, p_extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('id', p_id, 'type', 'rectangle', 'version', p_version, 'versionNonce', p_nonce, 'index', 'a0') || p_extra
$$;

-- ---------------------------------------------------------------- owner
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.scenes (id, name) values ('10000000-0000-0000-0000-000000000001', 'Board');
select is((select public.scene_role('10000000-0000-0000-0000-000000000001')), 'owner', 'creator is owner');

select is(
  (public.push_elements('10000000-0000-0000-0000-000000000001',
     jsonb_build_array(pg_temp.el('e1', 1, 5), pg_temp.el('e2', 1, 5, '{"type":"text","text":"hello world"}'))) ->> 'seq')::int,
  1, 'first push gets seq 1');
select is((select count(*)::int from public.scene_elements), 2, 'owner sees pushed elements');
select is((select search_text from public.scenes where id = '10000000-0000-0000-0000-000000000001'), 'hello world', 'text is indexed for search');

-- Every kind of words is searched. On a board of its own, so the counts here stay simple.
insert into public.scenes (id, name) values ('10000000-0000-0000-0000-000000000002', 'Words');
select public.push_elements('10000000-0000-0000-0000-000000000002', jsonb_build_array(pg_temp.el('w1', 1, 5, '{"type":"text","text":"hello world"}')));
select public.push_elements('10000000-0000-0000-0000-000000000002', jsonb_build_array(
  pg_temp.el('r1', 1, 5, '{"type":"embeddable","customData":{"drawlithRich":{"text":"const answer"}}}'), pg_temp.el('f1', 1, 5, '{"type":"frame","name":"Roadmap"}')));
select ok((select search_text like '%hello world%' and search_text like '%const answer%' and search_text like '%Roadmap%'
  from public.scenes where id = '10000000-0000-0000-0000-000000000002'), 'rich blocks and frame names are indexed too');
select public.push_elements('10000000-0000-0000-0000-000000000002', jsonb_build_array(pg_temp.el('r1', 2, 5,
  jsonb_build_object('type', 'embeddable', 'customData', jsonb_build_object('drawlithRich', jsonb_build_object('text', repeat('long code ', 2500)))))));
select ok((select search_text like 'hello world%Roadmap%' and char_length(search_text) = 20000 from public.scenes where id = '10000000-0000-0000-0000-000000000002'),
  'a very long block does not push out text and names');
select throws_ok($$ select public._scene_words('10000000-0000-0000-0000-000000000002') $$, '42501', null, 'the index helper cannot be called from outside');
select public.push_elements('10000000-0000-0000-0000-000000000002', jsonb_build_array(pg_temp.el('r1', 3, 5, '{"isDeleted":true}'), pg_temp.el('f1', 2, 5, '{"isDeleted":true}')));
select is((select search_text from public.scenes where id = '10000000-0000-0000-0000-000000000002'), 'hello world', 'and leave the index with their element');

-- LWW: older version is rejected and the server copy comes back
select is(
  jsonb_array_length(public.push_elements('10000000-0000-0000-0000-000000000001',
     jsonb_build_array(pg_temp.el('e1', 3, 9, '{"x":3}'))) -> 'rejected'),
  0, 'newer version accepted');
select is(
  (public.push_elements('10000000-0000-0000-0000-000000000001',
     jsonb_build_array(pg_temp.el('e1', 2, 1, '{"x":2}'))) -> 'rejected' -> 0 ->> 'x'),
  '3', 'older version rejected and server copy returned');
select is(
  (public.push_elements('10000000-0000-0000-0000-000000000001',
     jsonb_build_array(pg_temp.el('e1', 3, 4, '{"x":33}'))) -> 'rejected'),
  '[]'::jsonb, 'equal version with lower nonce wins');
select is((select data ->> 'x' from public.scene_elements where element_id = 'e1'), '33', 'tie-break applied');

select throws_ok(
  $$ select public.push_elements('10000000-0000-0000-0000-000000000001', '[{"id": 1}]') $$,
  '22023', null, 'malformed elements rejected');

select is((select count(*)::int from public.pull_elements('10000000-0000-0000-0000-000000000001', 0, '', 1000)), 2, 'pull returns all rows');
select is((select count(*)::int from public.pull_elements('10000000-0000-0000-0000-000000000001', 1, 'e2', 1000)), 1, 'pull keyset skips seen rows');

insert into public.share_links (id, scene_id, role) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'editor'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'viewer');
select set_config('role', 'postgres', true);
create temp table tokens as select id, token from public.share_links;
grant select on tokens to authenticated;

-- ---------------------------------------------------------------- stranger
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.scenes), 0, 'stranger sees no scenes');
select is((select count(*)::int from public.scene_elements), 0, 'stranger sees no elements');
select is((select count(*)::int from public.share_links), 0, 'stranger cannot read link tokens');
select throws_ok(
  $$ select public.push_elements('10000000-0000-0000-0000-000000000001', '[]') $$,
  '42501', null, 'stranger cannot push');
select throws_ok(
  $$ insert into public.scene_elements (scene_id, element_id, version, version_nonce, is_deleted, seq, data)
     values ('10000000-0000-0000-0000-000000000001', 'x', 1, 1, false, 1, '{}') $$,
  '42501', null, 'direct element writes are not allowed');
select throws_ok(
  $$ select public.redeem_share_link('not-a-token') $$, 'P0002', null, 'bad token rejected');

-- ---------------------------------------------------------------- viewer (anonymous guest)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', true);
select is((select role from public.redeem_share_link(
  (select token from tokens where id = '20000000-0000-0000-0000-000000000002'), 'Guest Ann')), 'viewer',
  'viewer link grants view access');
select is((select count(*)::int from public.scene_elements), 2, 'viewer can read elements');
select throws_ok(
  $$ select public.push_elements('10000000-0000-0000-0000-000000000001', '[]') $$,
  '42501', null, 'viewer cannot push');
select is((select count(*)::int from public.scene_snapshots), 0, 'viewer cannot read history');
select throws_ok(
  $$ insert into public.scenes (name) values ('mine') $$,
  '42501', null, 'anonymous guests cannot create scenes');
create temp table renamed as with u as (update public.scenes set name = 'hacked' returning 1) select count(*)::int n from u;
select is((select n from renamed), 0, 'viewer cannot rename (RLS matches no rows)');

-- ---------------------------------------------------------------- editor
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select is((select role from public.redeem_share_link((select token from tokens where id = '20000000-0000-0000-0000-000000000001'))),
  'editor', 'edit link grants edit access');
select lives_ok(
  $$ select public.push_elements('10000000-0000-0000-0000-000000000001', jsonb_build_array(pg_temp.el('e3', 1, 1))) $$,
  'editor can push');
select is((select role from public.redeem_share_link((select token from tokens where id = '20000000-0000-0000-0000-000000000002'))),
  'editor', 'redeeming a view link never downgrades an editor');

-- ---------------------------------------------------------------- versions
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select isnt(public.create_named_version('10000000-0000-0000-0000-000000000001', 'v1'), null, 'named version saved');
select public.push_elements('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.el('e1', 10, 1, '{"isDeleted":true}'), pg_temp.el('e4', 1, 1), pg_temp.el('e2', 5, 1, '{"type":"text","text":"other words"}')));
select is((select search_text from public.scenes where id = '10000000-0000-0000-0000-000000000001'), 'other words', 'edited text replaces the old words');
select public.restore_snapshot((select id from public.scene_snapshots where label = 'v1'));
select is((select search_text from public.scenes where id = '10000000-0000-0000-0000-000000000001'), 'hello world', 'restore brings the search text back too');
select is((select is_deleted from public.scene_elements where element_id = 'e1'), false, 'restore brings back deleted element');
select is((select is_deleted from public.scene_elements where element_id = 'e4'), true, 'restore removes element added after version');
select ok((select version from public.scene_elements where element_id = 'e1') > 10, 'restored element outranks every client copy');

-- ---------------------------------------------------------------- trash + revoke
select public.trash_items(null, array['10000000-0000-0000-0000-000000000001'::uuid]);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.scene_elements), 0, 'members lose access while a board is in the trash');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.restore_items(null, array['10000000-0000-0000-0000-000000000001'::uuid]);
delete from public.share_links where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', true);
select is((select count(*)::int from public.scenes), 0, 'deleting a link removes the guests it admitted');

-- ---------------------------------------------------------------- folders
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.folders (id, name) values ('30000000-0000-0000-0000-000000000001', 'A');
insert into public.folders (id, name, parent_id) values ('30000000-0000-0000-0000-000000000002', 'B', '30000000-0000-0000-0000-000000000001');
select throws_ok(
  $$ update public.folders set parent_id = '30000000-0000-0000-0000-000000000002' where id = '30000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'folder cycles are rejected');

select * from finish();
rollback;
