import { NextResponse, type NextRequest } from "next/server";

import { describeVariations } from "@/lib/inventoryAdmin";
import { requirePortal } from "@/lib/portalAccess";
import { ensureCodesForVariations } from "@/lib/productCodes";

/**
 * Tick some lines, get a sheet of labels.
 *
 * A ROUTE HANDLER RATHER THAN A SERVER ACTION, for the same reason the
 * CSV export is a plain link: the INVENTORY tab is read in a stockroom
 * on a phone, and a plain form POST works whatever the JavaScript is
 * doing. The checkboxes sit in the rows and belong to a form further
 * down the page through `form="labelForm"`, because a form cannot be
 * nested inside the per-row forms that already set the counts.
 *
 * MINTING HAPPENS HERE, NOT AT PRINT TIME, and only for what was
 * ticked. A code is a permanent identifier for a thing on a shelf;
 * minting one for every row in the catalogue the moment somebody opens
 * the tab would fill the table with identifiers for stickers nobody is
 * going to print.
 *
 * Asking twice is the reprint path and returns the same codes. See
 * ensureCodesForVariations: a second sticker for one variation would
 * mean two tags on one shelf that both ring up the same line.
 */

const MAX_PER_SHEET = 60;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.redirect(new URL("/portal", request.url), 303);
  }

  const form = await request.formData();
  const ids = form
    .getAll("variationId")
    .map((v) => String(v).trim())
    .filter(Boolean)
    .filter((v, i, all) => all.indexOf(v) === i)
    .slice(0, MAX_PER_SHEET);

  const back = new URL("/portal/inventory", request.url);
  // Keep whatever the person was looking at, so printing does not also
  // reset their search and their filter.
  for (const key of ["q", "filter"] as const) {
    const value = form.get(key);
    if (typeof value === "string" && value) back.searchParams.set(key, value);
  }

  if (ids.length === 0) {
    back.searchParams.set("stockError", "nothing-ticked");
    return NextResponse.redirect(back, 303);
  }

  try {
    // The SKU and the item id are copied onto the code as they are at
    // this moment: a sticker on a shelf cannot be updated when a SKU is
    // regenerated, so what the label says is what the row says.
    const facts = await describeVariations(ids);
    const labels = await ensureCodesForVariations(
      ids.map((id) => ({
        squareVariationId: id,
        squareItemId: facts.get(id)?.itemId ?? null,
        sku: facts.get(id)?.sku ?? null,
      })),
    );

    const sheet = new URL("/portal/labels", request.url);
    sheet.searchParams.set("codes", labels.map((l) => l.code).join(","));
    sheet.searchParams.set("back", `${back.pathname}${back.search}`);
    return NextResponse.redirect(sheet, 303);
  } catch (err) {
    console.error("Couldn't mint labels for the ticked lines:", err);
    back.searchParams.set("stockError", "labels");
    return NextResponse.redirect(back, 303);
  }
}
