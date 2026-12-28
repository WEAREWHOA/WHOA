-- A LISTING AN ARTIST IS STILL WORKING ON.
--
-- The wizard already kept unfinished work, but only one piece of it,
-- only in the browser that typed it, and only as a crash net: if you
-- started a second listing the first was gone, and a listing begun on
-- a phone could not be finished on a laptop.
--
-- That is the wrong shape for how people actually list work. An
-- artist photographs six pieces in an afternoon and writes them up
-- over a week. They need six drafts, kept somewhere real, and a way
-- to say "this one is ready" piece by piece.
--
-- WHY A STATUS AND NOT A TABLE. A draft is the same thing as a
-- submission, earlier. It has the same fields, the same photos, the
-- same owner, and it becomes a submission without moving. A separate
-- table would be the same twenty columns written twice, two readers,
-- two mappers, and a copy step that can half fail.
--
-- WHAT MUST NOT HAPPEN, and the reason to read the rest of this
-- change carefully: a draft must never be visible as a product. Not
-- in the staff queue, not in the retail intake, not in the shop, not
-- in anybody's sales figures. The queue filters on status 'pending'
-- and the intake on retail_state, so both already exclude it, but
-- that is an accident of how they were written rather than a rule
-- the database enforces, so every one of them is checked in the same
-- change as this.

do $$
declare
  constraint_name text;
begin
  select con.conname into constraint_name
  from pg_constraint con
  where con.conrelid = 'art_products'::regclass
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) like '%status%'
    and pg_get_constraintdef(con.oid) not like '%draft%';

  if constraint_name is not null then
    execute format('alter table art_products drop constraint %I', constraint_name);
  end if;

  -- ONLY IF IT IS NOT ALREADY THERE, and this guard is the whole point
  -- of the second version of this file. The first ran the add
  -- unconditionally, which is fine once and raises 42710 ("constraint
  -- already exists") on every run after that. That matters because the
  -- first version of this migration FAILED HALFWAY, at the index
  -- below, so the obvious thing to do was run the file again, and the
  -- obvious thing failed on its first statement and rolled the whole
  -- file back, leaving updated_at and the index still missing while
  -- the constraint looked done. A migration that cannot be re-run is a
  -- migration that cannot be repaired.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'art_products'::regclass
      and conname = 'art_products_status_check'
  ) then
    execute 'alter table art_products add constraint art_products_status_check
      check (status in (''draft'', ''pending'', ''approved'', ''declined'', ''removed''))';
  end if;
end $$;

-- WHEN IT WAS LAST TOUCHED, which a draft needs and a submission
-- never did: the list is ordered by it and the artist is told how
-- long ago. created_at is the wrong answer for something edited over
-- a week.
alter table art_products
  add column if not exists updated_at timestamptz;

-- AFTER THE COLUMN, NOT BEFORE IT. This sat above the alter in the
-- first version of this file and failed with 42703: the index names
-- updated_at, so the column has to exist before Postgres will build
-- it. Nothing else in the migration depends on ordering; this one
-- does, which is exactly the kind of thing that only shows up when
-- somebody runs it.
--
-- An artist's own drafts, newest first, which is the one query this
-- adds to the request path.
create index if not exists art_products_drafts_idx
  on art_products(ambassador_code, updated_at desc)
  where status = 'draft';
