-- LABELS ARE NOT ONLY FOR CONSIGNMENT WORK.
--
-- 0065 built the QR table for a piece an artist brings in, and said in
-- its own comment that it was not only for the collective. It was not
-- quite true yet: the index that keeps one live code per thing was
-- scoped to `art_product_id`, so WHOA's own stock could be given a
-- code and then given a second one, and two stickers on one shelf
-- would both ring up the same line with no way to tell which was on
-- which garment.
--
-- A tee on the rack needs a tag for the same reasons a painting does:
-- so the till can scan it, so a shopper can scan it, and so the label
-- carries the price without a second tag. This makes the table hold
-- both honestly.

-- One live code per Square variation. Same reasoning as the art index
-- beside it, and the same scope: a retired code does not block minting
-- a replacement, because the old sticker may still be out there and
-- scanning it should say "retired" rather than ring up the wrong
-- thing.
create unique index if not exists product_qr_codes_one_live_variation_idx
  on product_qr_codes(square_variation_id)
  where voided_at is null and square_variation_id is not null;

-- A code has to point at SOMETHING. Without this a row with neither an
-- art product nor a variation is accepted and is unreachable for ever:
-- a sticker printed, stuck on a thing, and matching nothing.
--
-- Written as a NOT VALID constraint and then validated, so adding it
-- does not take a long lock on a table the till reads.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'product_qr_codes_points_at_something'
  ) then
    alter table product_qr_codes
      add constraint product_qr_codes_points_at_something
      check (art_product_id is not null or square_variation_id is not null)
      not valid;
    alter table product_qr_codes
      validate constraint product_qr_codes_points_at_something;
  end if;
end $$;

comment on column product_qr_codes.square_variation_id is
  'The Square variation this rings up: the medium shirt, not the shirt. Set for WHOA''s own stock at the moment a label is printed, and for a consignment piece once it has been pushed to Square.';
