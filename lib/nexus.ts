/**
 * How close the shop is to owing sales tax somewhere new.
 *
 * WHY THIS EXISTS. A seller only has to collect in a state where it
 * has nexus: a physical presence, or enough sales to cross that
 * state's economic threshold. Below that there is no obligation, and
 * collecting anyway means holding money you are not registered to
 * remit.
 *
 * The rule is not the hard part. The watching is. Nobody tracks sales
 * by state by hand, so the first sign of crossing a threshold is
 * usually a letter from a state nobody had thought about, by which
 * time the tax is owed and was never collected. Every order already
 * records where it went; this adds them up.
 *
 * MEASURED OVER TWO CALENDAR YEARS, because that is how the
 * thresholds are written: "in the current or preceding calendar
 * year". A state crossed last year counts this year even if this
 * year is quiet.
 *
 * NOT ADVICE, AND NOT A TRIGGER. It changes nothing by itself. It
 * puts a number in front of a person early enough for them to ask
 * somebody who knows, which is the whole job.
 *
 * Pure. The rows come from the caller.
 */

/** One state's threshold, as that state writes it. */
export interface Threshold {
  /** Gross sales into the state, in cents, in one calendar year. */
  salesCents: number;
  /**
   * Separate transaction count, where the state still has one.
   *
   * Several have repealed theirs since 2018 and more may. A state
   * with none sets this to null rather than to a big number, so the
   * difference between "no rule" and "a high rule" stays visible.
   */
  transactions: number | null;
}

/**
 * The common case, and the one to assume for a state not listed.
 *
 * $100,000 is the most widespread threshold. It is NOT universal:
 * some states are higher, a few count transactions as well, and they
 * change. Listing the exceptions we know and defaulting the rest is
 * honest about which numbers have been checked; the report says when
 * it is using the default so nobody mistakes it for a verified one.
 */
export const DEFAULT_THRESHOLD: Threshold = { salesCents: 100_000_00, transactions: null };

/**
 * Where we are, which is never a nexus question for ourselves: there
 * is already a physical presence here and tax is already collected.
 */
export const HOME_STATE = "CA";

/**
 * How close is close enough to be worth saying.
 *
 * Not 100%, because by the time a threshold is crossed the
 * obligation has already started and the question has stopped being
 * "should we look into this". Three quarters leaves room to register
 * before it matters.
 */
export const WARN_AT = 0.75;

export interface StateSales {
  state: string;
  /** Gross sales into that state this calendar year, in cents. */
  thisYearCents: number;
  /** And last, because thresholds read "current or preceding". */
  lastYearCents: number;
  thisYearOrders: number;
  lastYearOrders: number;
}

export type NexusStanding = "over" | "close" | "clear";

export interface NexusRow extends StateSales {
  standing: NexusStanding;
  threshold: Threshold;
  /** True when no threshold was held for this state and the default was used. */
  assumedThreshold: boolean;
  /** The larger of the two years, as a fraction of the threshold. */
  fraction: number;
  /** A sentence for the screen. */
  note: string;
}

export function assessNexus(
  sales: StateSales[],
  thresholds: Record<string, Threshold> = {},
): NexusRow[] {
  return sales
    .filter((row) => row.state && row.state !== HOME_STATE)
    .map((row) => {
      const known = thresholds[row.state];
      const threshold = known ?? DEFAULT_THRESHOLD;

      // The worse of the two years, because either one crossing is
      // what creates the obligation.
      const worstSales = Math.max(row.thisYearCents, row.lastYearCents);
      const worstOrders = Math.max(row.thisYearOrders, row.lastYearOrders);

      const overSales = worstSales >= threshold.salesCents;
      const overOrders = threshold.transactions !== null && worstOrders >= threshold.transactions;
      const fraction = threshold.salesCents > 0 ? worstSales / threshold.salesCents : 0;

      const standing: NexusStanding = overSales || overOrders
        ? "over"
        : fraction >= WARN_AT
          ? "close"
          : "clear";

      return {
        ...row,
        threshold,
        assumedThreshold: !known,
        fraction,
        standing,
        note: noteFor(row.state, standing, overOrders, !known),
      };
    })
    // Worst first: the states somebody has to do something about are
    // the ones at the top, not the ones alphabetically first.
    .sort((a, b) => b.fraction - a.fraction || b.thisYearCents - a.thisYearCents);
}

function noteFor(
  state: string,
  standing: NexusStanding,
  overOrders: boolean,
  assumed: boolean,
): string {
  const caveat = assumed
    ? ` This uses the common $100,000 threshold; ${state}'s own may differ, so check it.`
    : "";

  if (standing === "over") {
    return (
      `Past ${state}'s threshold${overOrders ? " on order count" : ""}. ` +
      `Tax is probably owed there and is not being collected. Ask your accountant about ` +
      `registering.${caveat}`
    );
  }
  if (standing === "close") {
    return `Approaching ${state}'s threshold. Worth raising before it is crossed.${caveat}`;
  }
  return `Well under ${state}'s threshold. Nothing to do.${caveat}`;
}

/** Anything worth a person's attention, which is usually nothing. */
export function needsAttention(rows: NexusRow[]): NexusRow[] {
  return rows.filter((row) => row.standing !== "clear");
}
