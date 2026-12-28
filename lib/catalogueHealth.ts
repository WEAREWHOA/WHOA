import "server-only";

import { getSupabase } from "@/lib/supabase";
import { schemaProblem, schemaProblemAdvice } from "@/lib/schemaCache";

/**
 * Why the catalogue import will not run.
 *
 * WRITTEN BECAUSE A RELOAD DID NOT FIX IT. The import failed with
 * "Could not find the table 'public.product_categories' in the schema
 * cache", the obvious remedy was run, and it failed again with exactly
 * the same words. At that point the error has stopped being
 * informative: it says the API cannot see the table and nothing about
 * WHY, and the three live possibilities need three different actions.
 *
 *   1. The migration has not run on this database.
 *   2. It has, and PostgREST is still serving an older schema.
 *   3. It has, on a different database from the one the app talks to.
 *
 * Three is the one nobody checks and the one a reload can never fix: a
 * migration run in the SQL editor of one Supabase project while the
 * deployment points at another looks, from both ends, exactly like a
 * stale cache. So this reports which database answered, by host, and
 * which of the four tables it can see. An admin comparing that host
 * with the project they ran the SQL in settles it in a second.
 *
 * Read-only, and cheap: `limit(0)` asks for the shape and no rows.
 */

/** The tables 0067 adds, which the import writes in this order. */
const CATALOGUE_TABLES = [
  "product_categories",
  "products",
  "product_variations",
  "product_category_links",
] as const;

export interface CatalogueHealth {
  /**
   * Which Supabase project answered, as a hostname.
   *
   * NOT A SECRET. It is NEXT_PUBLIC_SUPABASE_URL, which is compiled
   * into the browser bundle by design; the service role key it is
   * paired with is what must never be shown, and is not.
   */
  database: string;
  /** Table name to what we found when we asked for it. */
  tables: { name: string; visible: boolean; problem?: string }[];
  /** True when all four are there and writable-looking. */
  ok: boolean;
  /** The one thing to do next, when something is wrong. */
  advice?: string;
}

export async function checkCatalogueTables(): Promise<CatalogueHealth> {
  const supabase = getSupabase();
  const tables: CatalogueHealth["tables"] = [];
  let advice: string | undefined;

  for (const name of CATALOGUE_TABLES) {
    const { error } = await supabase.from(name).select("*").limit(0);
    if (!error) {
      tables.push({ name, visible: true });
      continue;
    }

    const problem = schemaProblem(error);
    tables.push({ name, visible: false, problem: error.message });
    // The first thing that went wrong is the thing to act on. The
    // later tables will say the same and repeating it helps nobody.
    advice ??= problem
      ? schemaProblemAdvice(problem, "supabase/migrations/0067_own_catalogue.sql")
      : `The database refused a read of ${name}: ${error.message}`;
  }

  return {
    database: databaseHost(),
    tables,
    ok: tables.every((t) => t.visible),
    advice,
  };
}

/**
 * The host of the Supabase project this deployment talks to.
 *
 * The whole point of reporting it: if this says
 * abcdefgh.supabase.co and the SQL editor you ran 0067 in belongs to
 * a different project, no amount of reloading will ever help.
 */
function databaseHost(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
  try {
    return new URL(url).host;
  } catch {
    return url ? "an address that could not be read" : "no database is configured";
  }
}
