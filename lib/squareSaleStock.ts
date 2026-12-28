import "server-only";

import { saleLinesFor, type SquareOrderish } from "@/lib/squareSaleLines";
import { getSupabase } from "@/lib/supabase";

/**
 * Taking a sale rung on Square hardware off our own shelf.
 *
 * The thin half. Working out WHAT was sold is pure and lives in
 * lib/squareSaleLines.ts; making it so is one call per line into
 * apply_square_sale (0068), which handles being asked twice.
 *
 * WHY THIS EXISTS AT ALL. Square's inventory counts used to flow back
 * into our stock table and overwrite it, which is the arrangement
 * 0067 ended. But the shop floor is still ringing sales on a Square
 * Terminal while the WHOA register is finished, and those sales have
 * to come off our count somehow. So we take Square's SALES rather
 * than Square's COUNTS: a unit sold is a unit gone, applied once,
 * instead of a number copied over the top of ours.
 */

export interface SaleApplied {
  variationId: string;
  quantity: number;
  /** False when this line had already been counted, which is normal. */
  applied: boolean;
  /** What the count is now. */
  remaining: number;
}

/**
 * Apply one Square order to our stock.
 *
 * SAFE TO CALL AGAIN, and it will be: Square sends several
 * order.updated events for a single order and sends them
 * concurrently. The unique index from 0067 decides who owns each
 * line, so the second, third and fourth calls change nothing and say
 * so rather than failing.
 *
 * NEVER THROWS. This runs inside a webhook, and a webhook that
 * returns non-2xx is retried: letting a stock failure bubble would
 * make Square replay an order whose other work already succeeded.
 * Problems are logged with the order id, which is enough to find and
 * fix one by hand.
 */
export async function applySquareOrderToStock(order: SquareOrderish): Promise<SaleApplied[]> {
  const orderId = order.id;
  const locationId = order.locationId;
  if (!orderId || !locationId) return [];

  const lines = saleLinesFor(order);
  if (lines.length === 0) return [];

  const supabase = getSupabase();
  const out: SaleApplied[] = [];

  // ── SQUARE'S ID IS NOT ALWAYS OURS ──────────────────────────────
  //
  // It was, for the whole catalogue, because every id came from
  // Square and we kept it. It stops being true for anything the
  // portal made and we pushed back out: that has an id of ours and an
  // id of Square's, and a Terminal sale names Square's.
  //
  // Translated before anything is written. Without it apply_square_sale
  // is handed an id our book has never seen, creates a row for it, and
  // decrements that: the real shelf never moves, the shop oversells
  // everything it has pushed, and the count looks healthy throughout.
  const ours = await ourVariationIds(lines.map((l) => l.variationId));

  for (const line of lines) {
    const variationId = ours.get(line.variationId) ?? line.variationId;
    try {
      const { data, error } = await supabase.rpc("apply_square_sale", {
        p_variation_id: variationId,
        p_location_id: locationId,
        p_quantity: line.quantity,
        p_square_order_id: orderId,
        p_reference: orderId,
      });
      if (error) throw new Error(error.message);

      const row = (data as { quantity: number; tracked: boolean; applied: boolean }[] | null)?.[0];
      out.push({
        variationId,
        quantity: line.quantity,
        applied: Boolean(row?.applied),
        remaining: row?.quantity ?? 0,
      });
    } catch (err) {
      // One line failing must not take the rest of the order with it.
      // A partly applied order is worse than a fully applied one and
      // much better than none of it.
      console.error(
        `Couldn't take ${line.quantity} of ${variationId} off stock for Square order ${orderId}:`,
        err,
      );
    }
  }

  const changed = out.filter((row) => row.applied);
  if (changed.length > 0) {
    console.warn(
      `Square order ${orderId}: took ${changed.length} line(s) off stock.`,
      changed.map((r) => `${r.variationId} -${r.quantity} (${r.remaining} left)`).join(", "),
    );
  }

  return out;
}

/**
 * Square's variation ids, turned into ours where they differ.
 *
 * Only products pushed out of the portal have two ids, so for every
 * product that came from Square this finds nothing and the ids are
 * used as they arrived. One query per order rather than one per line.
 *
 * Fails soft and loudly. If the lookup cannot run, the ids are used
 * unchanged, which is right for the whole existing catalogue and
 * wrong only for pushed products. Refusing the whole order instead
 * would make Square retry a webhook whose other work had succeeded.
 */
async function ourVariationIds(squareIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (squareIds.length === 0) return out;

  try {
    const { data, error } = await getSupabase()
      .from("product_variations")
      .select("id, square_variation_id")
      .in("square_variation_id", squareIds);
    if (error) throw new Error(error.message);

    for (const row of (data ?? []) as { id: string; square_variation_id: string | null }[]) {
      if (row.square_variation_id) out.set(row.square_variation_id, row.id);
    }
  } catch (err) {
    console.error("Couldn't translate Square's variation ids; using them as they came:", err);
  }

  return out;
}
