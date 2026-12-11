-- Admin project operations (step 8: FR-6.1 to FR-6.4). Each function works
-- for Favour, refuses a signed-in non-admin, and cannot even be called by a
-- visitor; moves, featuring, deletes and image saves are atomic and keep the
-- orders gap-free. Seed: aidready, lifetrack, campusnav, froches-pepper-sauce
-- are published and featured 1 to 4, in sort_order 1 to 4.
begin;
select plan(44);

-- Setup as the database owner: two drafts and image files in the bucket.
insert into public.projects (slug, title, tagline, one_liner, year, status)
values
  ('test-draft-a', 'Draft A', 'Tagline.', 'One-liner.', 2026, 'live'),
  ('test-draft-b', 'Draft B', 'Tagline.', 'One-liner.', 2026, 'live');

create temporary table ids as
select slug, id from public.projects;
grant select on ids to authenticated, anon;

insert into storage.objects (bucket_id, name)
select 'project-images', (select id from ids where slug = 'test-draft-a')::text || '/' || f
from unnest(array['one.png', 'two.png', 'three.png', 'four.png']) as f;
insert into storage.objects (bucket_id, name)
values ('project-images', (select id from ids where slug = 'test-draft-b')::text || '/other.png');

-- The new rule and the sort-order default.
select is(
  (select sort_order from public.projects where slug = 'test-draft-a'), 5,
  'a new project without a position goes last'
);
select is(
  (select sort_order from public.projects where slug = 'test-draft-b'), 6,
  'the next new project goes after it'
);

-- Visitors cannot call any of them.
select tests.become_anon();
select throws_ok($$select public.move_project((select id from ids where slug = 'aidready'), false)$$,
  '42501', null, 'a visitor cannot call move_project');
select throws_ok($$select public.move_featured_project((select id from ids where slug = 'aidready'), false)$$,
  '42501', null, 'a visitor cannot call move_featured_project');
select throws_ok($$select public.set_project_featured((select id from ids where slug = 'aidready'), false)$$,
  '42501', null, 'a visitor cannot call set_project_featured');
select throws_ok($$select public.delete_project((select id from ids where slug = 'aidready'))$$,
  '42501', null, 'a visitor cannot call delete_project');
select throws_ok($$select public.save_project_images((select id from ids where slug = 'aidready'), '[]')$$,
  '42501', null, 'a visitor cannot call save_project_images');
reset role;

-- A signed-in non-admin is refused before anything changes.
select tests.authenticate_as(tests.create_user('1'));
select throws_ok($$select public.move_project((select id from ids where slug = 'aidready'), false)$$,
  '42501', 'Admin only', 'a non-admin cannot move projects');
select throws_ok($$select public.move_featured_project((select id from ids where slug = 'aidready'), false)$$,
  '42501', 'Admin only', 'a non-admin cannot move featured projects');
select throws_ok($$select public.set_project_featured((select id from ids where slug = 'aidready'), false)$$,
  '42501', 'Admin only', 'a non-admin cannot change featured');
select throws_ok($$select public.delete_project((select id from ids where slug = 'aidready'))$$,
  '42501', 'Admin only', 'a non-admin cannot delete projects');
select throws_ok($$select public.save_project_images((select id from ids where slug = 'aidready'), '[]')$$,
  '42501', 'Admin only', 'a non-admin cannot save images');
reset role;
select is(
  (select array_agg(slug order by sort_order) from public.projects where slug not like 'test-%'),
  array['aidready', 'lifetrack', 'campusnav', 'froches-pepper-sauce'],
  'nothing moved for the non-admin'
);

-- Favour.
select tests.authenticate_as(tests.create_user('239020475'));

-- move_project
select lives_ok($$select public.move_project((select id from ids where slug = 'lifetrack'), true)$$,
  'the admin moves a project up');
select is(
  (select array_agg(slug order by sort_order) from public.projects where sort_order <= 4),
  array['lifetrack', 'aidready', 'campusnav', 'froches-pepper-sauce'],
  'moving up swaps it with the project above'
);
select lives_ok($$select public.move_project((select id from ids where slug = 'lifetrack'), true)$$,
  'moving the top project up is allowed');
select is(
  (select sort_order from public.projects where slug = 'lifetrack'), 1,
  'and changes nothing'
);
select lives_ok($$select public.move_project((select id from ids where slug = 'test-draft-b'), false)$$,
  'moving the bottom project down changes nothing');
select is(
  (select sort_order from public.projects where slug = 'test-draft-b'), 6,
  'the bottom project stays last'
);
select public.move_project((select id from ids where slug = 'lifetrack'), false);
select throws_ok($$select public.move_project(gen_random_uuid(), true)$$,
  'P0002', 'Project not found', 'moving an unknown project is an error');

-- move_featured_project
select lives_ok($$select public.move_featured_project((select id from ids where slug = 'froches-pepper-sauce'), true)$$,
  'the admin moves a featured project up');
select is(
  (select array_agg(slug order by featured_order) from public.projects where is_featured),
  array['aidready', 'lifetrack', 'froches-pepper-sauce', 'campusnav'],
  'it swaps with the featured project above'
);
select throws_ok($$select public.move_featured_project((select id from ids where slug = 'test-draft-a'), true)$$,
  '22023', 'Project is not featured', 'a project that is not featured has no featured position');

-- set_project_featured
select throws_ok($$select public.set_project_featured((select id from ids where slug = 'test-draft-a'), true)$$,
  '23514', 'Only published projects can be featured', 'a draft cannot be featured');
update public.projects set is_published = true where slug = 'test-draft-a';
select throws_ok($$select public.set_project_featured((select id from ids where slug = 'test-draft-a'), true)$$,
  '23514', 'At most 4 projects can be featured', 'a 5th featured project is refused');
select lives_ok($$select public.set_project_featured((select id from ids where slug = 'lifetrack'), false)$$,
  'the admin takes a project off home');
select is(
  (select array_agg(slug || ':' || featured_order order by featured_order) from public.projects where is_featured),
  array['aidready:1', 'froches-pepper-sauce:2', 'campusnav:3'],
  'the featured order closes the gap'
);
-- With a place free, only the new rule stops a draft (the 4-limit trigger
-- would otherwise refuse first and hide it).
select throws_ok(
  $$update public.projects set is_featured = true, featured_order = 4
    where slug = 'test-draft-b'$$,
  '23514',
  'new row for relation "projects" violates check constraint "projects_featured_needs_published"',
  'a draft cannot be featured, even directly (constraint)'
);
select lives_ok($$select public.set_project_featured((select id from ids where slug = 'test-draft-a'), true)$$,
  'a published project can then be featured');
select is(
  (select featured_order from public.projects where slug = 'test-draft-a'), 4,
  'it goes last on home'
);
select lives_ok($$select public.set_project_featured((select id from ids where slug = 'test-draft-a'), true)$$,
  'featuring it again changes nothing');

-- save_project_images
select is(
  public.save_project_images(
    (select id from ids where slug = 'test-draft-a'),
    jsonb_build_array(
      jsonb_build_object('storage_path', (select id from ids where slug = 'test-draft-a')::text || '/one.png',
        'alt', 'First', 'caption', '  ', 'width', 800, 'height', 600),
      jsonb_build_object('storage_path', (select id from ids where slug = 'test-draft-a')::text || '/two.png',
        'alt', 'Second', 'caption', 'A caption', 'width', 400, 'height', 300)
    )
  ),
  '{}'::text[],
  'saving two new images frees no files'
);
select results_eq(
  $$select alt, caption, sort_order from public.project_images
    where project_id = (select id from ids where slug = 'test-draft-a') order by sort_order$$,
  $$values ('First'::text, null::text, 1), ('Second'::text, 'A caption'::text, 2)$$,
  'the images are stored in order, and a blank caption is null'
);
-- The freed files are a set: the function returns them in hash order, which
-- depends on the random project id, so they are sorted before comparing
-- (failed on main 11 Dec 2026 when the order came out the other way).
select is(
  (select array_agg(path order by path) from unnest(public.save_project_images(
    (select id from ids where slug = 'test-draft-a'),
    jsonb_build_array(
      jsonb_build_object(
        'id', (select id from public.project_images where alt = 'Second'),
        'storage_path', (select id from ids where slug = 'test-draft-a')::text || '/three.png',
        'alt', 'Second, replaced', 'width', 1200, 'height', 900),
      jsonb_build_object('storage_path', (select id from ids where slug = 'test-draft-a')::text || '/four.png',
        'alt', 'Fourth', 'width', 10, 'height', 10)
    )
  )) as path),
  array[
    (select id from ids where slug = 'test-draft-a')::text || '/one.png',
    (select id from ids where slug = 'test-draft-a')::text || '/two.png'
  ],
  'replacing one image and dropping another returns both old files'
);
select results_eq(
  $$select alt, storage_path like '%/three.png', width, sort_order from public.project_images
    where project_id = (select id from ids where slug = 'test-draft-a') order by sort_order$$,
  $$values ('Second, replaced'::text, true, 1200, 1), ('Fourth'::text, false, 10, 2)$$,
  'the replaced image moved to the cover, the new one follows'
);
select throws_ok(
  format($$select public.save_project_images(%L, %L)$$,
    (select id from ids where slug = 'test-draft-a'),
    jsonb_build_array(jsonb_build_object('storage_path',
      (select id from ids where slug = 'test-draft-b')::text || '/other.png',
      'alt', 'X', 'width', 1, 'height', 1))),
  '22023', 'Image file is not under this project', 'another project''s file is refused'
);
select throws_ok(
  format($$select public.save_project_images(%L, %L)$$,
    (select id from ids where slug = 'test-draft-a'),
    jsonb_build_array(jsonb_build_object('storage_path',
      (select id from ids where slug = 'test-draft-a')::text || '/never-uploaded.png',
      'alt', 'X', 'width', 1, 'height', 1))),
  '22023', 'Image file was not uploaded', 'a file that was never uploaded is refused'
);
select throws_ok(
  format($$select public.save_project_images(%L, %L)$$,
    (select id from ids where slug = 'test-draft-a'),
    jsonb_build_array(jsonb_build_object('storage_path',
      (select id from ids where slug = 'test-draft-a')::text || '/one.png',
      'alt', '', 'width', 1, 'height', 1))),
  '23514', null, 'an image without alt text is refused by the table'
);
select is(
  (select count(*)::integer from public.project_images
   where project_id = (select id from ids where slug = 'test-draft-a')),
  2,
  'a refused save changes nothing'
);

-- delete_project
select is(
  (select array_length(public.delete_project((select id from ids where slug = 'test-draft-a')), 1)),
  2,
  'deleting a project returns its two image files'
);
select is_empty(
  $$select 1 from public.projects where slug = 'test-draft-a'$$,
  'the project is gone'
);
select is_empty(
  $$select 1 from public.project_images where project_id = (select id from ids where slug = 'test-draft-a')$$,
  'its image rows are gone'
);
select lives_ok($$select public.delete_project((select id from ids where slug = 'aidready'))$$,
  'deleting the first featured project works');
select is(
  (select array_agg(slug || ':' || featured_order order by featured_order) from public.projects where is_featured),
  array['froches-pepper-sauce:1', 'campusnav:2'],
  'the featured order closes the gap after a delete'
);

select * from finish();
rollback;
