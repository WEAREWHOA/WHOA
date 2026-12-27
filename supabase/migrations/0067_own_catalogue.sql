-- THE CATALOGUE BECOMES OURS.
--
-- Until now Square has been the shop's brain rather than its card
-- reader. Every product page, the shop index, the sitemap, the product
-- feed, the live register and the checkout read Square's Catalog API
-- at request time, and Square's inventory counts were written straight
-- over our own stock book. If Square was slow, the shop was slow. If
-- Square was down, the shop was down. And nobody could change a price
-- or a photo without logging into somebody else's dashboard.
--
-- These tables are the shop's own catalogue. From here Square keeps
-- exactly one job: taking the money.
--
-- WHY NOT JUST RENAME THE MIRROR. square_products and
-- square_product_variations (0003) are shaped by Square's API, because
-- that is what they mirror: no categories, no item options, one image,
-- no slug, no idea whether something is sold online. They were never a
-- catalogue, they were a cache. These tables hold what a Product
-- actually is (see lib/types.ts), and the mirror stays where it is
-- until the push to Square is switched off for good.
--
-- WHY THE IDS ARE TEXT AND KEEP SQUARE'S VALUES. 0052 made this call
-- already, for the stock table, and its reasoning holds here: a
-- variation id is already the identifier in cart lines, order line
-- items, the POS, the QR labels and the product feed. Minting new ones
-- would mean migrating all of that in the same change as moving the
-- catalogue, which is two risks where one will do. The ids simply stop
-- meaning "Square's id" and start meaning "our id, which Square
-- happens to share". New products made in the portal get ids in our
-- own namespace, and the column takes both without caring.
--
-- NOTHING IS SEEDED HERE, deliberately. The mirror cannot fill these
-- tables faithfully: it has never held categories, item options or any
-- image past the first. The seed is lib/catalogueImport.ts, which runs
-- the existing Square reader once and writes what it returns, so what
-- lands is exactly what the site is serving today, slugs included.

-- ─────────────────────────────────────────────────────────────────
-- Categories
--
-- A real table rather than more JSON on the product, because the shop
-- filters by them and because they are shared: "Hats" is one thing
-- that forty products point at, not forty copies of the word.
create table if not exists product_categories (
  id text primary key,
  name text not null,
  -- Square nests categories one deep (Art Collective > Vivid) and the
  -- Art Collective pages rely on it. Self-referencing rather than a
  -- separate parent table.
  parent_id text references product_categories(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────
-- Products
create table if not exists products (
  id text primary key,
  name text not null,
  description text not null default '',

  -- THE URL, AND IT IS A STORED COLUMN NOW.
  --
  -- Slugs used to be computed at request time across the whole
  -- catalogue, because uniqueness is a property of the set: two
  -- products called "Tie Dye Hoodie" cannot share a URL. That worked
  -- but meant a product's address was a side effect of what else
  -- happened to be in the shop, and renaming anything could quietly
  -- move somebody else's page. Stored, it is a fact about the product
  -- that somebody can edit on purpose.
  --
  -- The import seeds this with exactly what buildSlugIndex computes
  -- today, so not one live URL changes on the way over.
  slug text not null,

  -- Every photo, in order. imageUrl is imageUrls[0]; the Product type
  -- keeps both because most call sites only want a thumbnail.
  image_urls jsonb not null default '[]'::jsonb,

  -- Square's structured Item Options (Size, Colour) as ProductOption[]:
  -- [{ id, name, showColors, values: [{ id, name, color }] }]
  --
  -- JSON rather than three more tables because it is read whole and
  -- never queried by value. Same call as type_fields in 0063.
  options jsonb not null default '[]'::jsonb,

  -- WHERE IT SELLS, which replaces asking Square which "channels" an
  -- item is enabled for. That lookup had to resolve a channel by name
  -- first and failed closed to an empty shop when it could not, which
  -- is a lot of machinery for two booleans.
  sells_online boolean not null default true,
  sells_retail boolean not null default true,

  -- Off without being deleted: a product out of season keeps its URL,
  -- its reviews and its sales history.
  active boolean not null default true,

  -- Hand ordering for the shop grid, when somebody wants a say. Null
  -- sorts after everything with a number, so the default is untouched.
  sort integer,

  -- The artist or vendor whose work this is, when it is somebody's.
  owner_code text,

  -- What we push to, while Square hardware is still ringing sales on
  -- the shop floor. Null for anything Square has never seen, and
  -- ignored entirely once SQUARE_CATALOG_PUSH is off.
  square_item_id text,

  created_at timestamptz not null default now(),

  -- WHEN THE CONTENT LAST CHANGED, as far as we know, which is not the
  -- same as when we last touched the row. It feeds <lastmod> in the
  -- sitemap, so writing now() into it on an import would tell Google
  -- that every product in the shop changed the day we moved house.
  -- Nullable on purpose: Square does not always know either, and
  -- omitting lastmod is the honest answer to a question we cannot
  -- answer. The product editor sets it on a real edit.
  updated_at timestamptz
);

-- One product per URL. The thing a slug is for.
create unique index if not exists products_slug_idx on products(slug);
-- The shop index reads the live, online half of the catalogue and
-- nothing else, which is most of its queries.
create index if not exists products_live_idx
  on products(active, sells_online)
  where active = true;
create index if not exists products_owner_idx on products(owner_code);
create index if not exists products_square_item_idx on products(square_item_id);

-- ─────────────────────────────────────────────────────────────────
-- Variations
--
-- What is actually bought, priced and counted: the medium shirt, not
-- the shirt. The stock table, the QR labels and every cart line are
-- already keyed on this id.
create table if not exists product_variations (
  id text primary key,
  product_id text not null references products(id) on delete cascade,
  name text not null default 'Default',
  price_cents integer not null default 0,
  sku text,

  -- Which option value this variation is, per option:
  -- { "<size-option-id>": "<medium-value-id>" }. Empty for the common
  -- case of a plain combined name like "Medium / Black".
  option_value_ids jsonb not null default '{}'::jsonb,

  -- ORDER MATTERS AND IS NOT ALPHABETICAL. A size run reads S, M, L,
  -- XL; sorted by name it reads L, M, S, XL, which is nobody's idea of
  -- a size dropdown. Square returned them in the right order and this
  -- preserves it.
  position integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists product_variations_product_idx
  on product_variations(product_id, position);
create index if not exists product_variations_sku_idx on product_variations(sku)
  where sku is not null;

-- ─────────────────────────────────────────────────────────────────
-- Which products are in which categories
create table if not exists product_category_links (
  product_id text not null references products(id) on delete cascade,
  category_id text not null references product_categories(id) on delete cascade,
  primary key (product_id, category_id)
);

create index if not exists product_category_links_category_idx
  on product_category_links(category_id);

-- ─────────────────────────────────────────────────────────────────
-- A sale rung on Square's own hardware, counted once.
--
-- Square's inventory counts used to flow back into our stock table and
-- overwrite it, which is exactly the arrangement this change exists to
-- end. But while the shop floor is still ringing sales on a Square
-- Terminal, those sales have to come off our count somehow, and the
-- order webhook is the only place they appear.
--
-- Square sends several order.updated events for one order. Without
-- this column the same sale would be deducted three or four times and
-- the shelf would read empty by lunchtime. The unique index makes the
-- double-count structurally impossible rather than something the
-- handler has to remember.
alter table stock_movements
  add column if not exists square_order_id text;

create unique index if not exists stock_movements_square_order_idx
  on stock_movements(square_order_id, variation_id, location_id)
  where square_order_id is not null;

alter table products enable row level security;
alter table product_variations enable row level security;
alter table product_categories enable row level security;
alter table product_category_links enable row level security;
