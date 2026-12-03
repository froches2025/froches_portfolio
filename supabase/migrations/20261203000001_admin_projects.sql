-- Admin projects (slice 1b, step 8: FR-6.1 to FR-6.4). One rule and the
-- operations that must be atomic: moving, featuring, deleting a project and
-- saving its images each happen in one transaction.
--
-- Every function is SECURITY INVOKER, so row-level security and is_admin()
-- still decide what it can touch, and each one also refuses non-admins with
-- a clear error before doing anything. They run through the signed-in admin's
-- own client; no service key is involved.

-- A draft cannot sit on the home page. Unpublishing a featured project
-- therefore takes it off home first (set_project_featured(..., false)).
alter table public.projects
  add constraint projects_featured_needs_published
  check (not is_featured or is_published);

-- A new project without a position goes last.
create function private.set_project_sort_order()
returns trigger
language plpgsql
-- Definer so max() sees every row, not only those the caller's RLS shows.
security definer
set search_path = ''
as $$
begin
  if new.sort_order is null then
    perform pg_advisory_xact_lock(hashtext('public.projects.sort_order'));
    select coalesce(max(p.sort_order), 0) + 1 into new.sort_order
    from public.projects as p;
  end if;
  return new;
end;
$$;

create trigger projects_sort_order_default
  before insert on public.projects
  for each row execute function private.set_project_sort_order();

-- Swaps a project with its neighbour on the Projects page (FR-6.3). At the
-- top (moving up) or the bottom (moving down) nothing changes.
create function public.move_project(p_id uuid, p_up boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order integer;
  v_other uuid;
  v_other_order integer;
begin
  if not (select public.is_admin()) then
    raise exception 'Admin only' using errcode = '42501';
  end if;

  select p.sort_order into v_order
  from public.projects as p where p.id = p_id for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;

  if p_up then
    select p.id, p.sort_order into v_other, v_other_order
    from public.projects as p
    where p.sort_order < v_order
    order by p.sort_order desc limit 1 for update;
  else
    select p.id, p.sort_order into v_other, v_other_order
    from public.projects as p
    where p.sort_order > v_order
    order by p.sort_order asc limit 1 for update;
  end if;
  if v_other is null then
    return;
  end if;

  -- sort_order is unique but deferred, so the swap is checked at commit.
  update public.projects set sort_order = v_other_order where id = p_id;
  update public.projects set sort_order = v_order where id = v_other;
end;
$$;

-- The same for the order on home, among featured projects only.
create function public.move_featured_project(p_id uuid, p_up boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order integer;
  v_other uuid;
  v_other_order integer;
begin
  if not (select public.is_admin()) then
    raise exception 'Admin only' using errcode = '42501';
  end if;

  select p.featured_order into v_order
  from public.projects as p where p.id = p_id for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  if v_order is null then
    raise exception 'Project is not featured' using errcode = '22023';
  end if;

  if p_up then
    select p.id, p.featured_order into v_other, v_other_order
    from public.projects as p
    where p.is_featured and p.featured_order < v_order
    order by p.featured_order desc limit 1 for update;
  else
    select p.id, p.featured_order into v_other, v_other_order
    from public.projects as p
    where p.is_featured and p.featured_order > v_order
    order by p.featured_order asc limit 1 for update;
  end if;
  if v_other is null then
    return;
  end if;

  update public.projects set featured_order = v_other_order where id = p_id;
  update public.projects set featured_order = v_order where id = v_other;
end;
$$;

-- Puts a published project on home, last in the featured order, or takes it
-- off and closes the gap so the order stays 1..n (FR-1.2, FR-6.3).
create function public.set_project_featured(p_id uuid, p_featured boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_published boolean;
  v_order integer;
  v_next integer;
begin
  if not (select public.is_admin()) then
    raise exception 'Admin only' using errcode = '42501';
  end if;

  select p.is_published, p.featured_order into v_published, v_order
  from public.projects as p where p.id = p_id for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;

  if p_featured then
    if v_order is not null then
      return;
    end if;
    if not v_published then
      raise exception 'Only published projects can be featured'
        using errcode = 'check_violation';
    end if;
    -- The same lock as the featured-limit trigger, so two sessions cannot
    -- both take the last place.
    perform pg_advisory_xact_lock(hashtext('public.projects.is_featured'));
    select coalesce(max(p.featured_order), 0) + 1 into v_next
    from public.projects as p where p.is_featured;
    if v_next > 4 then
      raise exception 'At most 4 projects can be featured'
        using errcode = 'check_violation';
    end if;
    update public.projects
    set is_featured = true, featured_order = v_next
    where id = p_id;
  else
    if v_order is null then
      return;
    end if;
    update public.projects
    set is_featured = false, featured_order = null
    where id = p_id;
    update public.projects
    set featured_order = featured_order - 1
    where is_featured and featured_order > v_order;
  end if;
end;
$$;

-- Deletes a project and its image rows, closes the featured gap and returns
-- the image files' paths so the caller can remove them from Storage.
create function public.delete_project(p_id uuid)
returns text[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order integer;
  v_paths text[];
begin
  if not (select public.is_admin()) then
    raise exception 'Admin only' using errcode = '42501';
  end if;

  select p.featured_order into v_order
  from public.projects as p where p.id = p_id for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(i.storage_path order by i.sort_order), '{}')
  into v_paths
  from public.project_images as i where i.project_id = p_id;

  -- project_images rows go with it (on delete cascade).
  delete from public.projects where id = p_id;

  if v_order is not null then
    update public.projects
    set featured_order = featured_order - 1
    where is_featured and featured_order > v_order;
  end if;

  return v_paths;
end;
$$;

-- Saves a project's whole image list in one transaction (FR-6.2). Each item
-- is {id?, storage_path, alt, caption?, width, height}, in display order (the
-- first is the cover). Rows missing from the list are deleted, listed rows
-- are updated (a new storage_path means the file was replaced), items without
-- an id are inserted, and sort_order becomes 1..n. A new path must sit under
-- "<project id>/" and exist in the bucket, so only files actually uploaded
-- for this project can be referenced. Returns the paths no longer used
-- (deleted and replaced files) for the caller to remove from Storage.
create function public.save_project_images(p_project_id uuid, p_images jsonb)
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
    v_id := nullif(v_item.value ->> 'id', '')::uuid;
    if v_id is not null then
      update public.project_images set
        storage_path = v_item.value ->> 'storage_path',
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
        v_item.value ->> 'storage_path',
        v_item.value ->> 'alt',
        nullif(btrim(coalesce(v_item.value ->> 'caption', '')), ''),
        (v_item.value ->> 'width')::integer,
        (v_item.value ->> 'height')::integer,
        v_item.ordinality
      );
    end if;
  end loop;

  return v_unused;
end;
$$;

-- Only signed-in users may call these; the admin check inside does the rest.
-- Supabase grants new functions to anon by default, so revoke it explicitly.
revoke execute on function public.move_project(uuid, boolean) from public, anon;
revoke execute on function public.move_featured_project(uuid, boolean) from public, anon;
revoke execute on function public.set_project_featured(uuid, boolean) from public, anon;
revoke execute on function public.delete_project(uuid) from public, anon;
revoke execute on function public.save_project_images(uuid, jsonb) from public, anon;
grant execute on function public.move_project(uuid, boolean) to authenticated;
grant execute on function public.move_featured_project(uuid, boolean) to authenticated;
grant execute on function public.set_project_featured(uuid, boolean) to authenticated;
grant execute on function public.delete_project(uuid) to authenticated;
grant execute on function public.save_project_images(uuid, jsonb) to authenticated;
