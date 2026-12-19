-- Levels, XP and stage stars. (Already run on the live database on 2026-12-19, as 20261220000000.)
--
-- Run this BEFORE deploying the code that calls claim_battle_result. Safe to run again.
-- The old claim_stage_clear stays, so the currently deployed game keeps working.
-- Rules MUST match src/game/progression.ts (xpToNext, MAX_LEVEL 30, star gem bonuses 40 / 80).
begin;

-- ---------------------------------------------------------------- columns
alter table public.user_characters
  add column if not exists xp integer not null default 0 check (xp >= 0);

-- Existing clears count as 1 star, so old players can still earn the 2nd / 3rd star gems.
alter table public.stage_clears
  add column if not exists stars smallint not null default 1 check (stars between 1 and 3);

alter table public.stages
  add column if not exists xp_reward integer not null default 0 check (xp_reward >= 0);

-- Remembers the last claimed battle, so a retried claim returns the same result instead of paying twice.
alter table public.profiles
  add column if not exists last_battle_id uuid,
  add column if not exists last_battle_result jsonb;

update public.stages set xp_reward = v.xp
from (values ('1-1', 40), ('1-2', 60), ('1-3', 100), ('1-4', 150)) as v(id, xp)
where public.stages.id = v.id;

-- ---------------------------------------------------------------- rules
-- XP needed to go from `p_level` to `p_level + 1`.  TS: xpToNext()
create or replace function private.xp_to_next(p_level integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select 30 + 15 * (p_level - 1);
$$;

-- ---------------------------------------------------------------- claim
drop function if exists public.claim_battle_result(text, text[], integer, uuid);

-- Records a won battle. Wins and stars are still reported by the browser (same trust as before);
-- the server checks everything else: login, stage unlocked, team owned, one payout per battle.
create function public.claim_battle_result(p_stage_id text, p_team text[], p_stars integer, p_battle_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_stage public.stages%rowtype;
  v_old smallint;
  v_new smallint;
  v_gems integer := 0;
  v_chars jsonb := '[]'::jsonb;
  v_id text;
  v_level integer;
  v_xp integer;
  v_start integer;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_battle_id is null then
    raise exception 'battle id missing' using errcode = '22023';
  end if;

  -- Lock order (same as pull_gacha): profiles -> stage_clears -> user_characters.
  select * into v_profile from public.profiles p where p.id = v_uid for update;
  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  if v_profile.last_battle_id = p_battle_id then
    return v_profile.last_battle_result; -- same battle claimed again: no second payout
  end if;

  select * into v_stage from public.stages s where s.id = p_stage_id;
  if not found then
    raise exception 'stage not found' using errcode = 'P0002';
  end if;
  if v_stage.sort_order > 1 and not exists (
    select 1 from public.stage_clears sc
      join public.stages s on s.id = sc.stage_id
     where sc.user_id = v_uid and s.sort_order = v_stage.sort_order - 1
  ) then
    raise exception 'stage locked' using errcode = '42501';
  end if;
  if p_stars is null or p_stars not between 1 and 3 then
    raise exception 'bad stars' using errcode = '22023';
  end if;
  if p_team is null or cardinality(p_team) not between 1 and 3
     or array_position(p_team, null) is not null
     or (select count(distinct t) from unnest(p_team) t) <> cardinality(p_team) then
    raise exception 'bad team' using errcode = '22023';
  end if;
  if (select count(*) from public.user_characters uc
       where uc.user_id = v_uid and uc.character_id = any (p_team)) <> cardinality(p_team) then
    raise exception 'character not owned' using errcode = '42501';
  end if;

  -- Stars and gems for newly reached tiers.  TS: starGems()
  select sc.stars into v_old from public.stage_clears sc
   where sc.user_id = v_uid and sc.stage_id = p_stage_id for update;
  v_old := coalesce(v_old, 0);
  v_new := greatest(v_old, p_stars);
  if v_old < 1 and p_stars >= 1 then v_gems := v_gems + v_stage.first_clear_gems; end if;
  if v_old < 2 and p_stars >= 2 then v_gems := v_gems + 40; end if;
  if v_old < 3 and p_stars >= 3 then v_gems := v_gems + 80; end if;

  insert into public.stage_clears (user_id, stage_id, stars) values (v_uid, p_stage_id, v_new)
  on conflict (user_id, stage_id) do update set stars = excluded.stars;

  if v_gems > 0 then
    update public.profiles set gems = gems + v_gems where id = v_uid;
  end if;

  -- XP for every fighter, levelling up as far as it goes (cap 30).  TS: applyXp()
  foreach v_id in array p_team loop
    select uc.level, uc.xp into v_level, v_xp from public.user_characters uc
     where uc.user_id = v_uid and uc.character_id = v_id for update;
    v_start := v_level;
    v_xp := v_xp + v_stage.xp_reward;
    while v_level < 30 and v_xp >= private.xp_to_next(v_level) loop
      v_xp := v_xp - private.xp_to_next(v_level);
      v_level := v_level + 1;
    end loop;
    if v_level >= 30 then v_level := 30; v_xp := 0; end if;
    update public.user_characters set level = v_level, xp = v_xp
     where user_id = v_uid and character_id = v_id;
    v_chars := v_chars || jsonb_build_object('id', v_id, 'level', v_level, 'xp', v_xp, 'levelUps', v_level - v_start);
  end loop;

  v_result := jsonb_build_object(
    'gems', v_gems, 'stars', p_stars, 'bestStars', v_new, 'xp', v_stage.xp_reward, 'characters', v_chars
  );
  update public.profiles set last_battle_id = p_battle_id, last_battle_result = v_result where id = v_uid;
  return v_result;
end;
$$;

revoke execute on function public.claim_battle_result(text, text[], integer, uuid) from public, anon;
grant execute on function public.claim_battle_result(text, text[], integer, uuid) to authenticated;
revoke execute on function private.xp_to_next(integer) from public, anon, authenticated;

commit;
