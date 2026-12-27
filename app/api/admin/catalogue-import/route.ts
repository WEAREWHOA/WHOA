import { NextResponse } from "next/server";

import { importCatalogueFromSquare } from "@/lib/catalogueImport";
import { requirePortal } from "@/lib/portalAccess";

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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "The import failed." },
      { status: 500 },
    );
  }
}
