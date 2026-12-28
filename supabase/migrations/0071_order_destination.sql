-- WHERE EACH ORDER WENT, SO NEXUS IS SOMETHING YOU SEE COMING.
--
-- A seller only has to collect sales tax in a state where it has
-- nexus: a physical presence, or enough sales to cross that state's
-- economic threshold, commonly $100,000 in a year though it varies.
-- Below that there is no obligation, and collecting anyway means
-- holding money you are not registered to remit.
--
-- The problem is not the rule, it is the watching. Nobody tracks
-- sales by state by hand, so the first sign of crossing a threshold
-- is usually a letter from a state you have never thought about, by
-- which time the tax is owed and was never collected.
--
-- The mirror already has every order and what it was worth. It has
-- never had where it went, because nothing needed it. Now something
-- does.
--
-- TWO LETTERS AND A COUNTRY, AND NOTHING ELSE. Not the street, not
-- the name, not the postcode. A threshold is counted per state, so
-- the state is the whole of what this is for, and a table that holds
-- less of somebody's address is a table that can leak less of it.
-- The full address lives in Square, where the order is.

alter table square_orders
  add column if not exists ship_state text,
  add column if not exists ship_country text;

-- The report groups by state and year, over the two calendar years a
-- threshold is measured across.
create index if not exists square_orders_destination_idx
  on square_orders(ship_country, ship_state, created_at)
  where ship_state is not null;
