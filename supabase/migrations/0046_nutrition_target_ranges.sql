-- Min and max for protein, carbs and fiber (calories and fat already had both).
-- The existing protein_g / carbs_g / fiber_g columns now mean the minimum.
alter table public.nutrition_targets
  add column if not exists protein_max int,
  add column if not exists carbs_max int,
  add column if not exists fiber_max int;
