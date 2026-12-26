-- ONE CODE, THREE OUTCOMES.
--
-- Every tagged thing in the WHOADEGA carries a QR code, and what
-- happens when somebody scans it depends entirely on who is scanning:
--
--   A POS device         rings it up. The register reads the code with
--                        its own camera or a wedge scanner and adds the
--                        line. Nothing opens, nothing navigates, the
--                        till does not leave the ticket it is on.
--
--   Signed-in staff      goes to the register with that item on the
--   on a phone           ticket. A phone camera always opens the link,
--                        so something has to open: this is the least
--                        surprising thing it can be.
--
--   Anybody else         the public product page for that item. Which
--                        is what a shopper pointing their camera at a
--                        tag in the shop wants.
--
-- THE CODE ITSELF CANNOT TELL THOSE APART, and that is worth being
-- plain about rather than pretending otherwise. A QR code is a string
-- printed on paper; it knows nothing about who is reading it. The split
-- is made in two places instead: the POS decodes the code in-app and
-- never follows the URL at all, and for everyone else the server
-- decides what /q/<code> means when it is opened. See app/q/[code] and
-- lib/artQr.ts.
--
-- WHY A TABLE AND NOT A COLUMN. What gets scanned at a till is not a
-- product, it is a specific variant of one: the medium shirt, the A3
-- print. A painting has one, a size run has six, and each needs its own
-- label. A column on art_products could only hold the first.
--
-- It is also not only for the collective. The code points at a Square
-- variation, which is what every item in the shop is, so the same table
-- covers WHOA's own stock when labels are printed for it.

create table if not exists product_qr_codes (
  -- Short, unambiguous, and printed on a sticker. Crockford base32
  -- without I, L, O or U: a code read back over the phone or typed in
  -- by hand cannot be confused for another one, and nothing it can
  -- generate is a word. Minted in lib/artQr.ts.
  code text primary key
    check (code ~ '^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$'),

  -- What it rings up. Null until the item has been pushed to Square,
  -- which for a consignment piece happens at approval: the label is
  -- printed at tagging, after that, so in practice it is set by then.
  square_variation_id text,
  square_item_id text,

  -- Where it came from, when it came from the collective. Kept so a
  -- scanned code can show the artist, the story and the intake state
  -- without a round trip through Square.
  art_product_id uuid references art_products(id) on delete cascade,
  -- Which variant of it: "M", "A3", "One size". Null for a product with
  -- only one.
  variant_label text,

  -- The SKU the label was printed with, as it was printed. Deliberately
  -- a copy rather than a join: a sticker on a shelf cannot be updated
  -- when a SKU is regenerated, so what is on the label is what this
  -- says.
  sku text,

  created_at timestamptz not null default now(),
  -- When a label for it was last run off. Reprints are normal, so this
  -- is the last one rather than a count.
  printed_at timestamptz,

  -- A code can be retired without being deleted: the sticker it is on
  -- may still be in the shop, and scanning a retired code should say so
  -- rather than ring up the wrong thing or 404.
  voided_at timestamptz,
  note text
);

create index if not exists product_qr_codes_product_idx
  on product_qr_codes(art_product_id);
create index if not exists product_qr_codes_variation_idx
  on product_qr_codes(square_variation_id);

-- One live code per variant of a product. A second label for the same
-- thing is a reprint of the same code, not a new one: two codes for one
-- variant would have two stickers on one shelf that both ring up the
-- same line, and no way to tell which is on which piece.
--
-- Scoped to codes that are not retired, so a voided code does not block
-- minting a replacement.
create unique index if not exists product_qr_codes_one_live_idx
  on product_qr_codes(art_product_id, coalesce(variant_label, ''))
  where voided_at is null and art_product_id is not null;

alter table product_qr_codes enable row level security;
