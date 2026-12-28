-- SETTINGS THE SHOP CAN CHANGE WITHOUT A DEPLOY.
--
-- Written for one of them, and the one it is written for is worth
-- explaining, because it replaces a piece of cleverness that was a
-- trap.
--
-- 0067 moved the catalogue into our own tables. The shop had to keep
-- working in the gap between that migration landing and the import
-- being run, so lib/catalog.ts fell back to reading Square while our
-- tables were empty, and switched to ours the moment they were not.
--
-- That inference is wrong, and quietly so. "Not empty" is not the same
-- as "ready". One product created in the portal editor, or one Art
-- Collective piece approved, makes the table not empty, and the whole
-- shop would switch over and show that single product. The shop's
-- source of truth is not something that should change as a side effect
-- of a row appearing.
--
-- So it becomes a stored decision. Somebody runs the import, looks at
-- what it found, and presses a button. Until they do, the shop reads
-- Square exactly as it always has, however many rows our tables hold.
-- And because it is stored rather than compiled in, switching back is
-- also one button rather than a deploy, which matters on the day the
-- cutover turns out to have been wrong.
--
-- WHY A KEY/VALUE TABLE AND NOT A COLUMN SOMEWHERE. There is nothing
-- for this to be a column of: it is a fact about the shop, not about a
-- product or an account. Kept deliberately small, and for settings an
-- operator changes at runtime. Anything a developer decides belongs in
-- the code, and anything that varies by deployment belongs in an
-- environment variable; this is for the third case, where the person
-- running the shop has to be able to change it, now, from a screen.

create table if not exists shop_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  -- Who pressed it. A setting that changes the whole shop's behaviour
  -- should not be anonymous.
  updated_by text
);

-- The first one. Absent means "square", so this does nothing on its
-- own and no shop changes behaviour by running the migration: the row
-- appears when somebody actually switches over.
comment on table shop_settings is
  'Runtime settings an operator changes from the portal. catalogue_source is "square" or "ours"; absent means square.';

alter table shop_settings enable row level security;
