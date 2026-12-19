-- Extend the existing admin library. Retain its access policies and active images.
begin;
alter table public.lobby_assets drop constraint if exists lobby_assets_slot_check;
alter table public.lobby_assets add constraint lobby_assets_slot_check check (slot in (
  'background','battle','event','shop','login','mail','admin','team','summon','adventure',
  'sword','gem','star','speaker','chapter','lock','plus','alert','arrow',
  'forest','hideout','valley','palace'
));
commit;
