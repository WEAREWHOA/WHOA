import { allocate, sum, type Cents } from "./money";
import type { PosOrder, PosReturn, PosReturnLine, TenderType } from "./types";

/**
 * Giving money back.
 *
 * THE RULE THAT MAKES THIS HARD: a refund has to reverse what was
 * actually charged, not recompute it. If a basket had a $10 order
 * discount spread across three items, refunding one item must give back
 * that item's share of the discount too, or the shop refunds more than
 * it took. The pricing engine already apportioned every discount, tax
 * and service charge down to the line, so a return reads those figures
 * back rather than doing the sum again. That is the whole design.
 *
 * PART OF A LINE IS A PROPORTION OF IT. Returning two of three is
 * two-thirds of that line's total, including its tax and its share of
 * the discount, allocated the same way so the parts still add up.
 *
 * MONEY GOES BACK THE WAY IT CAME. A sale paid half in cash and half on
 * a card refunds half to each, because the card network will not accept
 * a refund larger than its own capture and because handing back cash
 * for a card sale is how a till goes missing.
 */

export interface ReturnRequest {
  /** Which lines, and how many of each. */
  lines: { sourceLineUid: string; quantity: number; restock: boolean }[];
  reason: string;
  teamMemberId: string | null;
}

export interface ReturnQuote {
  lines: PosReturnLine[];
  subtotalCents: Cents;
  taxCents: Cents;
  totalCents: Cents;
  /** How the refund is split back across the original tenders. */
  tenders: { tenderId: string; type: TenderType; amountCents: Cents }[];
  problems: string[];
}

/** How many of a line are still refundable, after earlier returns. */
export function refundableQuantity(order: PosOrder, lineUid: string): number {
  const line = order.ticket.lines.find((l) => l.uid === lineUid);
  if (!line) return 0;
  const alreadyReturned = sum(
    order.returns.flatMap((r) =>
      r.lines.filter((rl) => rl.sourceLineUid === lineUid).map((rl) => rl.quantity),
    ),
  );
  return Math.max(0, line.quantity - alreadyReturned);
}

/** The total already refunded against this order. */
export function refundedCents(order: PosOrder): Cents {
  return sum(order.returns.map((r) => r.totalCents));
}

/**
 * Work out a refund without performing it.
 *
 * Returns the problems rather than throwing, so the screen can grey out
 * the button and say why, which is more use to somebody holding a
 * receipt than an exception.
 */
export function quoteReturn(order: PosOrder, request: ReturnRequest): ReturnQuote {
  const problems: string[] = [];
  const lines: PosReturnLine[] = [];
  let subtotal: Cents = 0;
  let tax: Cents = 0;

  for (const wanted of request.lines) {
    if (wanted.quantity <= 0) continue;

    const priced = order.priced.lines.find((l) => l.uid === wanted.sourceLineUid);
    const original = order.ticket.lines.find((l) => l.uid === wanted.sourceLineUid);
    if (!priced || !original) {
      problems.push("One of those lines is not on this sale.");
      continue;
    }

    const available = refundableQuantity(order, wanted.sourceLineUid);
    if (wanted.quantity > available) {
      problems.push(
        available === 0
          ? `"${priced.name}" has already been refunded.`
          : `Only ${available} of "${priced.name}" can still be refunded.`,
      );
      continue;
    }

    // The line, split once into one share per unit, then read from
    // where the last refund stopped.
    //
    // THE OFFSET IS THE WHOLE POINT. Allocating three units of a $75.01
    // line gives 2501/2500/2500, and a refund that always takes the
    // first share hands back 2501 three times: a cent more than the
    // shop ever took. Starting at `alreadyReturned` walks the same
    // shares in order, so however a line is refunded -- all at once,
    // one at a time, or two then one -- the parts add to exactly the
    // line.
    const alreadyReturned = original.quantity - available;
    const lineNet = priced.totalCents - priced.taxCents;
    const netShares = allocate(lineNet, splitWeights(original.quantity));
    const taxShares = allocate(priced.taxCents, splitWeights(original.quantity));
    const take = <T,>(shares: T[]) => shares.slice(alreadyReturned, alreadyReturned + wanted.quantity);

    const lineSubtotal = sum(take(netShares));
    const lineTax = sum(take(taxShares));

    subtotal += lineSubtotal;
    tax += lineTax;

    lines.push({
      sourceLineUid: wanted.sourceLineUid,
      name: priced.name,
      quantity: wanted.quantity,
      amountCents: lineSubtotal + lineTax,
      restock: wanted.restock,
    });
  }

  const total = subtotal + tax;

  // Never give back more than is left on the sale, whatever the lines
  // say: a rounding quirk compounding across several partial refunds
  // must not end with the shop paying out more than it took.
  const alreadyRefunded = refundedCents(order);
  const maxRefundable = Math.max(0, order.priced.totalCents - alreadyRefunded);
  if (total > maxRefundable) {
    problems.push("That is more than is left to refund on this sale.");
  }

  return {
    lines,
    subtotalCents: subtotal,
    taxCents: tax,
    totalCents: total,
    tenders: splitAcrossTenders(order, Math.min(total, maxRefundable)),
    problems,
  };
}

/**
 * Split a refund back across the tenders that paid.
 *
 * In proportion to what each one covered, and capped at what each one
 * actually took after earlier refunds, so three partial refunds against
 * a split bill can never push one card past its own capture.
 */
function splitAcrossTenders(
  order: PosOrder,
  amountCents: Cents,
): { tenderId: string; type: TenderType; amountCents: Cents }[] {
  if (amountCents <= 0) return [];

  const headroom = order.tenders.map((tender) => {
    const already = sum(
      order.returns.flatMap((r) =>
        r.tenders.filter((rt) => rt.tenderId === tender.id).map((rt) => rt.amountCents),
      ),
    );
    return Math.max(0, tender.amountCents - already);
  });

  const shares = allocate(Math.min(amountCents, sum(headroom)), headroom);

  return order.tenders
    .map((tender, i) => ({ tenderId: tender.id, type: tender.type, amountCents: shares[i] }))
    .filter((t) => t.amountCents > 0);
}

/** Equal weights, so allocate splits a line evenly across its units. */
function splitWeights(quantity: number): Cents[] {
  return new Array<Cents>(Math.max(1, quantity)).fill(1);
}

export function commitReturn(
  order: PosOrder,
  quote: ReturnQuote,
  request: ReturnRequest,
  now: string,
  id: string,
): { order: PosOrder; refund: PosReturn } {
  const refund: PosReturn = {
    id,
    orderId: order.id,
    lines: quote.lines,
    tenders: quote.tenders,
    subtotalCents: quote.subtotalCents,
    taxCents: quote.taxCents,
    totalCents: quote.totalCents,
    reason: request.reason,
    createdAt: now,
    teamMemberId: request.teamMemberId,
  };

  const returns = [...order.returns, refund];
  const refundedTotal = sum(returns.map((r) => r.totalCents));

  return {
    order: {
      ...order,
      returns,
      state: refundedTotal >= order.priced.totalCents ? "REFUNDED" : "PARTIALLY_REFUNDED",
    },
    refund,
  };
}

/** Everything on the sale, for the "refund the lot" button. */
export function wholeOrderRequest(order: PosOrder, reason: string, teamMemberId: string | null): ReturnRequest {
  return {
    lines: order.ticket.lines
      .map((line) => ({
        sourceLineUid: line.uid,
        quantity: refundableQuantity(order, line.uid),
        restock: true,
      }))
      .filter((l) => l.quantity > 0),
    reason,
    teamMemberId,
  };
}
