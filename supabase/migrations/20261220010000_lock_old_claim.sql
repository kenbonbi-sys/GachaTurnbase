-- The old claim_stage_clear (kept for the currently deployed client) never checked that the
-- previous stage was cleared, so it could be called for any stage to skip ahead and collect
-- gems. claim_battle_result trusts stage_clears for its own unlock check, so close the gap here.
-- Same signature and return type as before, so the deployed game keeps working.
--
-- Note on claim_battle_result: its "same battle id" guard only stops a repeat of the LAST
-- claim (a retried request). Wins are reported by the browser anyway, so XP farming by a
-- cheater only affects their own account; gems are safe because each star tier pays once.
begin;

create or replace function public.claim_stage_clear(p_stage_id text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_stage public.stages%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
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

  insert into public.stage_clears (user_id, stage_id) values (v_uid, p_stage_id)
  on conflict do nothing;
  if not found then
    return 0;
  end if;

  update public.profiles set gems = gems + v_stage.first_clear_gems where id = v_uid;
  return v_stage.first_clear_gems;
end;
$$;

revoke execute on function public.claim_stage_clear(text) from public, anon;
grant execute on function public.claim_stage_clear(text) to authenticated;

commit;
