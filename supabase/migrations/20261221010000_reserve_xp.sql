-- Battle rewards for the 6-fighter formation: the fighters on the field get the stage XP,
-- the reserves (benched partners) get half of it.
--
-- Needs 20261220000500_progression.sql first (xp / stars columns, private.xp_to_next).
-- Adds a NEW function; claim_battle_result (v1) and claim_stage_clear stay, so a game build
-- that still calls them keeps working. Safe to run again.
-- Rules MUST match src/game/progression.ts (xpToNext, MAX_LEVEL 30, reserveXp = floor(xp / 2),
-- star gem bonuses 40 / 80).
begin;

create or replace function public.claim_battle_result_v2(
  p_stage_id text,
  p_field text[],
  p_reserve text[],
  p_stars integer,
  p_battle_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_stage public.stages%rowtype;
  v_reserve text[] := coalesce(p_reserve, '{}');
  v_all text[];
  v_old smallint;
  v_new smallint;
  v_gems integer := 0;
  v_chars jsonb := '[]'::jsonb;
  v_id text;
  v_gain integer;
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

  -- Lock order (same as pull_gacha and v1): profiles -> stage_clears -> user_characters.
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

  -- 1-3 on the field, 0-3 reserves, never more reserves than field fighters, no one twice.
  v_all := coalesce(p_field, '{}') || v_reserve;
  if cardinality(coalesce(p_field, '{}')) not between 1 and 3
     or cardinality(v_reserve) > cardinality(p_field)
     or array_position(v_all, null) is not null
     or (select count(distinct t) from unnest(v_all) t) <> cardinality(v_all) then
    raise exception 'bad team' using errcode = '22023';
  end if;
  if (select count(*) from public.user_characters uc
       where uc.user_id = v_uid and uc.character_id = any (v_all)) <> cardinality(v_all) then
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

  -- XP, levelling up as far as it goes (cap 30).  TS: applyXp(), reserveXp()
  foreach v_id in array v_all loop
    v_gain := case when v_id = any (v_reserve) then v_stage.xp_reward / 2 else v_stage.xp_reward end;
    select uc.level, uc.xp into v_level, v_xp from public.user_characters uc
     where uc.user_id = v_uid and uc.character_id = v_id for update;
    v_start := v_level;
    v_xp := v_xp + v_gain;
    while v_level < 30 and v_xp >= private.xp_to_next(v_level) loop
      v_xp := v_xp - private.xp_to_next(v_level);
      v_level := v_level + 1;
    end loop;
    if v_level >= 30 then v_level := 30; v_xp := 0; end if;
    update public.user_characters set level = v_level, xp = v_xp
     where user_id = v_uid and character_id = v_id;
    v_chars := v_chars || jsonb_build_object(
      'id', v_id, 'level', v_level, 'xp', v_xp, 'levelUps', v_level - v_start,
      'gained', v_gain, 'reserve', v_id = any (v_reserve)
    );
  end loop;

  v_result := jsonb_build_object(
    'gems', v_gems, 'stars', p_stars, 'bestStars', v_new, 'xp', v_stage.xp_reward, 'characters', v_chars
  );
  update public.profiles set last_battle_id = p_battle_id, last_battle_result = v_result where id = v_uid;
  return v_result;
end;
$$;

revoke execute on function public.claim_battle_result_v2(text, text[], text[], integer, uuid) from public, anon;
grant execute on function public.claim_battle_result_v2(text, text[], text[], integer, uuid) to authenticated;

commit;
