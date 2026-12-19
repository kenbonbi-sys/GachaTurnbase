-- Starting catalog for a new database. Characters, banner and pool are only INSERTED:
-- after that the admin page owns them, so re-running this never undoes admin edits.
-- Stages still come from the game code (src/game/data/stages.ts) and are kept in sync.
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

-- xp_reward needs migration 20261220000500_progression.sql
insert into public.stages (id, name, sort_order, first_clear_gems, xp_reward) values
  ('1-1', 'Forest Outskirts', 1, 160, 40),
  ('1-2', 'Hidden Hideout', 2, 160, 60),
  ('1-3', 'Valley of the End', 3, 320, 100),
  ('1-4', 'Moon Palace', 4, 480, 150)
on conflict (id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  first_clear_gems = excluded.first_clear_gems,
  xp_reward = excluded.xp_reward;
