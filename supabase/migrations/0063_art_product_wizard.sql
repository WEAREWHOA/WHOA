-- EVERYTHING A LISTING NEEDS, ASKED FOR ONCE.
--
-- An artist used to describe a product in a name, a price, a free-text
-- size and one `details` box. Everything a buyer wants to know and
-- everything a packer needs — what the thing is, what it is made of,
-- how big it is, what it weighs, whether it breaks — either went into
-- that one box as prose or was never asked for at all. Staff then read
-- the prose and guessed.
--
-- The wizard asks for it as fields, and this is where they land. The
-- shape of the questions is in lib/artProductTypes.ts; the rules that
-- decide whether an answer is good enough are in
-- lib/artProductChecks.ts, which the artist and the reviewer both run
-- so neither is surprised by the other.
--
-- EVERY COLUMN HERE IS NULLABLE OR DEFAULTED, and that is load-bearing
-- rather than tidy. art_products is one queue shared by the art, music
-- and vendor tabs (see canSubmitProducts in lib/artCollective.ts), and
-- only the art tab has the wizard. Music and vendor keep submitting the
-- old five-product form, which fills none of this in, and their rows
-- have to stay as valid as they were yesterday.

-- What kind of thing it is. Decides which of the columns below are
-- required, which is a rule in the application rather than here: the
-- same product type is strict in the wizard and lenient for a row that
-- predates it, and a check constraint cannot tell those apart.
alter table art_products
  add column if not exists product_type text;

comment on column art_products.product_type is
  'original | print | apparel | hat | jewelry | accessory | ceramic | handmade. Null for anything submitted before the wizard, and for the music and vendor tabs, which still use the old form.';

-- Buyer-facing copy. The story is the one a shopper reads on the
-- product page; materials and care are the two questions the shop gets
-- asked most and had nowhere to live.
alter table art_products
  add column if not exists story text;
alter table art_products
  add column if not exists materials text;
alter table art_products
  add column if not exists care text;

-- One of one. Not a quantity of 1: a statement that there will never be
-- another, which is most of why somebody buys from this collective. It
-- locks every variant quantity to 1 in the wizard and shows on the
-- product page.
alter table art_products
  add column if not exists one_of_one boolean not null default false;

-- WHAT IT COMES IN, AND WHAT EACH ONE COSTS.
--
-- [{ "label": "M", "priceCents": 4500, "quantity": 3, "sku": "AC-VIVID-0042-M" }]
--
-- This supersedes size_stock, and does not replace it. size_stock is a
-- quantity per apparel size at ONE price for the whole product, which is
-- the right model for a size run of tees and the wrong one for a print
-- sold in three sizes at three prices. Both are kept and both are read:
-- getArtInventory and the existing Square push still work off size_stock
-- when variants is empty, which is every row the old form writes.
--
-- price_cents stays as the "from" price — the lowest variant — so every
-- existing reader of it keeps showing a true number without knowing this
-- column exists.
alter table art_products
  add column if not exists variants jsonb not null default '[]'::jsonb;

comment on column art_products.variants is
  'Per-variant price, quantity and SKU. Empty for rows from the old form, where size_stock and price_cents describe the product instead. When set, price_cents mirrors the cheapest variant.';

-- The answers only some types are asked for: dimensions and framing for
-- an original, edition size and paper for a print, fit for apparel.
-- Loose on purpose — the question set is expected to change as the
-- collective takes on new kinds of work, and a column per question would
-- mean a migration every time somebody adds one.
alter table art_products
  add column if not exists type_fields jsonb not null default '{}'::jsonb;

comment on column art_products.type_fields is
  'Answers to the per-type questions, keyed by field id from lib/artProductTypes.ts, e.g. {"editionSize":50,"paper":"Hahnemuhle 308gsm"}.';

-- SHIPPING. Weight and box size are what a live rate is quoted from, so
-- without them a product can be listed and cannot be posted.
alter table art_products
  add column if not exists weight_grams integer;
alter table art_products
  add column if not exists package_cm jsonb;
alter table art_products
  add column if not exists processing_days integer;
alter table art_products
  add column if not exists fragile boolean not null default false;

comment on column art_products.package_cm is
  'Packed box, {"l":30,"w":25,"h":5} in centimetres. Null when the artist has not given one.';

-- WHERE IT SELLS. Two independent choices, not one enum: plenty of work
-- is both, and a piece that is retail-only still needs a record even
-- though it never appears online.
--
-- Defaulted true/false rather than null so the old form's rows read as
-- what they actually are: every approved product has always gone to the
-- online store, and also_retail_events already records the other half.
alter table art_products
  add column if not exists sells_online boolean not null default true;
alter table art_products
  add column if not exists sells_retail boolean not null default false;

-- Whether this piece takes part in WHOA sitewide discounts. Opt-in, and
-- false by default, because the reduction comes out of the artist's
-- share: see lib/discountEligibility.ts, where consignment work is
-- excluded from sales for the same reason.
--
-- NOT about gift cards or store credit. Those are ways of paying, not a
-- reduction in price, and they work on everything regardless of this
-- column. The wizard used to ask about both in one question, which read
-- as though opting out would stop somebody spending a gift card here.
alter table art_products
  add column if not exists promos_opt_in boolean not null default false;

-- The 0042 in AC-VIVID-0042-M. Per artist, assigned at submission, and
-- kept so the SKU can be rebuilt from the row rather than parsed back
-- out of a string.
alter table art_products
  add column if not exists sku_seq integer;

comment on column art_products.sku_seq is
  'Per-artist product number used to build the SKU. Null for rows from before the wizard, which have no SKU.';

-- ASKING TO LEAVE WORK AT THE SHOP.
--
-- A request, not a stock movement. Nothing is in the WHOADEGA until
-- somebody has physically handed it over, so this row only records that
-- the artist wants to, and tracks it until it arrives. Stock still only
-- changes when staff change it.
--
-- Separate from art_products because the lifecycles are different: a
-- product is approved once and then sells for a year, while a drop-off
-- is arranged, happens, and is done with. Folding the second into the
-- first would mean a product row whose status means two things at once.
create table if not exists art_consignment_requests (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references art_products(id) on delete cascade,
  ambassador_code text not null references ambassadors(code) on delete cascade,
  -- requested: the artist has asked.
  -- scheduled: a drop-off time is agreed.
  -- received:  it is physically at the shop.
  -- declined:  not taking it, this time.
  status text not null default 'requested'
    check (status in ('requested', 'scheduled', 'received', 'declined')),
  -- How many units they want to leave, when they have said.
  units integer,
  -- Anything the artist or staff wants on the record: a preferred day, a
  -- reason for declining, where it ended up in the shop.
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists art_consignment_requests_code_idx
  on art_consignment_requests(ambassador_code);
create index if not exists art_consignment_requests_status_idx
  on art_consignment_requests(status);
-- One open request per product. A second one is the same conversation,
-- not a second drop-off, and two rows would have staff arranging the
-- same handover twice.
create unique index if not exists art_consignment_requests_open_idx
  on art_consignment_requests(product_id)
  where status in ('requested', 'scheduled');

alter table art_consignment_requests enable row level security;
