/**
 * What a Square order actually sold.
 *
 * PURE, AND SEPARATE FROM THE WRITING, because this is the half that
 * is easy to get quietly wrong and impossible to notice: a reading
 * that drops a line, doubles a quantity or counts a refund as a sale
 * produces a stock book that is off by a bit and nobody can say when
 * it started. It takes a payload and returns rows; the function that
 * writes them is somewhere else and does no thinking.
 *
 * WHAT COUNTS AS SOLD, which is most of the care here:
 *
 *   The order has to be COMPLETED. An OPEN order is a tab somebody is
 *   still adding to and a CANCELED one never happened. Square sends
 *   order.updated for all of them, several times each.
 *
 *   A line has to say WHICH variation it is, and there are two ways it
 *   can. A line rung up on Square hardware names a catalogue object. A
 *   line from the website's own checkout, once checkout stopped
 *   needing Square's catalogue, is ad-hoc and carries the variation id
 *   in its metadata instead.
 *
 *   BOTH COUNT, and an earlier version of this comment claimed
 *   otherwise: it said an ad-hoc line had nothing to take off the
 *   shelf because the website had already decremented its own stock
 *   when the order was placed. That was simply not true. Nothing in
 *   the web checkout touches the stock table; a web sale comes off the
 *   shelf here and only here, through this webhook. Reading ad-hoc
 *   lines as "not a sale" would have left the website selling the same
 *   unit for ever.
 *
 *   Returns come off the sale. Square puts them on the order itself
 *   as `returns`, so an order that has been partly refunded is still
 *   one order and still one webhook, and reading only the line items
 *   would hold stock we have given back.
 */

/** Just enough of a Square order to read a sale out of it. */
export interface SquareOrderish {
  id?: string | null;
  state?: string | null;
  locationId?: string | null;
  lineItems?: SquareLineish[] | null;
  returns?: {
    returnLineItems?: SquareLineish[] | null;
  }[] | null;
}

export interface SquareLineish {
  catalogObjectId?: string | null;
  quantity?: string | null;
  /**
   * Where an ad-hoc line keeps the variation id. See buildOrderPricing.
   *
   * Values are nullable because Square's own type says so, and a null
   * in here has to read as "no id" rather than as the string "null".
   */
  metadata?: Record<string, string | null> | null;
}

/**
 * Which variation a line is, however it says so.
 *
 * The catalogue object wins when there is one, because that is Square
 * naming its own object and is not something we wrote. Metadata is the
 * fallback, and is only ever there because our checkout put it there.
 */
function variationIdOf(line: SquareLineish): string | null {
  return line.catalogObjectId || line.metadata?.variation_id || null;
}

export interface SaleLine {
  variationId: string;
  /** Always positive. The caller subtracts. */
  quantity: number;
}

/** Square sends quantities as strings, and sometimes as decimals. */
function count(raw: string | null | undefined): number {
  const n = Number.parseFloat(String(raw ?? "1"));
  if (!Number.isFinite(n) || n <= 0) return 0;
  // A fractional quantity is a weighed item, which this shop does not
  // sell. Rounding up rather than down: half a thing off the shelf is
  // a thing off the shelf.
  return Math.ceil(n);
}

/**
 * The lines a sale should take off our shelf, netted against returns.
 *
 * Grouped by variation rather than returned per line, because one
 * order can list the same variation twice (two separate adds at the
 * till) and the stock movement should be one row saying "three" rather
 * than two rows that have to be added up later.
 */
export function saleLinesFor(order: SquareOrderish): SaleLine[] {
  if (order.state !== "COMPLETED") return [];

  const byVariation = new Map<string, number>();

  for (const line of order.lineItems ?? []) {
    const id = variationIdOf(line);
    if (!id) continue;
    byVariation.set(id, (byVariation.get(id) ?? 0) + count(line.quantity));
  }

  for (const ret of order.returns ?? []) {
    for (const line of ret.returnLineItems ?? []) {
      const id = variationIdOf(line);
      if (!id) continue;
      byVariation.set(id, (byVariation.get(id) ?? 0) - count(line.quantity));
    }
  }

  return [...byVariation.entries()]
    // A line fully returned nets to zero and is not a movement. A
    // negative would mean more returned than sold on this order, which
    // should not happen and is not something to act on by inventing
    // stock.
    .filter(([, quantity]) => quantity > 0)
    .map(([variationId, quantity]) => ({ variationId, quantity }))
    // Stable order, so a replayed webhook writes its movements in the
    // same sequence and two runs of the same order read identically in
    // the ledger.
    .sort((a, b) => a.variationId.localeCompare(b.variationId));
}
