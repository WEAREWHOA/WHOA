import { NextResponse } from "next/server";

import { checkCatalogueTables } from "@/lib/catalogueHealth";
import { importCatalogueFromSquare } from "@/lib/catalogueImport";
import { requirePortal } from "@/lib/portalAccess";
import { schemaProblem, schemaProblemAdvice } from "@/lib/schemaCache";

/**
 * Fill our catalogue from Square's.
 *
 * THE ONE-TIME MOVE, and the thing to run before trusting the new
 * tables. It reads Square's catalogue through the code that has been
 * serving this shop all along and writes down what comes back, so
 * what lands is by construction what the site was already showing,
 * slugs and all.
 *
 * Re-runnable, and meant to be re-run while Square hardware is still
 * on the shop floor: somebody may still add a product there. It
 * upserts and never deletes, so a product made in our own portal is
 * safe from an import that has never heard of it; anything in that
 * position comes back in `strays` to be looked at rather than tidied
 * away.
 *
 * A route rather than a script because this box cannot reach Supabase
 * or Square: it has to run where the app runs. POST, behind the same
 * permission as the stock book, because it writes the whole
 * catalogue.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  // ── LOOK BEFORE LEAPING ────────────────────────────────────────
  //
  // The import's first write is to product_categories, so a missing
  // table surfaced as "Couldn't write categories: Could not find the
  // table 'public.product_categories' in the schema cache" — true, and
  // no help at all once the obvious remedy has been tried and failed.
  // Checking first costs four empty reads and turns that into an
  // answer: which database replied, and which tables it can see.
  const health = await checkCatalogueTables();
  if (!health.ok) {
    console.error("Catalogue import blocked:", health.database, health.tables);
    return NextResponse.json(
      {
        error:
          "The catalogue tables are not there as far as this deployment can see, so there is " +
          "nowhere to put the import.",
        advice: health.advice,
        database: health.database,
        missing: health.tables.filter((t) => !t.visible).map((t) => t.name),
      },
      { status: 503 },
    );
  }

  try {
    const result = await importCatalogueFromSquare();
    return NextResponse.json({
      ok: true,
      ...result,
      note:
        result.strays.length > 0
          ? "These are in our catalogue and not in Square's. Nothing was deleted."
          : undefined,
    });
  } catch (err) {
    console.error("Catalogue import failed:", err);

    // A write can still fail on a table that reads fine: PostgREST
    // validates writes against the same cache, and a stale one refuses
    // an insert it would happily have selected from.
    const message = err instanceof Error ? err.message : "The import failed.";
    const problem = schemaProblem({ message });

    return NextResponse.json(
      {
        error: message,
        advice: problem
          ? schemaProblemAdvice(problem, "supabase/migrations/0067_own_catalogue.sql")
          : undefined,
        database: health.database,
      },
      { status: 500 },
    );
  }
}
