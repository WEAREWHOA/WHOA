import "server-only";

import { wizardColumnFailure } from "@/lib/artCollective";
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
      reason: "database" | "columns" | "storage" | "schema-cache";
      /** For the artist, who did nothing wrong and can fix none of these. */
      message: string;
      /**
       * For whoever runs the shop: the one line that fixes it.
       *
       * Kept apart from `message` because they are read by different
       * people. An artist does not need to be told about PostgREST;
       * the person who can clear it needs to be told exactly what to
       * run, and finding that out should not cost them a round trip
       * through us.
       */
      fix?: string;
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

  // 3. CAN IT ACTUALLY WRITE THEM. The check above is a SELECT, and a
  //    SELECT was never the thing that broke: PostgREST serves reads
  //    from the database and validates WRITES against a cached copy of
  //    the schema. Straight after a migration that cache can still be
  //    the old one, so every column reads fine and every insert is
  //    refused with PGRST204. This page said everything was healthy
  //    and the submit failed anyway, which is the one outcome a health
  //    check exists to prevent.
  const write = await probeWrite();
  if (write) return write;

  // 4. Can photos be stored. Reading the bucket rather than writing to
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

/**
 * Try to write, and make sure it cannot succeed.
 *
 * A DELIBERATELY DOOMED INSERT, which deserves justifying. The only
 * way to find out what PostgREST's write path thinks the schema looks
 * like is to give it something to write; a SELECT asks a different
 * question and has been answering it happily while submissions
 * failed.
 *
 * It cannot leave anything behind. `ambassador_code` is a foreign key
 * onto ambassadors(code), and no ambassador has this code, so Postgres
 * rejects the row every time. What matters is WHICH rejection comes
 * back:
 *
 *   23503   the foreign key. Every column was understood, the write
 *           path is healthy, and the insert died for the reason we
 *           arranged. This is the pass.
 *
 *   PGRST204 / schema cache   PostgREST refused it before Postgres
 *           ever saw it, because its cached schema does not have one
 *           of these columns. Reads will still work. This is the
 *           failure that was reported as "run the migration" to
 *           somebody who had just run it.
 *
 *   42703   the column genuinely is not there.
 *
 * Returns nothing when the write path is fine.
 */
async function probeWrite(): Promise<WizardHealth | null> {
  const { error } = await getSupabase()
    .from("art_products")
    .insert({
      // No ambassador has this code, so the foreign key refuses the
      // row. Named rather than random so anybody reading a log can see
      // at a glance that it was us and not a real submission.
      ambassador_code: "__WHOA_HEALTH_CHECK__",
      name: "health check",
      price_cents: 0,
      // IT MUST WRITE EVERY COLUMN THE REAL SUBMISSION WRITES, and the
      // one time this list drifted from submitWizardProduct's it cost
      // three rounds of diagnosis. The real insert was sending
      // size_stock, from a migration this shop had never run; this
      // probe was not, so the probe passed cheerfully while every
      // submission was refused, and the check built to name the broken
      // column reported the write path as healthy. If you add a column
      // to the row in submitWizardProduct, add it here in the same
      // change.

      // Every column the real submission writes that a migration
      // added, because a cache can be missing any one of them.
      product_type: "original",
      story: null,
      materials: null,
      care: null,
      one_of_one: false,
      variants: [],
      type_fields: {},
      weight_grams: null,
      package_cm: null,
      processing_days: null,
      fragile: false,
      sells_online: true,
      sells_retail: false,
      promos_opt_in: false,
      sku_seq: null,
      retail_state: "NOT_RETAIL",
    });

  // No error at all would mean the foreign key is gone and we have
  // just written a row. Say so loudly rather than quietly passing.
  if (!error) {
    console.error("Wizard health: the doomed insert SUCCEEDED. A health check row now exists.");
    return {
      ok: false,
      reason: "database",
      message:
        "The shop's database is not shaped the way it should be. Nothing you entered was wrong. " +
        "Tell us at info@wearewhoa.com.",
    };
  }

  const kind = wizardColumnFailure(error);
  if (kind === "stale-cache") {
    console.error("Wizard health: PostgREST's schema cache is stale:", error.message);
    return {
      ok: false,
      reason: "schema-cache",
      message:
        "The database has the new columns but the API has not picked them up yet, so nothing " +
        "can be saved. It usually clears itself within a minute or two. Nothing you entered " +
        "was wrong.",
      fix: "Run NOTIFY pgrst, 'reload schema'; in the Supabase SQL editor.",
    };
  }
  if (kind === "missing") {
    console.error("Wizard health: a wizard column is missing:", error.message);
    return {
      ok: false,
      reason: "columns",
      message:
        "The shop's database has not been updated for the new product form yet, so a submission " +
        "has nowhere to go. Nothing you entered was wrong. Tell us at info@wearewhoa.com.",
      fix: `Run the 0063 and 0064 migrations. The database said: ${error.message}`,
    };
  }

  // 23503 is the foreign key doing its job, which is the pass.
  if (error.code === "23503") return null;

  // Anything else is a write that failed for a reason we did not
  // arrange, which is worth knowing about even if we cannot name it.
  console.error("Wizard health: a test write failed unexpectedly:", error.code, error.message);
  return {
    ok: false,
    reason: "database",
    message:
      "Something in the shop's database is refusing new listings. Nothing you entered was " +
      "wrong. Tell us at info@wearewhoa.com.",
    fix: `The database said: ${error.message}`,
  };
}
