/**
 * Money, in whole cents, and the one hard problem that comes with it.
 *
 * Everything here is an integer. No floats touch a price: 0.1 + 0.2 is
 * not 0.3 and a till that is a cent out at the end of the day is a till
 * nobody trusts. Square's own API is integer minor units for the same
 * reason, so this matches it end to end.
 *
 * THE HARD PROBLEM IS APPORTIONMENT. A $10 discount across three items,
 * or sales tax across a basket, has to be split into parts that add back
 * up to exactly the whole. Rounding each share on its own does not: three
 * shares of 333.33 cents round to 333 and sum to 999, and the missing
 * cent turns up later as a total that does not match its own lines.
 *
 * `allocate` below is the answer, and it is the function the rest of the
 * POS is built on. See its comment.
 */

/** Cents. Always an integer, always non-negative unless stated. */
export type Cents = number;

export function dollars(amount: number): Cents {
  return Math.round(amount * 100);
}

export function formatMoney(cents: Cents): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

/** Plain, so a total is never a float that looks like one. */
export function sum(values: readonly Cents[]): Cents {
  return values.reduce((total, v) => total + v, 0);
}

/**
 * A percentage of an amount, rounded half-up.
 *
 * Half-up rather than banker's rounding because that is what Square
 * does and what a receipt is expected to show: 8.75% of $12.99 is
 * 113.6625 cents, and every till in the world prints 114.
 */
export function percentOf(amount: Cents, percent: number): Cents {
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.round((amount * percent) / 100);
}

/**
 * Split `total` across `weights` so the parts sum to exactly `total`.
 *
 * THE LARGEST REMAINDER METHOD. Each share gets its exact floor, which
 * always leaves a few cents over; those cents go one each to the shares
 * with the largest fractional parts, which is the fairest order and,
 * more importantly, a deterministic one. Ties break towards the earlier
 * line so the same basket always allocates the same way, receipt after
 * receipt.
 *
 * This is how a $10 discount lands on three $9.99 items as 334/333/333
 * rather than 333/333/333 and a cent that belongs to nobody.
 *
 * Guarantees, and they are worth stating because the rest of the engine
 * relies on every one of them:
 *   - the result has the same length as `weights`
 *   - the result sums to exactly `total`
 *   - a zero weight gets zero
 *   - no share exceeds its own weight when total <= sum(weights), so a
 *     discount can never make a line negative
 *   - weights that are all zero return all zeros rather than dividing by
 *     nothing
 */
export function allocate(total: Cents, weights: readonly Cents[]): Cents[] {
  const n = weights.length;
  if (n === 0) return [];
  if (total === 0) return new Array<Cents>(n).fill(0);

  const weightTotal = sum(weights);
  if (weightTotal <= 0) return new Array<Cents>(n).fill(0);

  const shares = new Array<Cents>(n).fill(0);
  const remainders: { index: number; fraction: number }[] = [];
  let allocated = 0;

  for (let i = 0; i < n; i++) {
    const exact = (total * weights[i]) / weightTotal;
    const whole = Math.floor(exact);
    shares[i] = whole;
    allocated += whole;
    remainders.push({ index: i, fraction: exact - whole });
  }

  // The leftover, one cent at a time, biggest fraction first. Stable on
  // ties so this is reproducible rather than merely correct.
  let leftover = total - allocated;
  remainders.sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; leftover > 0 && i < remainders.length; i++) {
    shares[remainders[i].index] += 1;
    leftover -= 1;
  }

  // A negative total (a reversal) sheds its leftover the same way.
  for (let i = 0; leftover < 0 && i < remainders.length; i++) {
    shares[remainders[i].index] -= 1;
    leftover += 1;
  }

  return shares;
}

/**
 * The tax baked into a price that already includes it.
 *
 * An inclusive tax is not `price * rate`. The price IS the total, so the
 * tax is the part of it the rate accounts for: at 10%, $11.00 inclusive
 * holds $1.00 of tax, not $1.10. Getting this backwards overcharges on
 * every inclusive-tax line, which is most of them outside the US.
 */
export function taxIncludedIn(amountWithTax: Cents, percent: number): Cents {
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.round((amountWithTax * percent) / (100 + percent));
}

/**
 * Cash rounding, for places that have stopped minting small coins.
 *
 * Only ever applied to the cash total, never to the recorded sale: the
 * order still owes what it owes and the rounding is its own line, which
 * is how Square models it (`roundingAdjustment`) and how a till
 * reconciles at the end of the night.
 *
 * `increment` is in cents: 5 for nickel rounding, 0 for none.
 */
export function roundCash(amount: Cents, increment: number): Cents {
  if (!increment || increment <= 1) return amount;
  return Math.round(amount / increment) * increment;
}

/** What the rounding cost or gave, as its own figure for the drawer. */
export function cashRoundingAdjustment(amount: Cents, increment: number): Cents {
  return roundCash(amount, increment) - amount;
}
