-- Accounts: guests vs registered players, "last played", and guest clean-up.
--
-- Registered players (username or email + password) are NEVER deleted.
-- Guests (anonymous, no email) that have not played for 7 days are deleted with all their data.
-- The daily schedule lives in a separate file (20261221000100_guest_cleanup_cron.sql), run only
-- after checking private.preview_guest_cleanup().
begin;

-- ---------------------------------------------------------------- last played
-- Existing rows get now(): current guests have 7 days from today before they could be cleaned up.
alter table public.profiles
  add column if not exists last_seen_at timestamptz not null default now();

-- Called by the game on load. Writes at most once an hour per player.
create or replace function public.touch_last_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles p set last_seen_at = now()
   where p.id = (select auth.uid()) and p.last_seen_at < now() - interval '1 hour';
$$;
revoke execute on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;

-- ---------------------------------------------------------------- usernames
-- Used by the register-username Edge Function (service role only) to tell "name taken".
create or replace function public.player_email_taken(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where lower(u.email) = lower(p_email));
$$;
revoke execute on function public.player_email_taken(text) from public, anon, authenticated;
grant execute on function public.player_email_taken(text) to service_role;

-- ---------------------------------------------------------------- clean-up
-- Who would be deleted. A guest must be BOTH anonymous AND without an email, so a registered
-- player can never match even if a flag were wrong; admins are excluded explicitly.
-- Also: never-confirmed username sign-ups (someone calling signUp directly) older than 1 day.
create or replace view private.guest_cleanup_candidates as
select u.id, u.created_at, p.last_seen_at, coalesce(u.raw_user_meta_data->>'source', 'web') as source,
       case when u.is_anonymous then 'guest' else 'unconfirmed username' end as kind
  from auth.users u
  left join public.profiles p on p.id = u.id
 where not exists (select 1 from private.admins a where a.user_id = u.id)
   and (
     (u.is_anonymous is true
      and coalesce(u.email, '') = ''
      and coalesce(u.phone, '') = ''
      and coalesce(p.last_seen_at, u.created_at) < now() - interval '7 days')
     or
     (u.email like '%@players.example.com'
      and u.email_confirmed_at is null
      and u.created_at < now() - interval '1 day')
   );

-- How many would be deleted right now, by kind and source.
create or replace function private.preview_guest_cleanup()
returns table (kind text, source text, accounts bigint)
language sql
stable
set search_path = ''
as $$
  select c.kind, c.source, count(*) from private.guest_cleanup_candidates c group by 1, 2 order by 1, 2;
$$;

-- Deletes them; their profile, characters, pity, history and clears go too (on delete cascade).
create or replace function private.cleanup_guests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from auth.users u where u.id in (select c.id from private.guest_cleanup_candidates c);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function private.preview_guest_cleanup() from public, anon, authenticated;
revoke execute on function private.cleanup_guests() from public, anon, authenticated;
revoke all on private.guest_cleanup_candidates from public, anon, authenticated;

commit;
