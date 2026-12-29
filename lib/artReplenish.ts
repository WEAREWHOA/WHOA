import "server-only";

import { getSupabase } from "@/lib/supabase";
import { getSquareLocationId } from "@/lib/square";
import { adjustStock, getStock } from "@/lib/stockStore";
import {
  MAX_ADDED_PER_LINE,
  changedLines,
  replenishRoute,
  tooMany,
  whole,
  type ReplenishLine,
} from "@/lib/artReplenishPlan";

/**
 * Artists adding to their own live stock.
 *
 * Two paths, decided by replenishRoute and explained at length in 0074
 * and in artReplenishPlan.ts. Online-only writes the stock book now;
 * anything that can be sold in the shop becomes a declaration staff
 * confirm when the box arrives.
 */

export class ReplenishError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReplenishError";
  }
}

export interface IncomingReplenishment {
  id: string;
  ambassadorCode: string;
  artistName: string | null;
  productId: string;
  variationId: string;
  productName: string;
  variationName: string;
  unitsDeclared: number;
  stockAtRequest: number;
  note: string | null;
  requestedAt: string;
}

/**
 * Record or apply what an artist says they have more of.
 *
 * Returns what happened, so the screen can say "added" or "we'll count
 * them in when you drop them off" rather than guessing.
 */
export async function replenish(input: {
  ambassadorCode: string;
  productId: string;
  productName: string;
  sellsRetail: boolean;
  lines: ReplenishLine[];
  note?: string | null;
}): Promise<{ route: "immediate" | "staff-confirm"; variations: number; units: number }> {
  const code = input.ambassadorCode.trim().toUpperCase();
  const lines = changedLines(input.lines);
  if (lines.length === 0) throw new ReplenishError("Add at least one unit before saving.");

  const over = tooMany(lines);
  if (over) {
    throw new ReplenishError(
      `${over.variationName || "That option"} is more than ${MAX_ADDED_PER_LINE} at once. ` +
        "Split it, or tell us at info@wearewhoa.com if it really is that many.",
    );
  }

  // THE PRODUCT IS THEIRS, CHECKED HERE AND NOT ONLY IN THE PAGE. The
  // page only renders their own products, but a form post carries
  // whatever id it was given, and ownership is the thing standing
  // between an artist and somebody else's stock.
  const variationIds = lines.map((l) => l.variationId);
  await assertOwned(code, input.productId, variationIds);

  const route = replenishRoute({ sellsRetail: input.sellsRetail });
  const units = lines.reduce((sum, l) => sum + whole(l.adding), 0);

  if (route === "immediate") {
    const locationId = getSquareLocationId();
    for (const line of lines) {
      // A DELTA, NEVER A TOTAL. The artist typed their total against
      // the count they were shown, and something may have sold since.
      // Adding the difference is correct whenever that happens;
      // writing the total would silently undo the sale.
      await adjustStock({
        variationId: line.variationId,
        locationId,
        delta: whole(line.adding),
        reason: "restock",
        reference: `replenish:${input.productId}`,
        actor: code,
      });
    }
    return { route, variations: lines.length, units };
  }

  // Retail: a declaration, not a write.
  const counts = await getStock(variationIds, getSquareLocationId()).catch(
    () => new Map<string, { quantity: number }>(),
  );

  for (const line of lines) {
    const row = {
      ambassador_code: code,
      product_id: input.productId,
      variation_id: line.variationId,
      product_name: input.productName,
      variation_name: line.variationName,
      units_declared: whole(line.adding),
      stock_at_request: counts.get(line.variationId)?.quantity ?? 0,
      status: "pending",
      note: input.note?.trim() || null,
      requested_at: new Date().toISOString(),
    };

    // INSERT, AND ON THE INDEX'S REFUSAL, UPDATE. Not an upsert, and
    // that is not a style choice: 0074's unique index is PARTIAL
    // (where status = 'pending'), and PostgREST's upsert has no way to
    // express the predicate, so ON CONFLICT cannot match the index and
    // Postgres rejects the statement outright. The same mistake in
    // 0068 would have failed every Square sale, and it is only visible
    // against a real database.
    //
    // So the index is the arbiter, as it should be. A second
    // declaration for the same option replaces the first rather than
    // queueing behind it to be received twice, the same way a second
    // change request replaces the first.
    const { error } = await getSupabase().from("art_replenishments").insert(row);
    if (!error) continue;

    if (error.code !== "23505") {
      throw new ReplenishError(`Couldn't record that: ${error.message}`);
    }

    const { error: updateError } = await getSupabase()
      .from("art_replenishments")
      .update(row)
      .eq("variation_id", line.variationId)
      .eq("status", "pending");
    if (updateError) {
      throw new ReplenishError(`Couldn't update that: ${updateError.message}`);
    }
  }

  return { route, variations: lines.length, units };
}

/**
 * Every product id and variation id must belong to this artist.
 *
 * One query, not one per line, and it counts rather than trusting that
 * the rows it got back are the rows it asked for.
 */
async function assertOwned(
  code: string,
  productId: string,
  variationIds: string[],
): Promise<void> {
  const { data, error } = await getSupabase()
    .from("product_variations")
    .select("id, products!inner(owner_code)")
    .eq("product_id", productId)
    .in("id", variationIds);

  if (error) throw new ReplenishError(`Couldn't check that product: ${error.message}`);

  const rows = (data ?? []) as unknown as { id: string; products: { owner_code: string | null } }[];
  const mine = rows.filter((r) => (r.products?.owner_code ?? "").toUpperCase() === code);
  if (mine.length !== variationIds.length) {
    throw new ReplenishError("That product is not one of yours.");
  }
}

/** What an artist has declared and nobody has counted in yet. */
export async function myPendingReplenishments(code: string): Promise<IncomingReplenishment[]> {
  const { data, error } = await getSupabase()
    .from("art_replenishments")
    .select("*")
    .eq("ambassador_code", code.trim().toUpperCase())
    .eq("status", "pending")
    .order("requested_at", { ascending: false });

  if (error) {
    console.error("Couldn't read pending replenishments:", error.message);
    return [];
  }
  return (data ?? []).map((row) => mapRow(row, null));
}

/** The staff queue: everything declared and not yet counted in. */
export async function listIncomingReplenishments(): Promise<IncomingReplenishment[]> {
  const { data, error } = await getSupabase()
    .from("art_replenishments")
    .select("*")
    .eq("status", "pending")
    .order("requested_at", { ascending: true });

  if (error) {
    console.error("Couldn't read the replenishment queue:", error.message);
    return [];
  }

  const rows = data ?? [];
  if (rows.length === 0) return [];

  // Names for the queue, one query rather than one per row.
  const codes = [...new Set(rows.map((r) => r.ambassador_code as string))];
  const { data: profiles } = await getSupabase()
    .from("art_profiles")
    .select("ambassador_code, artist_name")
    .in("ambassador_code", codes);
  const names = new Map(
    (profiles ?? []).map((p) => [p.ambassador_code as string, p.artist_name as string]),
  );

  return rows.map((row) => mapRow(row, names.get(row.ambassador_code as string) ?? null));
}

/**
 * It arrived, and this is how many.
 *
 * THE NUMBER STAFF TYPE IS THE ONE THAT MOVES THE SHELF, not the one
 * the artist declared. Four of the six prints turn up, or an extra one
 * does, and what is on the shelf is what arrived. Same reasoning as
 * receivePiece in lib/artRetail.ts, which this deliberately mirrors.
 *
 * Receiving zero is allowed and is not a no-op: it closes the
 * declaration without moving the count, which is what happened if the
 * artist never came.
 */
export async function receiveReplenishment(input: {
  id: string;
  units: number;
  receivedBy: string;
}): Promise<{ variationId: string; added: number }> {
  const units = Math.max(0, Math.trunc(Number(input.units) || 0));

  // CLAIMED BEFORE THE STOCK MOVES. The update is scoped to
  // status = 'pending', so two staff pressing Received at the same
  // moment cannot both go on to adjust the count: the second changes
  // no rows and stops here.
  const { data, error } = await getSupabase()
    .from("art_replenishments")
    .update({
      status: "received",
      units_received: units,
      received_at: new Date().toISOString(),
      received_by: input.receivedBy.trim().toUpperCase(),
    })
    .eq("id", input.id)
    .eq("status", "pending")
    .select("variation_id")
    .maybeSingle();

  if (error) throw new ReplenishError(`Couldn't record that: ${error.message}`);
  if (!data) throw new ReplenishError("That one has already been dealt with.");

  const variationId = data.variation_id as string;
  if (units > 0) {
    await adjustStock({
      variationId,
      locationId: getSquareLocationId(),
      delta: units,
      reason: "restock",
      reference: `replenish:${input.id}`,
      actor: input.receivedBy.trim().toUpperCase(),
    });
  }
  return { variationId, added: units };
}

/** They are not bringing it after all. */
export async function cancelReplenishment(id: string, code: string): Promise<void> {
  const { error } = await getSupabase()
    .from("art_replenishments")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", id)
    // Scoped to the owner and to pending, so one artist cannot cancel
    // another's and a received one cannot be un-received here.
    .eq("ambassador_code", code.trim().toUpperCase())
    .eq("status", "pending");
  if (error) throw new ReplenishError(`Couldn't cancel that: ${error.message}`);
}

function mapRow(row: Record<string, unknown>, artistName: string | null): IncomingReplenishment {
  return {
    id: row.id as string,
    ambassadorCode: row.ambassador_code as string,
    artistName,
    productId: row.product_id as string,
    variationId: row.variation_id as string,
    productName: (row.product_name as string) || "",
    variationName: (row.variation_name as string) || "",
    unitsDeclared: Number(row.units_declared ?? 0),
    stockAtRequest: Number(row.stock_at_request ?? 0),
    note: (row.note as string) || null,
    requestedAt: row.requested_at as string,
  };
}
