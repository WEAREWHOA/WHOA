import {
  CALIFORNIA_BASE_RATE,
  EFFECTIVE_FROM,
  normaliseCity,
  SAN_DIEGO_COUNTY_CITY_RATES,
  SAN_DIEGO_COUNTY_RATE,
  SAN_DIEGO_UNINCORPORATED,
  SHOP_CITY,
} from "@/lib/californiaTaxRates";

/**
 * What sales tax an order owes.
 *
 * WRITTEN AGAINST THE RULES THE SHOP GAVE, which are California's for
 * a seller based in San Diego:
 *
 *   Shipped inside San Diego County. The full rate for the delivery
 *   address: the 7.25% statewide base plus whatever district tax that
 *   city adds.
 *
 *   Shipped elsewhere in California. The 7.25% base, which is
 *   origin-based and tied to San Diego. The destination's own district
 *   tax is owed as well only once total California sales pass $500,000
 *   in this or last calendar year, or where there is a physical
 *   presence in that district. Neither is true today, so the base
 *   alone, and `districtTaxStatewide` turns the other behaviour on the
 *   day it becomes true.
 *
 *   Shipped outside California. Nothing, unless there is nexus in the
 *   buyer's state, from physical presence or from crossing that
 *   state's economic threshold. There is none today, so `nexusStates`
 *   is empty and is where one goes when there is.
 *
 *   Collected in the shop. San Diego's rate, because the sale happens
 *   over the counter in San Diego.
 *
 * WHAT THIS IS NOT. It is not tax advice and it does not know what is
 * owed; it applies the rules it was given to the rates CDTFA
 * publishes. Two things need a person rather than this file: the day
 * either threshold above is crossed, and the quarterly rate changes.
 * See lib/californiaTaxRates.ts.
 *
 * POSTAGE IS NOT TAXED, which the shipping service charge already
 * said in lib/checkoutOrder.ts and this agrees with: in California,
 * delivery charged separately and at actual cost is not taxable. Tax
 * is on the merchandise, after any discount.
 *
 * Pure. No database, no network, no Square.
 */

export interface TaxAddress {
  /** ISO-3166 alpha-2. Absent is treated as the US. */
  country?: string | null;
  /** Two letters for the US. */
  state?: string | null;
  city?: string | null;
  zip?: string | null;
}

export interface TaxSettings {
  /**
   * True once California sales pass $500,000 in this or the preceding
   * calendar year, or where there is a physical presence outside San
   * Diego County. Then the destination's district tax is owed on
   * every Californian order, not just the local ones.
   */
  districtTaxStatewide?: boolean;
  /**
   * States other than California where there is nexus, with the rate
   * to charge. Empty until there is. A state here is a decision
   * somebody made, not something this file can work out.
   */
  nexusStates?: Record<string, number>;
}

export interface TaxDecision {
  /** The rate applied, as a fraction. 0.0775 is 7.75%. */
  rate: number;
  /** What the rate was applied to: merchandise after discount, in cents. */
  basisCents: number;
  /** Rounded to the cent, half up, which is how money is quoted. */
  taxCents: number;
  /**
   * Why this rate, in a sentence somebody can check.
   *
   * KEPT ON THE DECISION rather than worked out again for display.
   * When a customer asks why they were charged 8.75%, the answer has
   * to be the reason the code actually used, not a second guess at
   * it written later for a receipt.
   */
  reason: string;
  /** Which published rates this used, so a stale table is visible. */
  ratesEffectiveFrom: string;
}

/** How the order reaches the customer, which changes which rate applies. */
export type Fulfilment = "ship" | "pickup";

export function salesTaxFor({
  address,
  merchandiseCents,
  method = "ship",
  settings = {},
}: {
  address?: TaxAddress | null;
  /** Merchandise after discount, before postage. */
  merchandiseCents: number;
  method?: Fulfilment;
  settings?: TaxSettings;
}): TaxDecision {
  const basisCents = Math.max(0, Math.round(merchandiseCents));
  const decide = (rate: number, reason: string): TaxDecision => ({
    rate,
    basisCents,
    // Half up on the cent. Math.round does that for positives, and a
    // basis clamped at zero above means there are no negatives here.
    taxCents: Math.round(basisCents * rate),
    reason,
    ratesEffectiveFrom: EFFECTIVE_FROM,
  });

  // ── COLLECTED OVER THE COUNTER ──────────────────────────────────
  //
  // The sale happens in the shop whatever the customer's address
  // says, so it pays the shop's rate. Checked before anything about
  // the address, because a collected order may not have one at all.
  if (method === "pickup") {
    return decide(rateForCity(SHOP_CITY), `Collected in ${SHOP_CITY}`);
  }

  const country = (address?.country ?? "US").trim().toUpperCase() || "US";
  if (country !== "US") {
    return decide(0, "Shipped outside the United States");
  }

  const state = (address?.state ?? "").trim().toUpperCase();

  // ── OUTSIDE CALIFORNIA ──────────────────────────────────────────
  if (state && state !== "CA") {
    const nexus = settings.nexusStates?.[state];
    return nexus
      ? decide(nexus, `Shipped to ${state}, where we have nexus`)
      : decide(0, `Shipped to ${state}, where we have no nexus`);
  }

  // No state at all on a US address. Taxed as California rather than
  // as nothing: an address that cannot be read is far more likely to
  // be a local one typed carelessly than a deliberate out-of-state
  // sale, and undercharging is the error that costs money later.
  if (!state) {
    return decide(
      rateForCity(SHOP_CITY),
      "No state on the address, so charged at the shop's own rate",
    );
  }

  // ── INSIDE CALIFORNIA ───────────────────────────────────────────
  const city = normaliseCity(address?.city ?? "");
  const local = sanDiegoCountyRate(city);

  if (local !== null) {
    return decide(local, `Shipped to ${address?.city?.trim() || "San Diego County"}`);
  }

  if (settings.districtTaxStatewide) {
    // The threshold has been crossed, so the destination's own
    // district tax is owed. We hold rates for San Diego County only,
    // and this address is not in it, so the honest answer is the base
    // rate and a note that somebody has to extend the table.
    return decide(
      CALIFORNIA_BASE_RATE,
      `Shipped to ${address?.city?.trim() || "California"}: district tax is now owed statewide ` +
        `but no rate is held for this city, so only the ${pct(CALIFORNIA_BASE_RATE)} base was charged`,
    );
  }

  return decide(
    CALIFORNIA_BASE_RATE,
    `Shipped elsewhere in California, so the ${pct(CALIFORNIA_BASE_RATE)} statewide rate`,
  );
}

/**
 * The rate for a San Diego County address, or null for anywhere else.
 *
 * Null rather than a default, so the caller decides what "not here"
 * means. A default would make an unknown Californian city look like a
 * San Diego one.
 */
export function sanDiegoCountyRate(normalisedCity: string): number | null {
  if (!normalisedCity) return null;
  const city = SAN_DIEGO_COUNTY_CITY_RATES[normalisedCity];
  if (city !== undefined) return city;
  // An unincorporated community pays the countywide rate.
  if (SAN_DIEGO_UNINCORPORATED.includes(normalisedCity)) return SAN_DIEGO_COUNTY_RATE;
  return null;
}

/** The rate for one of our own cities, falling back to the county. */
function rateForCity(city: string): number {
  return SAN_DIEGO_COUNTY_CITY_RATES[normaliseCity(city)] ?? SAN_DIEGO_COUNTY_RATE;
}

/** 0.0875 as "8.75%", with no trailing zeroes. */
export function pct(rate: number): string {
  return `${Number((rate * 100).toFixed(4))}%`;
}
