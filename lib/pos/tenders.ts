import { cashRoundingAdjustment, roundCash, sum, type Cents } from "./money";
import type { Tender, TenderType } from "./types";

/**
 * Taking the money, including when it arrives in pieces.
 *
 * SPLIT TENDER IS THE DEFAULT CASE, not an edge one. Two cards, a card
 * and cash, a gift card that does not cover it, three friends paying a
 * third each: a register that treats one payment as normal and the rest
 * as an exception gets the arithmetic wrong somewhere. So everything
 * here is a list of tenders from the start, and a single card payment
 * is simply a list of one.
 *
 * TIPS ARE NOT PART OF THE BALANCE. A tender's `amountCents` is what it
 * pays towards the order; its `tipCents` rides along on top. Folding
 * the two together is how a split bill ends up with the tip
 * double-counted against the total, and how the sales report starts
 * reporting gratuities as revenue.
 */

export interface TenderState {
  /** What the order costs, tip excluded. */
  totalCents: Cents;
  tenders: Tender[];
}

/** Paid towards the order so far. Tips excluded, deliberately. */
export function paidCents(state: TenderState): Cents {
  return sum(state.tenders.map((t) => t.amountCents));
}

export function tipTotalCents(state: TenderState): Cents {
  return sum(state.tenders.map((t) => t.tipCents));
}

/** Still owed. Never negative: an overpayment is change, not a balance. */
export function balanceCents(state: TenderState): Cents {
  return Math.max(0, state.totalCents - paidCents(state));
}

export function isSettled(state: TenderState): boolean {
  return paidCents(state) >= state.totalCents;
}

/**
 * What a cash tender actually does.
 *
 * Handing over $20 for a $13.40 sale is not a $20 payment. It is a
 * $13.40 payment and $6.60 of change, and recording it as $20 would
 * overstate the day's takings by the change in the drawer. Square
 * models this exactly: `buyerSuppliedMoney` and `changeBackMoney`, with
 * the tender amount capped at what was owed.
 *
 * `roundingIncrement` is for currencies that have stopped minting small
 * coins; 0 or 1 means no rounding, which is the US.
 */
export function cashTender(
  state: TenderState,
  buyerSuppliedCents: Cents,
  now: string,
  options: { teamMemberId?: string | null; roundingIncrement?: number; tipCents?: Cents } = {},
): { tender: Tender; changeCents: Cents; roundingCents: Cents; shortCents: Cents } {
  const owed = balanceCents(state);
  const increment = options.roundingIncrement ?? 0;

  // Rounding applies to what is being settled in cash, not to the sale.
  const rounded = roundCash(owed, increment);
  const roundingCents = cashRoundingAdjustment(owed, increment);

  const applied = Math.min(buyerSuppliedCents, rounded);
  const changeCents = Math.max(0, buyerSuppliedCents - rounded);
  // Under-tendered on purpose is legitimate: it is a split, and the
  // rest comes on the next tender.
  const shortCents = Math.max(0, rounded - buyerSuppliedCents);

  const tender: Tender = {
    id: tenderId(),
    type: "CASH",
    amountCents: applied,
    tipCents: options.tipCents ?? 0,
    buyerSuppliedCents,
    changeBackCents: changeCents,
    createdAt: now,
    teamMemberId: options.teamMemberId ?? null,
  };

  return { tender, changeCents, roundingCents, shortCents };
}

/**
 * A card, a gift card, or anything else that pays an exact amount.
 *
 * Capped at the balance, so a $50 gift card against a $20 sale tenders
 * $20 and the card keeps $30 rather than the order recording a
 * windfall.
 */
export function exactTender(
  state: TenderState,
  type: TenderType,
  requestedCents: Cents,
  now: string,
  options: Partial<Omit<Tender, "id" | "type" | "amountCents" | "createdAt">> = {},
): Tender {
  const amount = Math.max(0, Math.min(requestedCents, balanceCents(state)));
  return {
    id: tenderId(),
    type,
    amountCents: amount,
    tipCents: options.tipCents ?? 0,
    createdAt: now,
    teamMemberId: options.teamMemberId ?? null,
    ...(options.cardBrand ? { cardBrand: options.cardBrand } : {}),
    ...(options.cardLast4 ? { cardLast4: options.cardLast4 } : {}),
    ...(options.entryMethod ? { entryMethod: options.entryMethod } : {}),
    ...(options.giftCardLast4 ? { giftCardLast4: options.giftCardLast4 } : {}),
    ...(options.externalType ? { externalType: options.externalType } : {}),
    ...(options.note ? { note: options.note } : {}),
  };
}

/**
 * Split the balance evenly, for "we'll pay a third each".
 *
 * Uses the same largest-remainder rule as everything else, so three
 * ways on $10.00 is 334/333/333 and the parts add to the whole. A
 * register that hands out 333/333/333 is a register that is a cent
 * short every time.
 */
export function splitEvenly(amountCents: Cents, ways: number): Cents[] {
  const n = Math.max(1, Math.trunc(ways));
  const base = Math.floor(amountCents / n);
  const shares = new Array<Cents>(n).fill(base);
  let leftover = amountCents - base * n;
  for (let i = 0; leftover > 0; i = (i + 1) % n) {
    shares[i] += 1;
    leftover -= 1;
  }
  return shares;
}

/**
 * The tip buttons.
 *
 * Percentages are of the pre-tax net, not the total, which is the
 * convention Square's own tipping screen uses and the one that does not
 * quietly ask people to tip on sales tax.
 */
export function tipOptions(
  netSalesCents: Cents,
  percents: readonly number[] = [15, 18, 20, 25],
): { percent: number; amountCents: Cents }[] {
  return percents.map((percent) => ({
    percent,
    amountCents: Math.round((netSalesCents * percent) / 100),
  }));
}

/** The notes and coins to hand back, biggest first. */
export function changeBreakdown(
  changeCents: Cents,
  denominations: readonly Cents[] = [10000, 5000, 2000, 1000, 500, 100, 25, 10, 5, 1],
): { denomination: Cents; count: number }[] {
  let remaining = changeCents;
  const out: { denomination: Cents; count: number }[] = [];
  for (const denomination of denominations) {
    const count = Math.floor(remaining / denomination);
    if (count > 0) {
      out.push({ denomination, count });
      remaining -= count * denomination;
    }
  }
  return out;
}

/**
 * The "quick cash" keys: the round amounts somebody is likely to hand
 * over for this total.
 *
 * Exact first, then the next note up, then the round numbers above it.
 * Deduplicated and capped, because eight buttons is a wall rather than
 * a shortcut.
 */
export function quickCashOptions(owedCents: Cents, limit = 4): Cents[] {
  const options = new Set<Cents>([owedCents]);
  for (const note of [500, 1000, 2000, 5000, 10000]) {
    if (note >= owedCents) options.add(note);
  }
  // The next round $5 and $10 above, for a large total.
  options.add(Math.ceil(owedCents / 500) * 500);
  options.add(Math.ceil(owedCents / 1000) * 1000);
  return [...options]
    .filter((v) => v >= owedCents && v > 0)
    .sort((a, b) => a - b)
    .slice(0, limit);
}

let counter = 0;
function tenderId(): string {
  counter += 1;
  return `tn${counter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
