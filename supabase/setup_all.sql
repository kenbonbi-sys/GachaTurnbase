-- =============================================================================
-- Turnbase: ALL-IN-ONE database setup (run once in Supabase → SQL Editor).
--
-- Combines, in order:
--   1. migrations/20261219000000_init.sql        (game schema, RLS, gacha + stage RPCs)
--   2. migrations/20261219010000_admin.sql       (admins, editable character stats/sprites)
--   3. migrations/20261219020000_lobby.sql       (lobby art library + bucket)
--   4. migrations/20261219030000_battle_art.sql  (stage backgrounds in the art library)
--   5. seed.sql                                  (starting catalog: characters, banner, stages)
--   6. migrations/20261220000000_character_catalog.sql (admin-made characters, R/SR/SSR/UR, banner odds)
--
-- Safe to run on a NEW project or on one where some of the files above already ran:
-- every statement is idempotent (if not exists / drop … if exists / create or replace /
-- on conflict). Nothing is deleted and existing player data is kept.
-- It runs as ONE transaction: if any statement fails, nothing is applied.
--
-- The individual files in migrations/ stay the source of truth for `supabase db push`;
-- keep this file in sync when one of them changes.
--
-- After running it, make your account an admin (once):
--   insert into private.admins (user_id)
--   select id from auth.users where email = 'you@example.com'
--   on conflict do nothing;
-- =============================================================================

begin;

-- =============================================================================
-- 1. init: game schema
-- Players sign in anonymously (Supabase anonymous auth). Clients can READ their own rows;
-- every write that touches currency or inventory goes through SECURITY DEFINER functions
-- so the client can never grant itself gems or characters.
-- =============================================================================

create schema if not exists private;

-- ---------------------------------------------------------------- catalog
create table if not exists public.characters (
  id text primary key,
  name text not null,
  rarity text not null check (rarity in ('SR', 'SSR'))
);

create table if not exists public.banners (
  id text primary key,
  name text not null,
  cost_per_pull integer not null check (cost_per_pull > 0),
  ssr_rate numeric(5, 4) not null check (ssr_rate > 0 and ssr_rate <= 1),
  hard_pity integer not null check (hard_pity > 0),
  is_active boolean not null default true
);

create table if not exists public.banner_pool (
  banner_id text not null references public.banners (id) on delete cascade,
  character_id text not null references public.characters (id) on delete cascade,
  weight integer not null default 1 check (weight > 0),
  primary key (banner_id, character_id)
);
create index if not exists banner_pool_character_id_idx on public.banner_pool (character_id);

create table if not exists public.stages (
  id text primary key,
  name text not null,
  sort_order integer not null,
  first_clear_gems integer not null check (first_clear_gems >= 0)
);

-- ---------------------------------------------------------------- player data
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Shinobi',
  gems integer not null default 0 check (gems >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.user_characters (
  user_id uuid not null references auth.users (id) on delete cascade,
  character_id text not null references public.characters (id),
  level integer not null default 1 check (level between 1 and 100),
  dupes integer not null default 0 check (dupes >= 0),
  obtained_at timestamptz not null default now(),
  primary key (user_id, character_id)
);
create index if not exists user_characters_character_id_idx on public.user_characters (character_id);

create table if not exists public.gacha_pity (
  user_id uuid not null references auth.users (id) on delete cascade,
  banner_id text not null references public.banners (id) on delete cascade,
  pulls_since_ssr integer not null default 0 check (pulls_since_ssr >= 0),
  primary key (user_id, banner_id)
);
create index if not exists gacha_pity_banner_id_idx on public.gacha_pity (banner_id);

create table if not exists public.gacha_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  banner_id text not null references public.banners (id),
  character_id text not null references public.characters (id),
  rarity text not null,
  pulled_at timestamptz not null default now()
);
create index if not exists gacha_history_user_pulled_idx on public.gacha_history (user_id, pulled_at desc);
create index if not exists gacha_history_banner_id_idx on public.gacha_history (banner_id);
create index if not exists gacha_history_character_id_idx on public.gacha_history (character_id);

create table if not exists public.stage_clears (
  user_id uuid not null references auth.users (id) on delete cascade,
  stage_id text not null references public.stages (id),
  cleared_at timestamptz not null default now(),
  primary key (user_id, stage_id)
);
create index if not exists stage_clears_stage_id_idx on public.stage_clears (stage_id);

-- ---------------------------------------------------------------- RLS
alter table public.characters enable row level security;
alter table public.banners enable row level security;
alter table public.banner_pool enable row level security;
alter table public.stages enable row level security;
alter table public.profiles enable row level security;
alter table public.user_characters enable row level security;
alter table public.gacha_pity enable row level security;
alter table public.gacha_history enable row level security;
alter table public.stage_clears enable row level security;

drop policy if exists "catalog is readable" on public.characters;
create policy "catalog is readable" on public.characters for select to anon, authenticated using (true);
drop policy if exists "catalog is readable" on public.banners;
create policy "catalog is readable" on public.banners for select to anon, authenticated using (true);
drop policy if exists "catalog is readable" on public.banner_pool;
create policy "catalog is readable" on public.banner_pool for select to anon, authenticated using (true);
drop policy if exists "catalog is readable" on public.stages;
create policy "catalog is readable" on public.stages for select to anon, authenticated using (true);

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "read own characters" on public.user_characters;
create policy "read own characters" on public.user_characters
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "read own pity" on public.gacha_pity;
create policy "read own pity" on public.gacha_pity
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "read own history" on public.gacha_history;
create policy "read own history" on public.gacha_history
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "read own clears" on public.stage_clears;
create policy "read own clears" on public.stage_clears
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- new player bootstrap
-- Every new auth user (anonymous included) gets a profile, starter gems and a starter character.
-- (Final version: the admin migration below re-creates it with the same body.)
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------- gacha
-- Atomically spends gems and rolls p_count times. Returns one row per pull.
create or replace function public.pull_gacha(p_banner_id text, p_count integer)
returns table (character_id text, rarity text, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_banner public.banners%rowtype;
  v_pity integer;
  v_rarity text;
  v_char text;
  v_inserted boolean;
  i integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_count not in (1, 10) then
    raise exception 'p_count must be 1 or 10' using errcode = '22023';
  end if;

  select * into v_banner from public.banners b where b.id = p_banner_id and b.is_active;
  if not found then
    raise exception 'banner not found' using errcode = 'P0002';
  end if;

  -- Lock the profile row and spend gems; the CHECK (gems >= 0) also guards this.
  update public.profiles p
     set gems = p.gems - v_banner.cost_per_pull * p_count
   where p.id = v_uid and p.gems >= v_banner.cost_per_pull * p_count;
  if not found then
    raise exception 'not enough gems' using errcode = 'P0001';
  end if;

  insert into public.gacha_pity (user_id, banner_id) values (v_uid, p_banner_id)
  on conflict do nothing;
  select gp.pulls_since_ssr into v_pity
    from public.gacha_pity gp
   where gp.user_id = v_uid and gp.banner_id = p_banner_id
   for update;

  for i in 1..p_count loop
    if v_pity + 1 >= v_banner.hard_pity or random() < v_banner.ssr_rate then
      v_rarity := 'SSR';
      v_pity := 0;
    else
      v_rarity := 'SR';
      v_pity := v_pity + 1;
    end if;

    -- Weighted pick inside the rarity tier.
    select bp.character_id into v_char
      from public.banner_pool bp
      join public.characters c on c.id = bp.character_id
     where bp.banner_id = p_banner_id and c.rarity = v_rarity
     order by -ln(1.0 - random()) / bp.weight
     limit 1;

    insert into public.user_characters (user_id, character_id) values (v_uid, v_char)
    on conflict (user_id, character_id)
      do update set dupes = public.user_characters.dupes + 1
    returning (xmax = 0) into v_inserted;

    insert into public.gacha_history (user_id, banner_id, character_id, rarity)
    values (v_uid, p_banner_id, v_char, v_rarity);

    character_id := v_char;
    rarity := v_rarity;
    is_new := v_inserted;
    return next;
  end loop;

  update public.gacha_pity gp set pulls_since_ssr = v_pity
   where gp.user_id = v_uid and gp.banner_id = p_banner_id;
end;
$$;

-- ---------------------------------------------------------------- stage rewards
-- Grants first-clear gems once per stage. Returns the gems granted (0 if already cleared).
-- MVP note: battles run on the client, so a victory is trusted. The engine is deterministic
-- (seeded), so a later version can replay the battle server-side before granting rewards.
create or replace function public.claim_stage_clear(p_stage_id text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_reward integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select s.first_clear_gems into v_reward from public.stages s where s.id = p_stage_id;
  if not found then
    raise exception 'stage not found' using errcode = 'P0002';
  end if;

  insert into public.stage_clears (user_id, stage_id) values (v_uid, p_stage_id)
  on conflict do nothing;
  if not found then
    return 0;
  end if;

  update public.profiles set gems = gems + v_reward where id = v_uid;
  return v_reward;
end;
$$;

revoke execute on function public.pull_gacha(text, integer) from public, anon;
revoke execute on function public.claim_stage_clear(text) from public, anon;
grant execute on function public.pull_gacha(text, integer) to authenticated;
grant execute on function public.claim_stage_clear(text) to authenticated;

-- =============================================================================
-- 2. admin: edit character stats and sprites without rebuilding the game
-- =============================================================================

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

-- Starting gems: the game starts players with 2000 (same body as in section 1).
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

-- =============================================================================
-- 3. lobby: art library for the Home lobby (needs is_admin() from section 2).
-- A slot with no active row uses the built-in art.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lobby-assets', 'lobby-assets', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The slot list already includes the stage backgrounds from section 4 (forest … palace),
-- so a fresh table needs no second step. Section 4 still fixes up tables created earlier.
create table if not exists public.lobby_assets (
  path text primary key,
  slot text not null constraint lobby_assets_slot_check check (slot in (
    'background','battle','event','shop','login','mail','admin','team','summon','adventure',
    'sword','gem','star','speaker','chapter','lock','plus','alert','arrow',
    'forest','hideout','valley','palace'
  )),
  name text not null check (length(name) between 1 and 100),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  check (path ~ ('^' || slot || '/[a-f0-9-]{36}\.(png|jpg|webp)$'))
);
create unique index if not exists lobby_one_active on public.lobby_assets(slot) where active;
alter table public.lobby_assets enable row level security;
revoke all on public.lobby_assets from public, anon, authenticated;
grant select on public.lobby_assets to anon, authenticated;
grant insert (path, slot, name), delete on public.lobby_assets to authenticated;

drop policy if exists "published lobby assets" on public.lobby_assets;
create policy "published lobby assets" on public.lobby_assets for select to anon, authenticated using (active);
drop policy if exists "admin lobby library" on public.lobby_assets;
create policy "admin lobby library" on public.lobby_assets for select to authenticated using ((select public.is_admin()));
drop policy if exists "admin register lobby" on public.lobby_assets;
create policy "admin register lobby" on public.lobby_assets for insert to authenticated
  with check ((select public.is_admin()) and not active and exists (
    select 1 from storage.objects o where o.bucket_id = 'lobby-assets' and o.name = lobby_assets.path
  ));
drop policy if exists "admin remove lobby" on public.lobby_assets;
create policy "admin remove lobby" on public.lobby_assets for delete to authenticated
  using ((select public.is_admin()) and not active);

drop policy if exists "admin read lobby files" on storage.objects;
create policy "admin read lobby files" on storage.objects for select to authenticated
  using (bucket_id = 'lobby-assets' and (select public.is_admin()));
drop policy if exists "admin upload lobby files" on storage.objects;
create policy "admin upload lobby files" on storage.objects for insert to authenticated
  with check (bucket_id = 'lobby-assets' and (select public.is_admin())
    and name ~ '^[a-z]+/[a-f0-9-]{36}\.(png|jpg|webp)$');
drop policy if exists "admin remove lobby files" on storage.objects;
create policy "admin remove lobby files" on storage.objects for delete to authenticated
  using (bucket_id = 'lobby-assets' and (select public.is_admin())
    and not exists (select 1 from public.lobby_assets a where a.path = objects.name));

create or replace function public.admin_activate_lobby_asset(p_slot text, p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  -- Serialize switches, including when there is no previous selection.
  perform pg_advisory_xact_lock(12803, hashtext(p_slot));
  update public.lobby_assets set active = false where slot = p_slot and active;
  if p_path is not null then
    update public.lobby_assets set active = true where slot = p_slot and path = p_path;
    if not found then raise exception 'Không tìm thấy ảnh trong thư viện.'; end if;
  end if;
end;
$$;
revoke execute on function public.admin_activate_lobby_asset(text, text) from public, anon;
grant execute on function public.admin_activate_lobby_asset(text, text) to authenticated;

-- =============================================================================
-- 4. battle_art: stage backgrounds (forest, hideout, valley, palace) in the same library.
-- Re-creates the slot check so tables made by the original lobby migration accept them too.
-- Keeps access policies and active images.
-- =============================================================================

alter table public.lobby_assets drop constraint if exists lobby_assets_slot_check;
alter table public.lobby_assets add constraint lobby_assets_slot_check check (slot in (
  'background','battle','event','shop','login','mail','admin','team','summon','adventure',
  'sword','gem','star','speaker','chapter','lock','plus','alert','arrow',
  'forest','hideout','valley','palace'
));

-- =============================================================================
-- 5. seed: starting catalog. Characters, banner and pool are only inserted when missing,
-- so re-running never undoes admin edits. Stages are kept in sync with the game code.
-- =============================================================================

insert into public.characters (id, name, rarity) values
  ('sasuke', 'Sasuke', 'SR'),
  ('itachi', 'Itachi', 'SR'),
  ('madara', 'Madara', 'SSR'),
  ('kaguya', 'Kaguya', 'SSR')
on conflict (id) do nothing;

insert into public.banners (id, name, cost_per_pull, ssr_rate, hard_pity) values
  ('standard', 'Shinobi Legends', 160, 0.10, 30)
on conflict (id) do nothing;

insert into public.banner_pool (banner_id, character_id, weight) values
  ('standard', 'sasuke', 1),
  ('standard', 'itachi', 1),
  ('standard', 'madara', 1),
  ('standard', 'kaguya', 1)
on conflict (banner_id, character_id) do nothing;

insert into public.stages (id, name, sort_order, first_clear_gems) values
  ('1-1', 'Forest Outskirts', 1, 160),
  ('1-2', 'Hidden Hideout', 2, 160),
  ('1-3', 'Valley of the End', 3, 320),
  ('1-4', 'Moon Palace', 4, 480)
on conflict (id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  first_clear_gems = excluded.first_clear_gems;


-- =============================================================================
-- 6. character_catalog: admin-made characters, 4 rarity tiers, banner odds and pool.
-- (Same as migrations/20261220000000_character_catalog.sql.)
-- =============================================================================

-- =============================================================================
-- characters
-- =============================================================================
alter table public.characters drop constraint if exists characters_rarity_check;
alter table public.characters add constraint characters_rarity_check check (rarity in ('R', 'SR', 'SSR', 'UR'));

alter table public.characters
  add column if not exists title text,
  add column if not exists role text,
  add column if not exists kit jsonb,
  -- false = hidden: out of the gacha; players who own it keep using it.
  add column if not exists enabled boolean not null default true,
  -- true = made in the admin page (no built-in data in the game code to fall back on).
  add column if not exists custom boolean not null default false,
  add column if not exists sort_order integer,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.characters drop constraint if exists characters_name_len;
alter table public.characters add constraint characters_name_len check (length(trim(name)) between 1 and 40);
alter table public.characters drop constraint if exists characters_title_len;
alter table public.characters add constraint characters_title_len check (title is null or length(title) <= 60);
alter table public.characters drop constraint if exists characters_role_check;
alter table public.characters add constraint characters_role_check
  check (role is null or role in ('attacker', 'mage', 'support', 'tank'));

-- ---------------------------------------------------------------- kit validation
-- Same limits as src/game/data/character-schema.ts (the admin page checks them first).
-- Guards with CASE so a wrong JSON type never raises a cast error.
create or replace function private.num_between(v jsonb, lo numeric, hi numeric)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric between lo and hi else false end;
$$;

create or replace function private.int_between(v jsonb, lo numeric, hi numeric)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number'
    then (v #>> '{}')::numeric between lo and hi and (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric)
    else false end;
$$;

create or replace function private.is_null_json(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select v is null or jsonb_typeof(v) = 'null';
$$;

create or replace function private.valid_effect(e jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(e) <> 'object' then false else
    case e ->> 'kind'
      when 'damage' then private.num_between(e -> 'multiplier', 0.1, 10)
        and (private.is_null_json(e -> 'bonus') or (
          jsonb_typeof(e -> 'bonus') = 'object'
          and coalesce(e -> 'bonus' ->> 'when', '') in ('target_stunned', 'target_burning', 'target_below_half')
          and private.num_between(e -> 'bonus' -> 'factor', 1.05, 3)))
      when 'heal' then private.num_between(e -> 'ratioOfAtk', 0.1, 5)
      when 'buff_atk' then private.num_between(e -> 'amount', 0.05, 1) and private.int_between(e -> 'turns', 1, 5)
      when 'stun' then private.num_between(e -> 'chance', 0.05, 1) and private.int_between(e -> 'turns', 1, 2)
      when 'burn' then private.num_between(e -> 'ratioOfAtk', 0.05, 2) and private.int_between(e -> 'turns', 1, 5)
      when 'def_down' then private.num_between(e -> 'amount', 0.05, 0.9) and private.int_between(e -> 'turns', 1, 5)
      when 'shield' then private.num_between(e -> 'ratioOfMaxHp', 0.05, 1) and private.int_between(e -> 'turns', 1, 5)
      when 'taunt' then private.int_between(e -> 'turns', 1, 3)
      when 'delay_turn' then private.num_between(e -> 'ratio', 0.05, 1)
      else false
    end
  end;
$$;

create or replace function private.valid_skill(s jsonb, slot text, char_id text)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(s) <> 'object' then false else
    jsonb_typeof(s -> 'name') = 'string' and length(trim(s ->> 'name')) between 1 and 40
    and jsonb_typeof(s -> 'description') = 'string' and length(s ->> 'description') <= 200
    and coalesce(s ->> 'target', '') in ('single_enemy', 'all_enemies', 'self', 'all_allies')
    and private.int_between(s -> 'cooldown', 0, case when slot = 'basic' then 0 else 10 end)
    and private.int_between(s -> 'energyGain', 0, 100)
    and case when slot = 'ultimate' then private.int_between(s -> 'energyCost', 1, 100)
             else private.is_null_json(s -> 'energyCost') end
    and (private.is_null_json(s -> 'fx') or coalesce(s ->> 'fx', '') in
         ('slash', 'spark', 'fire', 'guard', 'heal', 'eclipse', 'meteor', 'orb', 'smoke', 'shatter'))
    and (private.is_null_json(s -> 'icon') or coalesce(s ->> 'icon', '') ~
         ('^' || char_id || '/icon-(basic|skill|ultimate)-[0-9]+\.png$'))
    and jsonb_typeof(s -> 'effects') = 'array'
    and jsonb_array_length(s -> 'effects') between 1 and 6
    and not exists (select 1 from jsonb_array_elements(s -> 'effects') x where not private.valid_effect(x))
  end;
$$;

create or replace function private.valid_kit(k jsonb, char_id text)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(k) = 'object'
    and private.valid_skill(k -> 'basic', 'basic', char_id)
    and private.valid_skill(k -> 'skill', 'skill', char_id)
    and private.valid_skill(k -> 'ultimate', 'ultimate', char_id);
$$;

-- ---------------------------------------------------------------- admin: create / edit
-- p: { id, name, title, rarity, role, hp, atk, def, spd, kit, sort_order }
-- A new character is created hidden (enabled = false) and must be complete; show it with
-- admin_set_character_enabled once its picture is uploaded. For built-in characters,
-- NULL title / role / stats / kit mean "use the game code".
create or replace function public.admin_save_character(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := p ->> 'id';
  v_exists boolean;
  v_custom boolean;
  v_stats_null boolean := private.is_null_json(p -> 'hp') and private.is_null_json(p -> 'atk')
    and private.is_null_json(p -> 'def') and private.is_null_json(p -> 'spd');
begin
  if not public.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or v_id is null or v_id !~ '^[a-z0-9_-]{2,32}$' then
    raise exception 'Mã nhân vật không hợp lệ' using errcode = '22023';
  end if;
  select true, c.custom into v_exists, v_custom from public.characters c where c.id = v_id;
  v_exists := coalesce(v_exists, false);
  v_custom := coalesce(v_custom, true); -- a new row is always an admin-made character

  if jsonb_typeof(p -> 'name') is distinct from 'string' or length(trim(p ->> 'name')) not between 1 and 40 then
    raise exception 'Tên: từ 1 đến 40 ký tự' using errcode = '22023';
  end if;
  if coalesce(p ->> 'rarity', '') not in ('R', 'SR', 'SSR', 'UR') then
    raise exception 'Độ hiếm không hợp lệ' using errcode = '22023';
  end if;
  if not private.is_null_json(p -> 'title') and (jsonb_typeof(p -> 'title') <> 'string' or length(p ->> 'title') > 60) then
    raise exception 'Danh hiệu: tối đa 60 ký tự' using errcode = '22023';
  end if;
  if not private.is_null_json(p -> 'sort_order') and not private.int_between(p -> 'sort_order', -100000, 100000) then
    raise exception 'Thứ tự không hợp lệ' using errcode = '22023';
  end if;
  -- Admin-made characters must have everything; built-ins may leave fields NULL (= game code).
  if v_custom then
    if coalesce(p ->> 'role', '') not in ('attacker', 'mage', 'support', 'tank') then
      raise exception 'Vai trò không hợp lệ' using errcode = '22023';
    end if;
    if v_stats_null then
      raise exception 'Cần nhập đủ HP, ATK, DEF, SPD' using errcode = '22023';
    end if;
    if not private.valid_kit(p -> 'kit', v_id) then
      raise exception 'Bộ kỹ năng không hợp lệ' using errcode = '22023';
    end if;
  else
    if not private.is_null_json(p -> 'role') and coalesce(p ->> 'role', '') not in ('attacker', 'mage', 'support', 'tank') then
      raise exception 'Vai trò không hợp lệ' using errcode = '22023';
    end if;
    if not private.is_null_json(p -> 'kit') and not private.valid_kit(p -> 'kit', v_id) then
      raise exception 'Bộ kỹ năng không hợp lệ' using errcode = '22023';
    end if;
  end if;
  if not v_stats_null and not (
    private.int_between(p -> 'hp', 1, 99999) and private.int_between(p -> 'atk', 0, 9999)
    and private.int_between(p -> 'def', 0, 9999) and private.int_between(p -> 'spd', 1, 999)) then
    raise exception 'Chỉ số: nhập đủ 4 số trong giới hạn' using errcode = '22023';
  end if;

  if v_exists then
    update public.characters c set
      name = trim(p ->> 'name'),
      title = case when private.is_null_json(p -> 'title') then null else p ->> 'title' end,
      rarity = p ->> 'rarity',
      role = case when private.is_null_json(p -> 'role') then null else p ->> 'role' end,
      hp = case when v_stats_null then null else (p ->> 'hp')::integer end,
      atk = case when v_stats_null then null else (p ->> 'atk')::integer end,
      def = case when v_stats_null then null else (p ->> 'def')::integer end,
      spd = case when v_stats_null then null else (p ->> 'spd')::integer end,
      kit = case when private.is_null_json(p -> 'kit') then null else p -> 'kit' end,
      sort_order = case when private.is_null_json(p -> 'sort_order') then null else (p ->> 'sort_order')::integer end,
      updated_at = now()
    where c.id = v_id;
  else
    insert into public.characters (id, name, title, rarity, role, hp, atk, def, spd, kit, sort_order, enabled, custom)
    values (
      v_id, trim(p ->> 'name'),
      case when private.is_null_json(p -> 'title') then null else p ->> 'title' end,
      p ->> 'rarity', p ->> 'role',
      (p ->> 'hp')::integer, (p ->> 'atk')::integer, (p ->> 'def')::integer, (p ->> 'spd')::integer,
      p -> 'kit',
      case when private.is_null_json(p -> 'sort_order') then null else (p ->> 'sort_order')::integer end,
      false, true
    );
  end if;
end;
$$;

-- Show / hide. An admin-made character can only be shown once it has a picture and full data.
create or replace function public.admin_set_character_enabled(p_id text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.characters%rowtype;
begin
  if not public.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  select * into v from public.characters c where c.id = p_id;
  if not found then
    raise exception 'character not found' using errcode = 'P0002';
  end if;
  if p_enabled and v.custom and (v.sprite_path is null or v.kit is null or v.role is null or v.hp is null) then
    raise exception 'Nhân vật chưa đủ dữ liệu (cần ảnh, chỉ số và kỹ năng) để hiện' using errcode = '22023';
  end if;
  update public.characters c set enabled = p_enabled, updated_at = now() where c.id = p_id;
end;
$$;

-- =============================================================================
-- banners: odds per tier, pool editing
-- =============================================================================
alter table public.banners drop constraint if exists banners_ssr_rate_check;
alter table public.banners add constraint banners_ssr_rate_check check (ssr_rate >= 0 and ssr_rate <= 1);

alter table public.banners
  add column if not exists rate_r numeric(7, 6),
  add column if not exists rate_sr numeric(7, 6),
  add column if not exists rate_ssr numeric(7, 6),
  add column if not exists rate_ur numeric(7, 6);
-- Backfill = exactly the odds used before 4 tiers existed.
update public.banners set rate_r = 0, rate_sr = 1 - ssr_rate, rate_ssr = ssr_rate, rate_ur = 0 where rate_r is null;
alter table public.banners
  alter column rate_r set default 0, alter column rate_r set not null,
  alter column rate_sr set default 0.9, alter column rate_sr set not null,
  alter column rate_ssr set default 0.1, alter column rate_ssr set not null,
  alter column rate_ur set default 0, alter column rate_ur set not null;
alter table public.banners drop constraint if exists banners_rates_check;
alter table public.banners add constraint banners_rates_check check (
  rate_r between 0 and 1 and rate_sr between 0 and 1 and rate_ssr between 0 and 1 and rate_ur between 0 and 1
  and abs(rate_r + rate_sr + rate_ssr + rate_ur - 1) < 0.000001
);

-- `featured` is added once, with the characters the game showed as featured before.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'banner_pool' and column_name = 'featured'
  ) then
    alter table public.banner_pool add column featured boolean not null default false;
    update public.banner_pool set featured = true
     where banner_id = 'standard' and character_id in ('madara', 'kaguya');
  end if;
end;
$$;

create or replace function public.admin_save_banner(
  p_id text, p_name text, p_cost integer, p_hard_pity integer,
  p_rate_r numeric, p_rate_sr numeric, p_rate_ssr numeric, p_rate_ur numeric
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
  if p_name is null or length(trim(p_name)) not between 1 and 60 then
    raise exception 'Tên banner: từ 1 đến 60 ký tự' using errcode = '22023';
  end if;
  if p_cost is null or p_cost not between 1 and 100000 then
    raise exception 'Giá mỗi lượt: từ 1 đến 100000' using errcode = '22023';
  end if;
  if p_hard_pity is null or p_hard_pity not between 1 and 1000 then
    raise exception 'Pity: từ 1 đến 1000' using errcode = '22023';
  end if;
  if p_rate_r is null or p_rate_sr is null or p_rate_ssr is null or p_rate_ur is null
     or least(p_rate_r, p_rate_sr, p_rate_ssr, p_rate_ur) < 0
     or abs(p_rate_r + p_rate_sr + p_rate_ssr + p_rate_ur - 1) >= 0.000001 then
    raise exception 'Tỉ lệ 4 bậc phải cộng lại đúng 100%%' using errcode = '22023';
  end if;
  update public.banners b set
    name = trim(p_name), cost_per_pull = p_cost, hard_pity = p_hard_pity,
    rate_r = p_rate_r, rate_sr = p_rate_sr, rate_ssr = p_rate_ssr, rate_ur = p_rate_ur,
    ssr_rate = p_rate_ssr + p_rate_ur
  where b.id = p_id;
  if not found then
    raise exception 'banner not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Weight NULL or 0 removes the character from the banner.
create or replace function public.admin_set_pool_entry(p_banner_id text, p_character_id text, p_weight integer, p_featured boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  if coalesce(p_weight, 0) = 0 then
    delete from public.banner_pool bp where bp.banner_id = p_banner_id and bp.character_id = p_character_id;
    return;
  end if;
  if p_weight not between 1 and 1000 then
    raise exception 'Trọng số: từ 1 đến 1000' using errcode = '22023';
  end if;
  insert into public.banner_pool (banner_id, character_id, weight, featured)
  values (p_banner_id, p_character_id, p_weight, coalesce(p_featured, false))
  on conflict (banner_id, character_id) do update set weight = excluded.weight, featured = excluded.featured;
end;
$$;

-- =============================================================================
-- gacha: 4 tiers (same rules as src/game/gacha.ts)
-- - Tiers are tried rarest first (UR, SSR, SR, R): a low random number is a rare pull.
-- - Only tiers with at least one shown character (enabled, weight > 0) in the pool count;
--   their odds are rescaled to 100%.
-- - Hard pity guarantees SSR or better (SSR and UR keep their relative odds).
-- - Pity resets on SSR or UR.
-- =============================================================================
create or replace function public.pull_gacha(p_banner_id text, p_count integer)
returns table (character_id text, rarity text, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_banner public.banners%rowtype;
  v_pity integer;
  v_avail text[];
  v_top text[];
  v_tiers text[];
  v_total numeric;
  v_share numeric;
  v_roll numeric;
  v_rarity text;
  v_char text;
  v_inserted boolean;
  t text;
  i integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_count not in (1, 10) then
    raise exception 'p_count must be 1 or 10' using errcode = '22023';
  end if;

  select * into v_banner from public.banners b where b.id = p_banner_id and b.is_active;
  if not found then
    raise exception 'banner not found' using errcode = 'P0002';
  end if;

  -- Tiers that have at least one character that can be drawn, rarest first.
  select coalesce(array_agg(o.tier order by o.ord), '{}') into v_avail
    from (values ('UR', 1), ('SSR', 2), ('SR', 3), ('R', 4)) as o(tier, ord)
   where exists (
     select 1 from public.banner_pool bp join public.characters c on c.id = bp.character_id
      where bp.banner_id = p_banner_id and bp.weight > 0 and c.enabled and c.rarity = o.tier);
  if cardinality(v_avail) = 0 then
    raise exception 'banner has no characters' using errcode = 'P0002';
  end if;
  v_top := array(select x from unnest(v_avail) as x where x in ('UR', 'SSR'));

  -- Lock the profile row and spend gems; the CHECK (gems >= 0) also guards this.
  update public.profiles p
     set gems = p.gems - v_banner.cost_per_pull * p_count
   where p.id = v_uid and p.gems >= v_banner.cost_per_pull * p_count;
  if not found then
    raise exception 'not enough gems' using errcode = 'P0001';
  end if;

  insert into public.gacha_pity (user_id, banner_id) values (v_uid, p_banner_id)
  on conflict do nothing;
  select gp.pulls_since_ssr into v_pity
    from public.gacha_pity gp
   where gp.user_id = v_uid and gp.banner_id = p_banner_id
   for update;

  for i in 1..p_count loop
    v_tiers := case when v_pity + 1 >= v_banner.hard_pity and cardinality(v_top) > 0 then v_top else v_avail end;
    v_total := 0;
    foreach t in array v_tiers loop
      v_total := v_total + case t when 'UR' then v_banner.rate_ur when 'SSR' then v_banner.rate_ssr
                                  when 'SR' then v_banner.rate_sr else v_banner.rate_r end;
    end loop;

    v_roll := random();
    v_rarity := v_tiers[cardinality(v_tiers)];
    foreach t in array v_tiers loop
      v_share := case when v_total > 0
        then (case t when 'UR' then v_banner.rate_ur when 'SSR' then v_banner.rate_ssr
                     when 'SR' then v_banner.rate_sr else v_banner.rate_r end) / v_total
        else 1.0 / cardinality(v_tiers) end; -- every possible tier at 0%: equally likely
      if v_share > 0 and v_roll < v_share then
        v_rarity := t;
        exit;
      end if;
      v_roll := v_roll - v_share;
    end loop;

    if v_rarity in ('SSR', 'UR') then
      v_pity := 0;
    else
      v_pity := v_pity + 1;
    end if;

    -- Weighted pick inside the tier (shown characters only).
    select bp.character_id into v_char
      from public.banner_pool bp
      join public.characters c on c.id = bp.character_id
     where bp.banner_id = p_banner_id and bp.weight > 0 and c.enabled and c.rarity = v_rarity
     order by -ln(1.0 - random()) / bp.weight
     limit 1;

    insert into public.user_characters (user_id, character_id) values (v_uid, v_char)
    on conflict (user_id, character_id)
      do update set dupes = public.user_characters.dupes + 1
    returning (xmax = 0) into v_inserted;

    insert into public.gacha_history (user_id, banner_id, character_id, rarity)
    values (v_uid, p_banner_id, v_char, v_rarity);

    character_id := v_char;
    rarity := v_rarity;
    is_new := v_inserted;
    return next;
  end loop;

  update public.gacha_pity gp set pulls_since_ssr = v_pity
   where gp.user_id = v_uid and gp.banner_id = p_banner_id;
end;
$$;

revoke execute on function public.pull_gacha(text, integer) from public, anon;
grant execute on function public.pull_gacha(text, integer) to authenticated;
revoke execute on function public.admin_save_character(jsonb) from public, anon;
revoke execute on function public.admin_set_character_enabled(text, boolean) from public, anon;
revoke execute on function public.admin_save_banner(text, text, integer, integer, numeric, numeric, numeric, numeric) from public, anon;
revoke execute on function public.admin_set_pool_entry(text, text, integer, boolean) from public, anon;
grant execute on function public.admin_save_character(jsonb) to authenticated;
grant execute on function public.admin_set_character_enabled(text, boolean) to authenticated;
grant execute on function public.admin_save_banner(text, text, integer, integer, numeric, numeric, numeric, numeric) to authenticated;
grant execute on function public.admin_set_pool_entry(text, text, integer, boolean) to authenticated;


commit;
