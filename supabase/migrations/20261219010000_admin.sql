-- Online admin: edit character stats and sprites without rebuilding the game.
--
-- Run this BEFORE deploying the code that reads the new columns.
-- Safe to run again: every statement is idempotent.
--
-- After running it, make your own account an admin (Authentication → Users → Add user,
-- tick "Auto Confirm User"), then:
--   insert into private.admins (user_id) select id from auth.users where email = 'you@example.com';
--   select * from private.admins;   -- must show exactly 1 row
begin;

-- ---------------------------------------------------------------- admins
-- In the private schema, so it is not reachable through the Data API.
create table if not exists private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
-- No policies: nobody reads it through the API; is_admin() (security definer) still can.
alter table private.admins enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.admins a where a.user_id = (select auth.uid()));
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------- editable character data
-- NULL means "use the value in the game code". Limits match src/game/data/character-overrides.ts.
alter table public.characters
  add column if not exists hp integer check (hp between 1 and 99999),
  add column if not exists atk integer check (atk between 0 and 9999),
  add column if not exists def integer check (def between 0 and 9999),
  add column if not exists spd integer check (spd between 1 and 999),
  add column if not exists sprite_path text;

-- Stats: all four numbers, or all four NULL ("back to default").
create or replace function public.admin_update_character_stats(
  p_id text, p_hp integer, p_atk integer, p_def integer, p_spd integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  if not ((p_hp is null and p_atk is null and p_def is null and p_spd is null)
       or (p_hp is not null and p_atk is not null and p_def is not null and p_spd is not null)) then
    raise exception 'give all four stats, or none' using errcode = '22023';
  end if;
  -- Range checks are done by the column CHECK constraints.
  update public.characters c
     set hp = p_hp, atk = p_atk, def = p_def, spd = p_spd
   where c.id = p_id;
  if not found then
    raise exception 'character not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Sprite: the file must already be uploaded to the character-sprites bucket as <id>/<number>.png.
create or replace function public.admin_set_character_sprite(p_id text, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  if p_path is not null then
    if p_path !~ ('^' || p_id || '/[0-9]+\.png$') then
      raise exception 'bad sprite path' using errcode = '22023';
    end if;
    if not exists (
      select 1 from storage.objects o where o.bucket_id = 'character-sprites' and o.name = p_path
    ) then
      raise exception 'sprite file not uploaded' using errcode = 'P0002';
    end if;
  end if;
  update public.characters c set sprite_path = p_path where c.id = p_id;
  if not found then
    raise exception 'character not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.admin_update_character_stats(text, integer, integer, integer, integer) from public, anon;
revoke execute on function public.admin_set_character_sprite(text, text) from public, anon;
grant execute on function public.admin_update_character_stats(text, integer, integer, integer, integer) to authenticated;
grant execute on function public.admin_set_character_sprite(text, text) to authenticated;

-- ---------------------------------------------------------------- sprite storage
-- Public bucket: anyone can view the images. Only admins can upload (each upload is a new file name,
-- so no upsert / update policy is needed and the CDN never serves an old picture).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('character-sprites', 'character-sprites', true, 5242880, array['image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "admin upload character sprites" on storage.objects;
create policy "admin upload character sprites" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'character-sprites'
    and (select public.is_admin())
    and (storage.foldername(name))[1] in (select c.id from public.characters c)
  );

-- ---------------------------------------------------------------- starting gems
-- The live database still gave 1600; the game now starts players with 2000.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, gems) values (new.id, 2000);
  insert into public.user_characters (user_id, character_id) values (new.id, 'sasuke');
  return new;
end;
$$;

commit;
