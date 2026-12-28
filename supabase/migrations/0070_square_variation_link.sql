-- WHICH SQUARE VARIATION IS WHICH OF OURS.
--
-- 0067 made our ids and Square's the same thing, because every id in
-- the catalogue came from Square: the import brought them over and we
-- kept them. That holds for every product the shop has today.
--
-- It stops holding the moment we push a product the other way. A
-- product made in the portal has an id of ours (WHOA...), and the
-- Square item created from it gets an id of Square's. Two ids for one
-- thing.
--
-- WHY THAT MATTERS RATHER THAN BEING UNTIDY. A sale rung up on the
-- Square Terminal arrives on the order webhook naming SQUARE'S
-- variation id. Our stock table, our QR labels and our cart lines are
-- all keyed on OURS. Without somewhere to write the correspondence,
-- apply_square_sale would be handed an id our book has never heard
-- of, helpfully create a row for it, and decrement that instead: the
-- real shelf would never move and the shop would oversell everything
-- it had pushed. The count would look fine the whole time.
--
-- So the push records what Square called each variation, and the
-- webhook translates before it touches the book.
--
-- NULL FOR EVERYTHING THAT CAME FROM SQUARE, which is the whole
-- catalogue right now, because for those the two ids are already the
-- same string and there is nothing to translate.

alter table product_variations
  add column if not exists square_variation_id text;

-- The lookup the webhook does, on every line of every Terminal sale.
create index if not exists product_variations_square_idx
  on product_variations(square_variation_id)
  where square_variation_id is not null;

-- One Square variation cannot be two of ours. A duplicate here would
-- make the translation ambiguous, and the webhook would pick one at
-- random and decrement the wrong shelf.
create unique index if not exists product_variations_square_unique_idx
  on product_variations(square_variation_id)
  where square_variation_id is not null;

-- The same for the item, which the push needs so a second save
-- updates the Square item it made the first time rather than creating
-- another one. products.square_item_id already exists (0067); this is
-- only the guard against two of ours claiming the same Square item.
create unique index if not exists products_square_item_unique_idx
  on products(square_item_id)
  where square_item_id is not null;
