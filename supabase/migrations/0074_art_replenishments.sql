-- "I'M BRINGING FIVE MORE."
--
-- An artist whose work is live and selling had no way to say they have
-- more of it. The wizard lists a piece once, staff approve it once, and
-- from then on the count only ever went down. Restocking meant emailing
-- somebody, who typed a number into the inventory tab by hand.
--
-- THE SPLIT THIS TABLE EXISTS FOR, and the reason it is a table rather
-- than a number the artist edits:
--
--   Online only   the artist holds the goods and posts them. Their
--                 count IS the truth, nobody else can check it, and
--                 there is nothing to wait for. That path writes to the
--                 stock book immediately and never touches this table.
--
--   Retail        the shop holds the goods. A piece does not exist on
--                 the shelf until somebody carries it through the door
--                 and counts it: that is the rule the whole retail
--                 track in 0064 and lib/artRetailFlow.ts is built to
--                 enforce, and the first drop-off already works exactly
--                 this way. Letting an artist raise the shelf count
--                 from their phone would put stock on the Terminal that
--                 is still in their car, and the first anybody would
--                 know is a customer at the counter holding nothing.
--
-- So a retail replenishment is a DECLARATION, not a write. The artist
-- says what they are bringing, staff say what turned up, and the second
-- number is the one that moves the count. Those are regularly not the
-- same number, which is the whole point: four of the six prints arrive,
-- or an extra one does.
--
-- KEYED ON THE CATALOGUE VARIATION, not on art_products. A variation is
-- what gets rung up and what the stock book counts; art_products is the
-- submission it arrived through. One submission becomes several
-- variations, each with its own shelf and its own number.

create table if not exists art_replenishments (
  id uuid primary key default gen_random_uuid(),

  -- Who is bringing it. Scoped on every read so one artist cannot see
  -- or cancel another's.
  ambassador_code text not null references ambassadors(code) on delete cascade,

  -- Our own catalogue, since 0067. Text, like the ids themselves, so a
  -- Square-shaped id and one of ours sit in the same column.
  product_id text not null,
  variation_id text not null,

  -- Said at the time rather than looked up later, so the record still
  -- reads correctly after somebody renames the product.
  product_name text not null default '',
  variation_name text not null default '',

  -- What the artist says they are bringing.
  units_declared integer not null check (units_declared > 0),

  -- What staff counted. Null until somebody has. NOT defaulted to
  -- units_declared: the difference between "they said five" and
  -- "five arrived" is the only thing this table is for, and a default
  -- would quietly erase it.
  units_received integer check (units_received >= 0),

  -- The count the artist could see when they typed it, kept for the
  -- argument that starts "but it said three". Not used in any
  -- arithmetic: the stock book is adjusted by a delta, so a sale
  -- between declaring and receiving cannot be overwritten.
  stock_at_request integer not null default 0,

  status text not null default 'pending'
    check (status in ('pending', 'received', 'cancelled')),

  note text,

  requested_at timestamptz not null default now(),
  received_at timestamptz,
  received_by text,
  cancelled_at timestamptz
);

comment on table art_replenishments is
  'A retail replenishment an artist has declared and staff have not yet counted in. Online-only restocks never appear here: they write to the stock book directly, because the artist holds those goods themselves.';

comment on column art_replenishments.units_received is
  'What staff actually counted. Null until received. Deliberately not defaulted to units_declared: the gap between the two is the reason this table exists.';

-- The staff queue, and the artist's own list of what is outstanding.
create index if not exists art_replenishments_pending_idx
  on art_replenishments(requested_at desc)
  where status = 'pending';

create index if not exists art_replenishments_owner_idx
  on art_replenishments(ambassador_code, requested_at desc);

-- ONE OUTSTANDING DECLARATION PER VARIATION. Pressing Replenish twice,
-- or a double submit, must not queue two rows that staff then receive
-- twice. The action updates the open one instead, the way a second
-- change request replaces the first rather than stacking behind it.
create unique index if not exists art_replenishments_one_open_idx
  on art_replenishments(variation_id)
  where status = 'pending';
