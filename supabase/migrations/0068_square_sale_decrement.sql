-- A SALE RUNG ON SQUARE'S OWN HARDWARE, TAKEN OFF OUR COUNT ONCE.
--
-- Until now Square's inventory counts flowed back into our stock table
-- and overwrote it. That is the arrangement 0067 exists to end: it
-- made Square's number the truth and ours a copy, so a correction made
-- at the counter was silently undone the next time Square mentioned
-- the item.
--
-- But the shop floor is still ringing sales on a Square Terminal while
-- the WHOA register is being finished, and those sales have to come
-- off our shelf somehow. The order webhook is the only place they
-- appear. So instead of accepting Square's count, we accept Square's
-- SALES: a line item sold is a unit gone, applied to our book as a
-- movement like any other.
--
-- WHY A SEPARATE FUNCTION AND NOT A FLAG ON adjust_stock. adjust_stock
-- is called from the checkout, the POS, the TikTok sync and the
-- inventory screen, and it is the one piece of code standing between
-- this shop and an oversell. Threading a new argument through it to
-- serve one caller would put every one of those paths through a code
-- change they did not need. This is its own door, used by one webhook.

create or replace function apply_square_sale(
  p_variation_id text,
  p_location_id text,
  -- Positive: how many were sold. The function does the subtracting,
  -- so a caller cannot get the sign wrong.
  p_quantity integer,
  p_square_order_id text,
  p_reference text default null
)
returns table (quantity integer, tracked boolean, applied boolean)
language plpgsql
as $$
declare
  v_row stock%rowtype;
  v_movement_id uuid;
  v_delta integer;
begin
  if p_quantity is null or p_quantity <= 0 or p_square_order_id is null then
    select * into v_row from stock
     where variation_id = p_variation_id and location_id = p_location_id;
    return query select coalesce(v_row.quantity, 0), coalesce(v_row.tracked, true), false;
    return;
  end if;

  -- ── CLAIM THE SALE BEFORE TOUCHING THE SHELF ────────────────────
  --
  -- Square sends several order.updated events for one order, and sends
  -- them concurrently. Checking "have we already counted this?" and
  -- then counting it is the classic read-then-write race: two webhooks
  -- both read "no", both decrement, and the shelf is short by one by
  -- lunchtime.
  --
  -- So the claim goes in FIRST, and the unique index from 0067 is what
  -- decides. Whoever inserts the row owns the sale; everybody else
  -- gets nothing back from `returning` and stops. No lock to take, no
  -- window to lose.
  --
  -- quantity_after is filled in at the end, once there is an answer.
  -- Writing a row that is briefly wrong inside a transaction nobody
  -- else can see is the price of making the index the arbiter, and it
  -- is a good price.
  insert into stock_movements
    (variation_id, location_id, delta, quantity_after, reason, reference, actor, square_order_id)
  values
    (p_variation_id, p_location_id, -p_quantity, 0, 'pos', p_reference, 'square', p_square_order_id)
  -- THE `where` IS NOT OPTIONAL. The index in 0067 is partial, and
  -- Postgres will not match a partial index unless the ON CONFLICT
  -- specification repeats its predicate: without it this raises
  -- "there is no unique or exclusion constraint matching the ON
  -- CONFLICT specification" and every single Square sale fails. It
  -- reads like a formality and is load-bearing.
  on conflict (square_order_id, variation_id, location_id)
    where square_order_id is not null
    do nothing
  returning id into v_movement_id;

  if v_movement_id is null then
    -- Counted already. Not an error, and the overwhelmingly common
    -- case: most order.updated events are about something other than
    -- the sale.
    select * into v_row from stock
     where variation_id = p_variation_id and location_id = p_location_id;
    return query select coalesce(v_row.quantity, 0), coalesce(v_row.tracked, true), false;
    return;
  end if;

  -- A variation nobody has ever counted still gets a row, so a first
  -- sale does not need a setup step.
  insert into stock (variation_id, location_id, quantity)
  values (p_variation_id, p_location_id, 0)
  on conflict (variation_id, location_id) do nothing;

  select * into v_row from stock
   where variation_id = p_variation_id and location_id = p_location_id
   for update;

  -- An untracked variation has no number to move. Made-to-order work
  -- and services live here. The claim comes back out: nothing
  -- happened, and a movement row saying otherwise would be a lie in
  -- the ledger.
  if not v_row.tracked then
    delete from stock_movements where id = v_movement_id;
    return query select v_row.quantity, v_row.tracked, false;
    return;
  end if;

  -- ── CLAMPED, NOT REFUSED, AND THIS IS THE REAL DECISION ─────────
  --
  -- adjust_stock refuses a decrement that would go below zero, which
  -- is exactly right when it is being asked to AUTHORISE a sale: you
  -- cannot sell the fourth of three.
  --
  -- This is the opposite situation. The sale has already happened.
  -- Somebody stood at the counter, paid, and walked out with it. If
  -- our count says two and Square sold three, our count was wrong, and
  -- refusing the decrement leaves it wrong for ever while pretending
  -- nothing is amiss. Going to zero is the only honest answer: the
  -- shelf is empty either way.
  --
  -- The movement records what was actually applied rather than what
  -- was asked for, so the ledger still adds up and the gap is visible
  -- to anybody reading it.
  v_delta := -least(p_quantity, v_row.quantity);

  update stock s
     set quantity = s.quantity + v_delta,
         updated_at = now()
   where s.variation_id = p_variation_id
     and s.location_id = p_location_id
  returning s.* into v_row;

  if v_delta = 0 then
    -- It was already at zero. The sale is real but there is nothing to
    -- take off, and a zero-delta movement is noise in a ledger people
    -- read to find out why a number changed.
    delete from stock_movements where id = v_movement_id;
    return query select v_row.quantity, v_row.tracked, false;
    return;
  end if;

  update stock_movements
     set delta = v_delta,
         quantity_after = v_row.quantity
   where id = v_movement_id;

  return query select v_row.quantity, v_row.tracked, true;
end;
$$;

comment on function apply_square_sale is
  'Takes a sale rung on Square hardware off our own count, exactly once per order line. Clamps at zero rather than refusing: the sale already happened, so a count that disagrees was wrong.';
