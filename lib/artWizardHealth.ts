import "server-only";

import { MEDIA_BUCKET } from "@/lib/media";
import { getSupabase } from "@/lib/supabase";

/**
 * Why the wizard will not save.
 *
 * WRITTEN BECAUSE "THAT DIDN'T GO THROUGH" IS NOT AN ANSWER. An artist
 * spends five minutes on a listing, presses Submit, and gets a banner
 * that says it failed and nothing about what failed. There are at
 * least four different things behind that banner and no way to tell
 * them apart from the outside, so they end up emailing the shop and
 * the shop ends up guessing.
 *
 * This checks the prerequisites directly, cheaply, and says which one
 * is missing in words the person reading can act on. The wizard runs
 * it the moment a submit fails, so the banner stops being a dead end.
 *
 * Deliberately read-only. It writes nothing and creates nothing: a
 * diagnostic that fixes things as a side effect is a diagnostic nobody
 * can trust the answer of.
 */

export type WizardHealth =
  | { ok: true }
  | {
      ok: false;
      /** For the logs and for us. */
      reason: "database" | "columns" | "storage";
      /** For the artist, who did nothing wrong and can fix none of these. */
      message: string;
    };

/**
 * The columns the wizard writes, as one probe.
 *
 * `limit(0)` asks Postgres to resolve the column list and return no
 * rows, so this costs nothing and does not depend on there being any
 * products yet. If 0063 or 0064 has not been run, PostgREST answers
 * 42703 or PGRST204 and names the column.
 */
const WIZARD_COLUMNS = "product_type, story, variants, type_fields, sells_retail, retail_state";

export async function checkWizardHealth(): Promise<WizardHealth> {
  const supabase = getSupabase();

  // 1. Is the database there at all.
  try {
    const { error } = await supabase.from("art_products").select("id").limit(1);
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("Wizard health: the database is unreachable:", err);
    return {
      ok: false,
      reason: "database",
      message:
        "The shop cannot reach its database right now, so nothing can be saved. This is on our " +
        "side, not yours. Try again shortly.",
    };
  }

  // 2. Have the wizard's own columns been added.
  try {
    const { error } = await supabase.from("art_products").select(WIZARD_COLUMNS).limit(0);
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("Wizard health: the wizard columns are missing:", err);
    return {
      ok: false,
      reason: "columns",
      message:
        "The shop's database has not been updated for the new product form yet, so a submission " +
        "has nowhere to go. Nothing you entered was wrong. Tell us at info@wearewhoa.com and we " +
        "will run it.",
    };
  }

  // 3. Can photos be stored. Reading the bucket rather than writing to
  //    it: a diagnostic should not leave a test file behind.
  try {
    const { error } = await supabase.storage.getBucket(MEDIA_BUCKET);
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("Wizard health: photo storage is not available:", err);
    return {
      ok: false,
      reason: "storage",
      message:
        "The shop cannot store photos right now, so a listing would arrive with nothing to show. " +
        "This is on our side. Try again shortly, or tell us at info@wearewhoa.com.",
    };
  }

  return { ok: true };
}
