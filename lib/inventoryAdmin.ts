import { getSupabase } from "./supabase";
import { getStock } from "./stockStore";

/**
 * What the INVENTORY tab shows.
 *
 * Names come from the mirrored catalogue and counts from the stock
 * table, joined on the variation id. Deliberately not from Square's
 * live API, for two reasons: the point of this screen is the book we
 * keep, and reading Square here would show Square's answer while
 * letting somebody edit ours; and this has to keep working on the day
 * Square's key is revoked.
 */

export interface StockLine {
  variationId: string;
  /** Square's SKU, the only id we share with anywhere else. Often empty. */
  sku: string | null;
  productName: string;
  variationName: string;
  quantity: number;
  tracked: boolean;
  /** True when the stock table has never heard of it. */
  unseen: boolean;
  /** The Square item this is a variation of, for labels and the join below. */
  itemId: string;
  priceCents: number;
  /**
   * The artist's code when this line is somebody else's work we are
   * holding, rather than stock we own.
   *
   * WORTH SHOWING, not a nicety. A consignment piece sits on the same
   * shelf and reads the same in this list, but the shop does not own
   * it: counting it as stock overstates what WHOA has, and writing it
   * off as shrinkage when it goes missing is writing off somebody
   * else's painting. Null for WHOA's own stock, which is most lines.
   */
  consignmentCode: string | null;
}

export interface StockMovement {
  id: string;
  variationId: string;
  delta: number;
  quantityAfter: number;
  reason: string;
  reference: string | null;
  actor: string | null;
  createdAt: string;
}

/**
 * Every sellable variation, with what we think is on the shelf.
 *
 * Driven from the catalogue rather than from the stock table, so a
 * product nobody has counted yet still appears, marked as unseen. A
 * list of only what has a row would hide exactly the things that need
 * attention.
 */
export async function listStockLines(locationId: string): Promise<StockLine[]> {
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("square_product_variations")
    .select("id, name, sku, price_cents, product_id, square_products(name)")
    .order("name", { ascending: true });

  if (error) throw new Error(`Couldn't read the catalogue: ${error.message}`);

  const rows = (data ?? []) as unknown as {
    id: string;
    name: string;
    sku: string | null;
    price_cents: number | null;
    product_id: string;
    square_products: { name: string } | { name: string }[] | null;
  }[];

  const lines = rows.map((row) => ({
    variationId: row.id,
    sku: row.sku,
    // The join comes back as an object or a single-element array
    // depending on how PostgREST reads the relationship; both mean one
    // product, and an unnamed one is still worth listing.
    productName:
      (Array.isArray(row.square_products) ? row.square_products[0]?.name : row.square_products?.name) ??
      "Unnamed product",
    variationName: row.name,
    priceCents: row.price_cents ?? 0,
    itemId: row.product_id,
  }));

  const [counts, consigned] = await Promise.all([
    getStock(
      lines.map((l) => l.variationId),
      locationId,
    ),
    consignmentOwners(),
  ]);

  return lines
    .map((line) => {
      const found = counts.get(line.variationId);
      return {
        ...line,
        quantity: found?.quantity ?? 0,
        tracked: found?.tracked ?? true,
        unseen: !found,
        consignmentCode: consigned.get(line.itemId) ?? null,
      };
    })
    .sort(
      (a, b) =>
        a.productName.localeCompare(b.productName) ||
        a.variationName.localeCompare(b.variationName),
    );
}

/**
 * Which Square items are somebody else's work.
 *
 * art_products.square_catalog_object_id is the Square ITEM id, written
 * when a piece is approved and pushed, and square_product_variations
 * .product_id is that same id. So the join is exact and needs no name
 * matching.
 *
 * One query for the whole catalogue rather than a join on the listing
 * query, because the collective is a few hundred rows next to a few
 * thousand variations, and PostgREST cannot express this as an outer
 * join across two unrelated foreign keys anyway.
 *
 * Fails soft. A consignment marker missing from the list is a cosmetic
 * loss; a stock screen that will not load because of it is not.
 */
async function consignmentOwners(): Promise<Map<string, string>> {
  try {
    const { data, error } = await getSupabase()
      .from("art_products")
      .select("square_catalog_object_id, ambassador_code")
      .not("square_catalog_object_id", "is", null);
    if (error) throw new Error(error.message);

    const out = new Map<string, string>();
    for (const row of (data ?? []) as { square_catalog_object_id: string; ambassador_code: string }[]) {
      out.set(row.square_catalog_object_id, row.ambassador_code);
    }
    return out;
  } catch (err) {
    console.error("Couldn't work out which stock is on consignment:", err);
    return new Map();
  }
}

/**
 * Enough about a variation to put it on a label.
 *
 * Read from the mirrored catalogue rather than Square's API, for the
 * same reason as everything else in this file: a label has to print on
 * the day Square's key is revoked, and what is on the sticker should
 * be what our own book says.
 */
export interface VariationFacts {
  variationId: string;
  productName: string;
  variationName: string;
  priceCents: number;
  sku: string | null;
  itemId: string;
}

export async function describeVariations(ids: string[]): Promise<Map<string, VariationFacts>> {
  const out = new Map<string, VariationFacts>();
  const unique = [...new Set(ids.filter(Boolean))];

  // Chunked: PostgREST puts the `in` list in the URL, and a sheet of
  // sixty labels plus a 200-line screen is a long one.
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await getSupabase()
      .from("square_product_variations")
      .select("id, name, sku, price_cents, product_id, square_products(name)")
      .in("id", unique.slice(i, i + 200));
    if (error) throw new Error(`Couldn't read the catalogue: ${error.message}`);

    for (const row of (data ?? []) as unknown as {
      id: string;
      name: string;
      sku: string | null;
      price_cents: number;
      product_id: string;
      square_products: { name: string } | { name: string }[] | null;
    }[]) {
      out.set(row.id, {
        variationId: row.id,
        productName:
          (Array.isArray(row.square_products)
            ? row.square_products[0]?.name
            : row.square_products?.name) ?? "Unnamed product",
        variationName: row.name,
        priceCents: row.price_cents ?? 0,
        sku: row.sku,
        itemId: row.product_id,
      });
    }
  }
  return out;
}

/** The last few movements, newest first: the answer to "why does it say that". */
export async function recentMovements(limit = 50, variationId?: string): Promise<StockMovement[]> {
  let query = getSupabase()
    .from("stock_movements")
    .select("id, variation_id, delta, quantity_after, reason, reference, actor, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (variationId) query = query.eq("variation_id", variationId);

  const { data, error } = await query;
  if (error) throw new Error(`Couldn't read stock movements: ${error.message}`);

  return ((data ?? []) as {
    id: string;
    variation_id: string;
    delta: number;
    quantity_after: number;
    reason: string;
    reference: string | null;
    actor: string | null;
    created_at: string;
  }[]).map((row) => ({
    id: row.id,
    variationId: row.variation_id,
    delta: row.delta,
    quantityAfter: row.quantity_after,
    reason: row.reason,
    reference: row.reference,
    actor: row.actor,
    createdAt: row.created_at,
  }));
}
