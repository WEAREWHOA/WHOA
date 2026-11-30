-- A SALE NOBODY HAS TO TYPE.
--
-- Until now a store promo reached a customer one way only: they typed
-- the code, it went in a cookie, checkout read the cookie. That is the
-- right shape for a code handed to one person. It is the wrong shape
-- for WHOAVEMBER, which is a sitewide sale: a price everybody gets,
-- whether or not they have heard of it.
--
-- So a promo may now be automatic. An automatic promo is applied at
-- checkout to every order, with nothing typed, on every item that is
-- not marked ineligible (lib/discountEligibility.ts, the 🚫 line on
-- consignment work that is not ours to mark down).
--
-- Everything else about it is unchanged, and that matters most for the
-- two rules nobody should have to re-derive:
--
--   Discounts still never stack. chooseDiscount picks exactly one, so
--   an automatic sale and a typed code cannot compound; the larger one
--   applies and the other is reported as passed over.
--
--   An ambassador is still credited. A customer who arrives on a BA's
--   link and pays the sale price instead of the BA price is still that
--   BA's sale, and still earns them commission, exactly as when a typed
--   promo beat their code.

alter table store_promos
  add column if not exists automatic boolean not null default false;

-- An automatic promo may not have a redemption cap.
--
-- A capped sitewide sale is a published price that silently stops
-- being true partway through, and two customers checking out either
-- side of the cap see different totals for the same basket with no
-- explanation. A cap is a sensible thing for a code handed to a
-- hundred people and a broken thing for a price on a banner, so the
-- combination is refused here rather than left as a trap.
alter table store_promos
  drop constraint if exists store_promos_automatic_uncapped;
alter table store_promos
  add constraint store_promos_automatic_uncapped
  check (not (automatic and max_redemptions is not null));

-- Read on every quote and every charge, so it gets its own index
-- rather than scanning the table for the handful of rows that are
-- automatic. Partial, because all but a couple of rows never qualify.
create index if not exists store_promos_automatic_idx
  on store_promos (percent desc)
  where automatic and active;
