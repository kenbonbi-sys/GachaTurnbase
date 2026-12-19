-- Requires 20261219010000_admin.sql. A slot with no active row uses the built-in art.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lobby-assets', 'lobby-assets', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.lobby_assets (
  path text primary key,
  slot text not null check (slot in (
    'background','battle','event','shop','login','mail','admin','team','summon','adventure',
    'sword','gem','star','speaker','chapter','lock','plus','alert','arrow'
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
commit;
