begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@pages.local', false),
  ('00000000-0000-0000-0000-0000000000b1', 'board-editor@pages.local', false),
  ('00000000-0000-0000-0000-0000000000c1', 'page-viewer@pages.local', false),
  ('00000000-0000-0000-0000-0000000000d1', 'stranger@pages.local', false);

create or replace function pg_temp.as_user(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
end $$;

-- An existing board (as before pages existed) is a canvas page.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.scenes (id, name) values ('30000000-0000-0000-0000-000000000001', 'Board');
select is((select kind || '/' || title from public.scenes where id = '30000000-0000-0000-0000-000000000001'), 'canvas/Canvas', 'a board is its own first canvas page');

select lives_ok($$ select public.create_page('30000000-0000-0000-0000-000000000001', 'doc', 'Notes', null, null, '30000000-0000-0000-0000-000000000002') $$, 'owner adds a document page');
select lives_ok($$ select public.create_page('30000000-0000-0000-0000-000000000001', 'canvas', 'Sketch', '30000000-0000-0000-0000-000000000002', null, '30000000-0000-0000-0000-000000000003') $$, 'owner adds a nested canvas page');
select is((select owner_id from public.scenes where id = '30000000-0000-0000-0000-000000000003'), '00000000-0000-0000-0000-0000000000a1'::uuid, 'pages belong to the board owner');
select is((select public.scene_role('30000000-0000-0000-0000-000000000003')), 'owner', 'owner owns every page');
select is((public.push_elements('30000000-0000-0000-0000-000000000003', '[{"id":"p1","type":"rectangle","version":1,"versionNonce":1}]') ->> 'seq')::int, 1, 'a canvas page syncs elements on its own');
select throws_ok($$ select public.update_page('30000000-0000-0000-0000-000000000002', null, '30000000-0000-0000-0000-000000000003', null, true) $$, '23514', null, 'a page cannot move inside its own child');

-- Documents keep their content as a log of updates.
select is(public.push_doc_update('30000000-0000-0000-0000-000000000002', 'AQE=', 'hello'), 1::bigint, 'a document update gets the next seq');
select throws_ok($$ select public.push_doc_update('30000000-0000-0000-0000-000000000002', 'not base64!') $$, '22023', null, 'malformed updates are refused');

-- Sharing the whole board, and sharing one page.
insert into public.share_links (id, scene_id, role, token) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'editor', 'tok-board'),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 'viewer', 'tok-page');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$ select public.redeem_share_link('tok-board') $$, 'board link redeemed');
select is((select public.scene_role('30000000-0000-0000-0000-000000000003')), 'editor', 'a board editor edits every page');
select lives_ok($$ select public.create_page('30000000-0000-0000-0000-000000000001', 'canvas', 'From editor', null, null, '30000000-0000-0000-0000-000000000004') $$, 'a board editor adds pages');
select lives_ok($$ select public.create_page('30000000-0000-0000-0000-000000000001', 'canvas', 'Sketch in notes', null, null, '30000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000002') $$, 'a drawing can belong to a document');
select lives_ok($$ select public.trash_page('30000000-0000-0000-0000-000000000002') $$, 'a board editor trashes a page');
select is((select count(*)::int from public.scenes where deleted_at is not null), 3, 'nested pages and its drawings go to the trash with it');
select lives_ok($$ select public.restore_page('30000000-0000-0000-0000-000000000002') $$, 'and restores it');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select lives_ok($$ select public.redeem_share_link('tok-page') $$, 'page link redeemed');
select is((select public.scene_role('30000000-0000-0000-0000-000000000002')), 'viewer', 'a page link gives that page');
select is((select public.scene_role('30000000-0000-0000-0000-000000000001')), null, 'but not the board');
select is((select public.scene_role('30000000-0000-0000-0000-000000000005')), 'viewer', 'and the drawings inside it');
select is((select count(*)::int from public.scenes), 2, 'and nothing else is visible');
select throws_ok($$ select public.create_page('30000000-0000-0000-0000-000000000001', 'doc') $$, '42501', null, 'viewers cannot add pages');

select throws_ok($$ select public.push_doc_update('30000000-0000-0000-0000-000000000002', 'AAA=') $$, '42501', null, 'viewers cannot write documents');
select is((select count(*)::int from public.doc_updates), 1, 'but read them');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$ select public.push_doc_update('30000000-0000-0000-0000-000000000002', 'AAA=') $$, '42501', null, 'strangers cannot write documents');
select is((select count(*)::int from public.scenes), 0, 'strangers see no pages');

-- Duplicating a board copies its pages and their nesting.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table dup as select (public.duplicate_scene('30000000-0000-0000-0000-000000000001') ->> 'id')::uuid as id;
select is((select count(*)::int from public.scenes s, dup where s.board_id = dup.id and s.parent_page_id is not null), 1, 'duplicate keeps nested pages');
select is((select count(*)::int from public.scene_elements e join public.scenes s on s.id = e.scene_id, dup where s.board_id = dup.id), 1, 'and their drawings');

select * from finish();
rollback;
