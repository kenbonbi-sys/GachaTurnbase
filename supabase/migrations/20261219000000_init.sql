-- Turnbase MVP schema.
-- Players sign in anonymously (Supabase anonymous auth). Clients can READ their own rows;
-- every write that touches currency or inventory goes through SECURITY DEFINER functions
-- so the client can never grant itself gems or characters.

create schema if not exists private;

-- ---------------------------------------------------------------- catalog
create table public.characters (
  id text primary key,
  name text not null,
  rarity text not null check (rarity in ('SR', 'SSR'))
);

create table public.banners (
  id text primary key,
  name text not null,
  cost_per_pull integer not null check (cost_per_pull > 0),
  ssr_rate numeric(5, 4) not null check (ssr_rate > 0 and ssr_rate <= 1),
  hard_pity integer not null check (hard_pity > 0),
  is_active boolean not null default true
);

create table public.banner_pool (
  banner_id text not null references public.banners (id) on delete cascade,
  character_id text not null references public.characters (id) on delete cascade,
  weight integer not null default 1 check (weight > 0),
  primary key (banner_id, character_id)
);
create index banner_pool_character_id_idx on public.banner_pool (character_id);

create table public.stages (
  id text primary key,
  name text not null,
  sort_order integer not null,
  first_clear_gems integer not null check (first_clear_gems >= 0)
);

-- ---------------------------------------------------------------- player data
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Shinobi',
  gems integer not null default 0 check (gems >= 0),
  created_at timestamptz not null default now()
);

create table public.user_characters (
  user_id uuid not null references auth.users (id) on delete cascade,
  character_id text not null references public.characters (id),
  level integer not null default 1 check (level between 1 and 100),
  dupes integer not null default 0 check (dupes >= 0),
  obtained_at timestamptz not null default now(),
  primary key (user_id, character_id)
);
create index user_characters_character_id_idx on public.user_characters (character_id);

create table public.gacha_pity (
  user_id uuid not null references auth.users (id) on delete cascade,
  banner_id text not null references public.banners (id) on delete cascade,
  pulls_since_ssr integer not null default 0 check (pulls_since_ssr >= 0),
  primary key (user_id, banner_id)
);
create index gacha_pity_banner_id_idx on public.gacha_pity (banner_id);

create table public.gacha_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  banner_id text not null references public.banners (id),
  character_id text not null references public.characters (id),
  rarity text not null,
  pulled_at timestamptz not null default now()
);
create index gacha_history_user_pulled_idx on public.gacha_history (user_id, pulled_at desc);
create index gacha_history_banner_id_idx on public.gacha_history (banner_id);
create index gacha_history_character_id_idx on public.gacha_history (character_id);

create table public.stage_clears (
  user_id uuid not null references auth.users (id) on delete cascade,
  stage_id text not null references public.stages (id),
  cleared_at timestamptz not null default now(),
  primary key (user_id, stage_id)
);
create index stage_clears_stage_id_idx on public.stage_clears (stage_id);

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

create policy "catalog is readable" on public.characters for select to anon, authenticated using (true);
create policy "catalog is readable" on public.banners for select to anon, authenticated using (true);
create policy "catalog is readable" on public.banner_pool for select to anon, authenticated using (true);
create policy "catalog is readable" on public.stages for select to anon, authenticated using (true);

create policy "read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "read own characters" on public.user_characters
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own pity" on public.gacha_pity
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own history" on public.gacha_history
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own clears" on public.stage_clears
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- new player bootstrap
-- Every new auth user (anonymous included) gets a profile, starter gems and a starter character.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, gems) values (new.id, 1600);
  insert into public.user_characters (user_id, character_id) values (new.id, 'sasuke');
  return new;
end;
$$;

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
