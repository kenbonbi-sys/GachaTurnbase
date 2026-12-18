-- Catalog data. Keep in sync with src/game/data/*.ts
insert into public.characters (id, name, rarity) values
  ('sasuke', 'Sasuke', 'SR'),
  ('itachi', 'Itachi', 'SR'),
  ('madara', 'Madara', 'SSR'),
  ('kaguya', 'Kaguya', 'SSR')
on conflict (id) do update set name = excluded.name, rarity = excluded.rarity;

insert into public.banners (id, name, cost_per_pull, ssr_rate, hard_pity) values
  ('standard', 'Shinobi Legends', 160, 0.10, 30)
on conflict (id) do update set
  name = excluded.name,
  cost_per_pull = excluded.cost_per_pull,
  ssr_rate = excluded.ssr_rate,
  hard_pity = excluded.hard_pity;

insert into public.banner_pool (banner_id, character_id, weight) values
  ('standard', 'sasuke', 1),
  ('standard', 'itachi', 1),
  ('standard', 'madara', 1),
  ('standard', 'kaguya', 1)
on conflict (banner_id, character_id) do update set weight = excluded.weight;

insert into public.stages (id, name, sort_order, first_clear_gems) values
  ('1-1', 'Forest Outskirts', 1, 160),
  ('1-2', 'Hidden Hideout', 2, 160),
  ('1-3', 'Valley of the End', 3, 320),
  ('1-4', 'Moon Palace', 4, 480)
on conflict (id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  first_clear_gems = excluded.first_clear_gems;
