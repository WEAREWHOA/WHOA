-- APPROVED IS NOT THE SAME AS IN THE SHOP.
--
-- An online listing is finished the moment it is approved: the file is
-- on the server, the page goes live, done. A retail listing is not.
-- Approving it means "yes, bring it in", and the piece is still in the
-- artist's car. It has to be carried through the door, counted,
-- labelled and put out before anybody can buy it.
--
-- The submission is the same for both, deliberately: an artist fills in
-- the product once and picks where it sells. What this migration adds
-- is the half that only applies afterwards, to the retail half.
--
-- WHY A SEPARATE COLUMN AND NOT A STATUS. art_products.status is the
-- review decision: pending, approved, declined, removed. Folding
-- "received" or "on shelf" into it would make one column mean two
-- different things at once, and would break every reader that treats
-- `status = 'approved'` as "this is live online". It still does.
--
-- The states, the order they go in and what may follow what are in
-- lib/artRetailFlow.ts. This is only where they are stored; the check
-- constraint below lists them so a typo cannot quietly become a state
-- nothing handles.

alter table art_products
  add column if not exists retail_state text not null default 'NOT_RETAIL'
    check (retail_state in (
      'NOT_RETAIL',
      'SUBMITTED',
      'APPROVED',
      'RECEIVED',
      'TAGGED',
      'ON_SHELF',
      'DECLINED',
      'WITHDRAWN'
    ));

comment on column art_products.retail_state is
  'Where a consignment piece is in the intake, from submitted to on the shelf. NOT_RETAIL for anything sold online only, which never enters this track. Transitions are enforced in lib/artRetailFlow.ts.';

-- Every row that already exists predates the wizard and was never
-- brought in, so NOT_RETAIL is the honest value for all of them. The
-- one exception is a row that said it was also for retail: that is a
-- submission waiting on the same decision this track was built for, so
-- it joins the queue rather than being silently excluded from it.
--
-- Guarded on the column having just been created: re-running this
-- migration must not drag a piece that is already on a shelf back to
-- SUBMITTED.
update art_products
  set retail_state = 'SUBMITTED'
  where retail_state = 'NOT_RETAIL'
    and coalesce(sells_retail, also_retail_events, false) = true
    and status = 'pending';

update art_products
  set retail_state = 'APPROVED'
  where retail_state = 'NOT_RETAIL'
    and coalesce(sells_retail, also_retail_events, false) = true
    and status = 'approved';

-- WHEN IT ARRIVED, AND HOW MUCH OF IT.
--
-- The count is taken at the counter and is frequently not what the
-- artist listed: they bring four of the six prints, or they bring an
-- extra. What is on the shelf is what was handed over, so this is the
-- number the shop sells from, and the listed quantity stays as what
-- was offered.
alter table art_products
  add column if not exists retail_units_received integer;
alter table art_products
  add column if not exists retail_received_at timestamptz;
alter table art_products
  add column if not exists retail_received_by text;

comment on column art_products.retail_units_received is
  'Units physically counted in at the counter, which is not always what was listed. Null until it arrives.';
comment on column art_products.retail_received_by is
  'Ambassador code of whoever counted it in. Free text rather than a reference: staff accounts come and go and an intake record should outlive one.';

-- WHERE IT IS IN THE SHOP. Plain text on purpose. A shop floor is not a
-- warehouse and "front window, left" is a better answer than a bay code
-- nobody maintains.
alter table art_products
  add column if not exists shelf_location text;

-- Anything said along the way: a preferred drop-off day from the
-- artist, a reason for declining, a note that one of the four arrived
-- with a cracked frame.
alter table art_products
  add column if not exists retail_note text;

alter table art_products
  add column if not exists retail_tagged_at timestamptz;
alter table art_products
  add column if not exists retail_shelved_at timestamptz;

-- The intake queue reads by state and nothing else, and it is the
-- screen staff keep open.
create index if not exists art_products_retail_state_idx
  on art_products(retail_state)
  where retail_state in ('SUBMITTED', 'APPROVED', 'RECEIVED', 'TAGGED');
