-- Fix for project images deleted by a second save (found in production,
-- 5 Dec 2026). The images screen sent already-saved images again without
-- their ids; save_project_images then deleted those rows, inserted the same
-- paths again and returned the paths as "no longer used", so the server
-- action removed the files that the new rows pointed at.
--
-- Now:
-- - an item without an id whose path already belongs to an image of this
--   project updates that row instead of replacing it;
-- - a path the saved list still uses is never returned as unused.
-- The signature, grants and other behaviour are unchanged.

create or replace function public.save_project_images(p_project_id uuid, p_images jsonb)
returns text[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item record;
  v_id uuid;
  v_path text;
  v_old_path text;
  v_kept uuid[] := '{}';
  v_final text[] := '{}';
  v_unused text[] := '{}';
  v_prefix text := p_project_id::text || '/';
begin
  if not (select public.is_admin()) then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  perform 1 from public.projects as p where p.id = p_project_id for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_images) is distinct from 'array' then
    raise exception 'Images must be a list' using errcode = '22023';
  end if;

  -- Check every item before changing anything.
  for v_item in select value from jsonb_array_elements(p_images) loop
    v_path := v_item.value ->> 'storage_path';
    v_id := nullif(v_item.value ->> 'id', '')::uuid;
    if v_path is null or left(v_path, length(v_prefix)) <> v_prefix then
      raise exception 'Image file is not under this project' using errcode = '22023';
    end if;
    -- An item sent again without its id is the row that already has its path.
    if v_id is null then
      select i.id into v_id
      from public.project_images as i
      where i.project_id = p_project_id and i.storage_path = v_path;
    end if;
    v_old_path := null;
    if v_id is not null then
      select i.storage_path into v_old_path
      from public.project_images as i
      where i.id = v_id and i.project_id = p_project_id;
      if not found then
        raise exception 'Image is not part of this project' using errcode = '22023';
      end if;
      v_kept := v_kept || v_id;
    end if;
    if v_old_path is distinct from v_path then
      if not exists (
        select 1 from storage.objects as o
        where o.bucket_id = 'project-images' and o.name = v_path
      ) then
        raise exception 'Image file was not uploaded' using errcode = '22023';
      end if;
      if v_old_path is not null then
        v_unused := v_unused || v_old_path;
      end if;
    end if;
    v_final := v_final || v_path;
  end loop;

  select v_unused || coalesce(array_agg(i.storage_path), '{}')
  into v_unused
  from public.project_images as i
  where i.project_id = p_project_id and not (i.id = any (v_kept));

  delete from public.project_images as i
  where i.project_id = p_project_id and not (i.id = any (v_kept));

  -- sort_order is unique per project but deferred, so it can be rewritten freely.
  for v_item in
    select value, ordinality from jsonb_array_elements(p_images) with ordinality
  loop
    v_path := v_item.value ->> 'storage_path';
    v_id := nullif(v_item.value ->> 'id', '')::uuid;
    if v_id is null then
      select i.id into v_id
      from public.project_images as i
      where i.project_id = p_project_id and i.storage_path = v_path;
    end if;
    if v_id is not null then
      update public.project_images set
        storage_path = v_path,
        alt = v_item.value ->> 'alt',
        caption = nullif(btrim(coalesce(v_item.value ->> 'caption', '')), ''),
        width = (v_item.value ->> 'width')::integer,
        height = (v_item.value ->> 'height')::integer,
        sort_order = v_item.ordinality
      where id = v_id;
    else
      insert into public.project_images
        (project_id, storage_path, alt, caption, width, height, sort_order)
      values (
        p_project_id,
        v_path,
        v_item.value ->> 'alt',
        nullif(btrim(coalesce(v_item.value ->> 'caption', '')), ''),
        (v_item.value ->> 'width')::integer,
        (v_item.value ->> 'height')::integer,
        v_item.ordinality
      );
    end if;
  end loop;

  -- Never hand back a file the saved list still uses.
  return coalesce(
    array(
      select distinct u.path from unnest(v_unused) as u(path)
      where not (u.path = any (v_final))
    ),
    '{}'
  );
end;
$$;

-- Repair (decided with Favour, 5 Dec 2026): image rows whose file is gone
-- from Storage cannot be shown, and the files cannot be recovered. Remove
-- them so the gallery is clean; the images are uploaded again in the admin.
delete from public.project_images as i
where not exists (
  select 1 from storage.objects as o
  where o.bucket_id = 'project-images' and o.name = i.storage_path
);
