import "server-only";

import { getSupabase } from "@/lib/supabase";
import type { LineItemStyle } from "@/lib/checkoutOrder";

/**
 * Settings the person running the shop can change, now, from a screen.
 *
 * A narrow thing on purpose. Anything a developer decides belongs in
 * the code; anything that varies between deployments belongs in an
 * environment variable. This is for the third case, where an operator
 * has to be able to change the shop's behaviour without waiting for a
 * deploy, and where the decision has to survive one.
 *
 * Today there is exactly one: which catalogue the shop reads.
 */

export type CatalogueSource = "square" | "ours";

export const CATALOGUE_SOURCE_KEY = "catalogue_source";
export const CHECKOUT_LINE_ITEMS_KEY = "checkout_line_items";
export const SQUARE_CATALOG_PUSH_KEY = "square_catalog_push";

/**
 * How long a read is trusted before asking again.
 *
 * These are read on the request path, by the shop index and by every
 * product page, so reading the row every time would add a round trip
 * to each. Thirty seconds is short enough that pressing the button and
 * reloading shows the change, and long enough that a busy minute is
 * two queries rather than two thousand.
 */
const CACHE_MS = 30_000;

const cache = new Map<string, { value: string | null; at: number }>();

export async function getSetting(key: string): Promise<string | null> {
  const held = cache.get(key);
  if (held && Date.now() - held.at < CACHE_MS) return held.value;

  try {
    const { data, error } = await getSupabase()
      .from("shop_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    if (error) throw new Error(error.message);

    const value = (data as { value: string } | null)?.value ?? null;
    cache.set(key, { value, at: Date.now() });
    return value;
  } catch (err) {
    // FAILS SOFT, AND THE DEFAULT IS THE SAFE ONE. An unreadable
    // setting must not take the shop down, and for the one setting
    // that exists, "we could not tell" and "we have not switched over"
    // want the same answer: carry on as before.
    //
    // Not cached, so a database that comes back answers properly
    // rather than being wrong for the next half minute.
    console.error(`Couldn't read the setting "${key}":`, err);
    return null;
  }
}

export async function setSetting(key: string, value: string, by?: string | null): Promise<void> {
  const { error } = await getSupabase()
    .from("shop_settings")
    .upsert(
      { key, value, updated_at: new Date().toISOString(), updated_by: by ?? null },
      { onConflict: "key" },
    );
  if (error) throw new Error(`Couldn't save the setting "${key}": ${error.message}`);

  // So the next read on this instance sees it rather than waiting out
  // the cache. Other instances wait, which is the cost of caching at
  // all and is why the window is short.
  cache.set(key, { value, at: Date.now() });
}

/**
 * Which catalogue the shop reads.
 *
 * ABSENT MEANS SQUARE, which is what makes this safe to deploy: no
 * shop changes behaviour because the migration ran. The row appears
 * when somebody presses the button.
 */
export async function catalogueSource(): Promise<CatalogueSource> {
  return (await getSetting(CATALOGUE_SOURCE_KEY)) === "ours" ? "ours" : "square";
}

export async function setCatalogueSource(
  source: CatalogueSource,
  by?: string | null,
): Promise<void> {
  await setSetting(CATALOGUE_SOURCE_KEY, source, by);
}

/**
 * How checkout describes a line to Square.
 *
 * ABSENT MEANS CATALOG, for the same reason the one above defaults to
 * Square: nothing changes behaviour by being deployed. This one
 * decides how money is charged, so it changes only when somebody has
 * looked at the evidence and pressed the button.
 */
export async function checkoutLineItemStyle(): Promise<LineItemStyle> {
  return (await getSetting(CHECKOUT_LINE_ITEMS_KEY)) === "adhoc" ? "adhoc" : "catalog";
}

export async function setCheckoutLineItemStyle(
  style: LineItemStyle,
  by?: string | null,
): Promise<void> {
  await setSetting(CHECKOUT_LINE_ITEMS_KEY, style, by);
}

/**
 * Whether our products are still pushed out to Square.
 *
 * DEFAULTS TO ON, unlike the other two, and the asymmetry is on
 * purpose. The others default to the old behaviour because switching
 * them changes what customers are shown and charged. This one defaults
 * to the behaviour that keeps the shop floor working: a Square
 * Terminal cannot ring up something it has never heard of, so a
 * product made in the portal has to reach Square until the register is
 * ours. Turning it off is the last step of the move, not the first.
 *
 * A SETTING RATHER THAN THE ENVIRONMENT VARIABLE the plan named. An
 * env var needs a deploy to change, and the two switches before this
 * one both earned their keep by being reversible in one press. Three
 * switches that work three ways would be worse than one deviation
 * written down.
 */
export async function squareCatalogPushOn(): Promise<boolean> {
  return (await getSetting(SQUARE_CATALOG_PUSH_KEY)) !== "off";
}

export async function setSquareCatalogPush(on: boolean, by?: string | null): Promise<void> {
  await setSetting(SQUARE_CATALOG_PUSH_KEY, on ? "on" : "off", by);
}

/** For tests and for a setting changed by something other than us. */
export function forgetCachedSettings(): void {
  cache.clear();
}
