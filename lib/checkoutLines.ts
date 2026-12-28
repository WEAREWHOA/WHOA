import "server-only";

import { getSupabase } from "@/lib/supabase";
import type { CartLine } from "@/lib/types";

/**
 * The cart, priced from our own catalogue rather than from the browser.
 *
 * WHY THIS HAS TO EXIST BEFORE AD-HOC LINE ITEMS DO, and it is the
 * whole safety of stage 4.
 *
 * Today the checkout sends Square a catalogObjectId per line and
 * Square prices it from its own catalogue. That means the price in the
 * browser's cart is decorative: tamper with it and the customer sees a
 * wrong number and is charged the right one. The protection is real
 * but it is incidental, and it belongs to Square.
 *
 * An ad-hoc line item carries its own basePriceMoney. If that came
 * from the cart, anybody could set a jacket to a penny and Square
 * would charge a penny, because there would no longer be anything in
 * the loop that knows what things cost. So the price has to be looked
 * up server-side first, and this is where.
 *
 * It also fixes two smaller things that were true all along: the
 * subtotal the customer is shown and the line rows written into our
 * own orders table both came straight from the cart, so a tampered
 * cart produced a misleading receipt and a wrong row in the books even
 * though the charge was right.
 *
 * Names are taken from our catalogue too. They are what appears on the
 * Square receipt and on the packing list once the line is ad-hoc, and
 * a name from the browser is a name somebody can write anything into.
 */

export interface RepricedCart {
  /** The lines as our catalogue describes them. */
  lines: CartLine[];
  /**
   * Variation ids the catalogue does not have.
   *
   * DROPPED, NOT PRICED. A line we cannot find is one we cannot
   * honestly charge for: it may be a product deleted since the cart
   * was filled, or an id somebody made up. Charging the browser's
   * number for it is exactly the hole this function exists to close.
   */
  unknown: string[];
  /** Lines whose price in the cart was not the price we hold. */
  repriced: { variationId: string; wasCents: number; nowCents: number }[];
}

export async function repriceFromOurCatalogue(lines: CartLine[]): Promise<RepricedCart> {
  if (lines.length === 0) return { lines: [], unknown: [], repriced: [] };

  const ids = [...new Set(lines.map((l) => l.variationId).filter(Boolean))];

  const { data, error } = await getSupabase()
    .from("product_variations")
    .select("id, name, price_cents, product_id, products(name)")
    .in("id", ids);
  if (error) throw new Error(`Couldn't price the cart: ${error.message}`);

  const held = new Map<string, { name: string; priceCents: number; productId: string; productName: string }>();
  for (const row of (data ?? []) as unknown as {
    id: string;
    name: string;
    price_cents: number | null;
    product_id: string;
    products: { name: string } | { name: string }[] | null;
  }[]) {
    const joined = Array.isArray(row.products) ? row.products[0] : row.products;
    held.set(row.id, {
      name: row.name,
      priceCents: row.price_cents ?? 0,
      productId: row.product_id,
      productName: joined?.name ?? "Unnamed product",
    });
  }

  const out: CartLine[] = [];
  const unknown: string[] = [];
  const repriced: RepricedCart["repriced"] = [];

  for (const line of lines) {
    const ours = held.get(line.variationId);
    if (!ours) {
      unknown.push(line.variationId);
      continue;
    }

    if (ours.priceCents !== line.priceCents) {
      repriced.push({
        variationId: line.variationId,
        wasCents: line.priceCents,
        nowCents: ours.priceCents,
      });
    }

    out.push({
      ...line,
      // Quantity is the customer's to choose, and the only field here
      // that is theirs. Clamped so a negative or fractional quantity
      // cannot turn into a negative line total.
      quantity: Math.max(1, Math.round(line.quantity) || 1),
      productId: ours.productId,
      productName: ours.productName,
      variationName: ours.name,
      priceCents: ours.priceCents,
    });
  }

  return { lines: out, unknown, repriced };
}
