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

  for (const line of lines) {
    try {
      const { data, error } = await supabase.rpc("apply_square_sale", {
        p_variation_id: line.variationId,
        p_location_id: locationId,
        p_quantity: line.quantity,
        p_square_order_id: orderId,
        p_reference: orderId,
      });
      if (error) throw new Error(error.message);

      const row = (data as { quantity: number; tracked: boolean; applied: boolean }[] | null)?.[0];
      out.push({
        variationId: line.variationId,
        quantity: line.quantity,
        applied: Boolean(row?.applied),
        remaining: row?.quantity ?? 0,
      });
    } catch (err) {
      // One line failing must not take the rest of the order with it.
      // A partly applied order is worse than a fully applied one and
      // much better than none of it.
      console.error(
        `Couldn't take ${line.quantity} of ${line.variationId} off stock for Square order ${orderId}:`,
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
