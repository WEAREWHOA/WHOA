/**
 * California sales and use tax rates, as the state publishes them.
 *
 * SOURCE: https://cdtfa.ca.gov/taxes-and-fees/rates.aspx
 * "California City & County Sales & Use Tax Rates (effective October 1,
 * 2026)", read on 28 December 2026 and transcribed whole rather than
 * sampled. Every incorporated city in San Diego County is here: all
 * eighteen of them, plus the countywide rate for everywhere else in
 * the county.
 *
 * THESE GO OUT OF DATE, AND ON A SCHEDULE. District taxes change at
 * the start of a quarter, and a rate that is three months stale is
 * money collected wrongly in one direction or the other. Whoever
 * looks after this should re-read that page each quarter and update
 * the numbers below; EFFECTIVE_FROM is here so it is obvious at a
 * glance how old they are, and lib/salesTax.ts reports it on the
 * screen that shows what was charged.
 *
 * WHY A FILE AND NOT A TAX API. A paid service (Avalara, TaxJar) is
 * the right answer for a shop selling into many states. This one
 * ships from one city and, as things stand, owes tax in one state.
 * Eighteen numbers in a reviewed file beats a dependency, a key and a
 * monthly bill, right up until the day it does not, and the day it
 * does not is the day there is nexus somewhere else.
 */

/** When the rates below took effect, as CDTFA states it. */
export const EFFECTIVE_FROM = "October 1, 2026";

/**
 * The statewide rate, which every Californian pays wherever they are.
 *
 * 7.25%, of which 1.25% is already local city and county tax. District
 * taxes sit on top of this and are what varies by address.
 */
export const CALIFORNIA_BASE_RATE = 0.0725;

/** San Diego County outside any incorporated city. */
export const SAN_DIEGO_COUNTY_RATE = 0.0775;

/** Where the shop is, which is the rate a collected order pays. */
export const SHOP_CITY = "San Diego";

/**
 * Every incorporated city in San Diego County.
 *
 * Keyed on a normalised name (see normaliseCity) so that "LA MESA",
 * "la mesa" and "La  Mesa" all find the same row.
 */
export const SAN_DIEGO_COUNTY_CITY_RATES: Record<string, number> = {
  carlsbad: 0.0775,
  "chula vista": 0.0875,
  coronado: 0.0775,
  "del mar": 0.0875,
  "el cajon": 0.0825,
  encinitas: 0.0775,
  escondido: 0.0875,
  "imperial beach": 0.0875,
  "la mesa": 0.085,
  "lemon grove": 0.0875,
  "national city": 0.0875,
  oceanside: 0.0825,
  poway: 0.0775,
  "san diego": 0.0775,
  "san marcos": 0.0875,
  santee: 0.0775,
  "solana beach": 0.0875,
  vista: 0.0825,
};

/**
 * Unincorporated communities in San Diego County, by the name people
 * actually write in an address field.
 *
 * They are not cities and CDTFA does not list them, so they pay the
 * countywide rate. Listed rather than inferred because an address
 * reading "Ramona, CA" would otherwise fall through to the statewide
 * base and be undercharged: this shop's own county is the one place
 * where getting that wrong is both likely and certain to be wrong.
 */
export const SAN_DIEGO_UNINCORPORATED = [
  "alpine",
  "bonita",
  "borrego springs",
  "bonsall",
  "campo",
  "cardiff",
  "cardiff by the sea",
  "descanso",
  "fallbrook",
  "jamul",
  "julian",
  "lakeside",
  "pine valley",
  "potrero",
  "rainbow",
  "ramona",
  "ranchita",
  "rancho santa fe",
  "san ysidro",
  "spring valley",
  "valley center",
  "warner springs",
];

/** Lower case, single spaces, no punctuation. */
export function normaliseCity(city: string): string {
  return city
    .toLowerCase()
    .replace(/[.,]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
