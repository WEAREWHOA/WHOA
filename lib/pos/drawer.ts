import { sum, type Cents } from "./money";
import type { DrawerEvent, DrawerShift } from "./types";

/**
 * The cash drawer, and whether it balances.
 *
 * THE ONLY QUESTION THIS ANSWERS is "how much cash should be in there,
 * and how much is". Everything else is bookkeeping towards it:
 *
 *   expected = opening float
 *            + cash taken
 *            - cash refunded
 *            + paid in      (change run, owner's float top-up)
 *            - paid out     (the window cleaner, a taxi, petty cash)
 *
 *   over/short = counted - expected
 *
 * Short means money is missing. Over is not good news either: it
 * usually means a sale was rung up wrong. Both want investigating,
 * which is why this reports the signed difference rather than an
 * absolute one.
 *
 * Mirrors Square's CashDrawerShift (openedCashMoney, cashPaymentMoney,
 * cashRefundsMoney, cashPaidInMoney, cashPaidOutMoney,
 * expectedCashMoney, closedCashMoney) so it maps across unchanged.
 *
 * A NO_SALE is recorded with a zero amount. Opening the drawer without
 * a sale is the single most useful thing to be able to audit, so it is
 * an event in its own right rather than nothing at all.
 */

export function openDrawer(
  openingCents: Cents,
  now: string,
  openedBy: string | null,
  id: string,
): DrawerShift {
  return {
    id,
    state: "OPEN",
    openedAt: now,
    closedAt: null,
    openingCents,
    countedCents: null,
    events: [
      {
        id: `${id}-open`,
        type: "OPENED",
        amountCents: openingCents,
        description: "Opening float",
        createdAt: now,
        teamMemberId: openedBy,
      },
    ],
    openedBy,
    closedBy: null,
    note: null,
  };
}

export function recordEvent(shift: DrawerShift, event: DrawerEvent): DrawerShift {
  return { ...shift, events: [...shift.events, event] };
}

function totalOf(shift: DrawerShift, type: DrawerEvent["type"]): Cents {
  return sum(shift.events.filter((e) => e.type === type).map((e) => e.amountCents));
}

export interface DrawerTotals {
  openingCents: Cents;
  cashSalesCents: Cents;
  cashRefundsCents: Cents;
  paidInCents: Cents;
  paidOutCents: Cents;
  expectedCents: Cents;
  countedCents: Cents | null;
  /** counted - expected. Positive is over, negative is short. */
  differenceCents: Cents | null;
  noSaleCount: number;
}

export function drawerTotals(shift: DrawerShift): DrawerTotals {
  const cashSales = totalOf(shift, "CASH_SALE");
  const cashRefunds = totalOf(shift, "CASH_REFUND");
  const paidIn = totalOf(shift, "PAID_IN");
  const paidOut = totalOf(shift, "PAID_OUT");

  const expected = shift.openingCents + cashSales - cashRefunds + paidIn - paidOut;

  return {
    openingCents: shift.openingCents,
    cashSalesCents: cashSales,
    cashRefundsCents: cashRefunds,
    paidInCents: paidIn,
    paidOutCents: paidOut,
    expectedCents: expected,
    countedCents: shift.countedCents,
    differenceCents: shift.countedCents === null ? null : shift.countedCents - expected,
    noSaleCount: shift.events.filter((e) => e.type === "NO_SALE").length,
  };
}

export function closeDrawer(
  shift: DrawerShift,
  countedCents: Cents,
  now: string,
  closedBy: string | null,
  note: string | null = null,
): DrawerShift {
  const closed: DrawerShift = {
    ...shift,
    state: "CLOSED",
    closedAt: now,
    countedCents,
    closedBy,
    note,
  };
  return recordEvent(closed, {
    id: `${shift.id}-close`,
    type: "CLOSED",
    amountCents: countedCents,
    description: "Counted at close",
    createdAt: now,
    teamMemberId: closedBy,
  });
}

/**
 * What to count, note by note.
 *
 * A count sheet rather than a single box, because asking somebody to
 * type one number at the end of a shift is asking them to guess. The
 * denominations are US; the total is whatever the counts add up to.
 */
export const COUNT_DENOMINATIONS: readonly { cents: Cents; label: string }[] = [
  { cents: 10000, label: "$100" },
  { cents: 5000, label: "$50" },
  { cents: 2000, label: "$20" },
  { cents: 1000, label: "$10" },
  { cents: 500, label: "$5" },
  { cents: 100, label: "$1" },
  { cents: 25, label: "25¢" },
  { cents: 10, label: "10¢" },
  { cents: 5, label: "5¢" },
  { cents: 1, label: "1¢" },
];

export function countSheetTotal(counts: Record<string, number>): Cents {
  return COUNT_DENOMINATIONS.reduce(
    (total, d) => total + d.cents * Math.max(0, Math.trunc(counts[String(d.cents)] ?? 0)),
    0,
  );
}
