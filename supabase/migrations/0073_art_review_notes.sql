-- WHAT STAFF SAID, AND A THIRD THING THEY CAN SAY.
--
-- Review has been a door: approved or declined, and nothing else. Most
-- submissions are neither. A piece arrives with three good photographs
-- and no story, or a price that cannot be right, or a size run that
-- does not add up, and the honest answer is "this is nearly there, fix
-- one thing". Declining it says "no" to work that deserves a yes, and
-- approving it puts a half-finished listing in the shop. So staff
-- picked the wrong one of two wrong answers and then wrote an email by
-- hand.
--
-- 'needs_changes' is that third answer: not in the shop, not refused,
-- back with the artist to finish. It is called "Needs review" on the
-- staff button, because that is what staff asked for and what they say
-- out loud, and "Needs your changes" on the artist's own screen,
-- because "needs review" from their side would read as "we have not
-- looked yet", which is what pending already means. One state, named
-- for whoever is reading it.
--
-- AND THE REASON TRAVELS WITH THE PRODUCT. There was nowhere to put one
-- before, so a decline was a status change and a silence, and whatever
-- explanation the artist got lived in somebody's sent folder. Now every
-- decision can carry a sentence, it is stored on the row, the artist
-- reads it next to the listing it is about, and it goes in the email as
-- well. A decline with no reason given is the thing this change exists
-- to stop.
--
-- Note the asymmetry with pending_note (0022), which is easy to
-- confuse: pending_note is the ARTIST's words asking for a change, and
-- the decision email already echoes it back to them as "you told us".
-- review_note is OURS, answering. Two directions, two columns, and
-- putting the second in the first would have made the email quote the
-- artist's own request back at them as our reply.

alter table art_products
  add column if not exists review_note text,
  -- Who answered. An ambassador code, not a name: names change and this
  -- is a record of who to ask about a decision months later.
  add column if not exists reviewed_by text;

comment on column art_products.review_note is
  'What staff said when they approved, declined or sent this back. Shown to the artist on their own listing and included in the decision email. Not to be confused with pending_note, which is the artist asking.';

do $$
declare
  constraint_name text;
begin
  select con.conname into constraint_name
  from pg_constraint con
  where con.conrelid = 'art_products'::regclass
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) like '%status%'
    and pg_get_constraintdef(con.oid) not like '%needs_changes%';

  if constraint_name is not null then
    execute format('alter table art_products drop constraint %I', constraint_name);
  end if;

  -- GUARDED, for the reason written out in 0072: an unconditional add
  -- raises 42710 on the second run, so a migration that fails partway
  -- cannot be repaired by running it again, which is the first thing
  -- anybody tries.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'art_products'::regclass
      and conname = 'art_products_status_check'
  ) then
    execute 'alter table art_products add constraint art_products_status_check
      check (status in (''draft'', ''pending'', ''needs_changes'', ''approved'', ''declined'', ''removed''))';
  end if;
end $$;

-- The artist's own list of what is waiting on them, which is the one
-- query this adds to a request path.
create index if not exists art_products_needs_changes_idx
  on art_products(ambassador_code, reviewed_at desc)
  where status = 'needs_changes';
