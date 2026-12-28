import { catalogueIsOurs } from "./catalog";
import { getSupabase } from "./supabase";
import { getStock } from "./stockStore";

/**
 * What the INVENTORY tab shows.
 *
 * Names come from the catalogue and counts from the stock table, joined
 * on the variation id. Deliberately not from Square's live API, for two
 * reasons: the point of this screen is the book we keep, and reading
 * Square here would show Square's answer while letting somebody edit
 * ours; and this has to keep working on the day Square's key is
 * revoked.
 *
 * WHICH CATALOGUE. Ours (0067) once the import has run, and Square's
 * mirror until then. Both paths exist for the same reason they do in
 * lib/catalog.ts: the migration and the import land at different
 * moments, and a screen that breaks in between is a screen somebody
 * needs precisely when it is broken.
 *
 * The decision is taken by the same function the shop uses, not by a
 * second copy of the reasoning. A shop reading our products while this
 * screen read Square's mirror would disagree with itself, and the
 * disagreement would surface as a product nobody can count.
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
  const lines = (await catalogueIsOurs()) ? await linesFromOurs() : await linesFromMirror();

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

/** The catalogue half of a stock line, before counts are joined on. */
interface CatalogueLine {
  variationId: string;
  sku: string | null;
  productName: string;
  variationName: string;
  priceCents: number;
  itemId: string;
}

/**
 * From our own tables.
 *
 * INACTIVE PRODUCTS ARE INCLUDED, unlike the shop's reader, and that is
 * the point of a stock screen: a hoodie taken off the site for the
 * season is still forty hoodies in a box, and a count you cannot see is
 * a count nobody corrects. The shop filters; the book does not.
 */
async function linesFromOurs(): Promise<CatalogueLine[]> {
  const { data, error } = await getSupabase()
    .from("product_variations")
    .select("id, name, sku, price_cents, product_id, products(name)")
    .order("name", { ascending: true });

  if (error) throw new Error(`Couldn't read the catalogue: ${error.message}`);

  return ((data ?? []) as unknown as {
    id: string;
    name: string;
    sku: string | null;
    price_cents: number | null;
    product_id: string;
    products: { name: string } | { name: string }[] | null;
  }[]).map((row) => ({
    variationId: row.id,
    sku: row.sku,
    productName: joinedName(row.products),
    variationName: row.name,
    priceCents: row.price_cents ?? 0,
    itemId: row.product_id,
  }));
}

/**
 * From Square's mirror, while our catalogue is still empty.
 *
 * Transitional, and goes when lib/catalog.ts's fallback does. Left as
 * it was rather than tidied: it is the path that works today and the
 * one that needs the least thought spent on it.
 */
async function linesFromMirror(): Promise<CatalogueLine[]> {
  const { data, error } = await getSupabase()
    .from("square_product_variations")
    .select("id, name, sku, price_cents, product_id, square_products(name)")
    .order("name", { ascending: true });

  if (error) throw new Error(`Couldn't read the catalogue: ${error.message}`);

  return ((data ?? []) as unknown as {
    id: string;
    name: string;
    sku: string | null;
    price_cents: number | null;
    product_id: string;
    square_products: { name: string } | { name: string }[] | null;
  }[]).map((row) => ({
    variationId: row.id,
    sku: row.sku,
    productName: joinedName(row.square_products),
    variationName: row.name,
    priceCents: row.price_cents ?? 0,
    itemId: row.product_id,
  }));
}

/**
 * The name off an embedded parent row.
 *
 * PostgREST returns a to-one relationship as an object or as a
 * single-element array depending on how it reads the foreign key, and
 * which you get is not something to rely on. Both mean one product, and
 * an unnamed one is still worth listing.
 */
function joinedName(joined: { name: string } | { name: string }[] | null): string {
  const row = Array.isArray(joined) ? joined[0] : joined;
  return row?.name ?? "Unnamed product";
}

/**
 * Which products are somebody else's work, by product id.
 *
 * Two sources, in order of how much they can be trusted. See the
 * comments inside: the second is a join that stage 5 will break, and
 * the first is the column that replaces it.
 *
 * One query each for the whole catalogue rather than a join on the
 * listing query, because the collective is a few hundred rows next to
 * a few thousand variations, and PostgREST cannot express this as an
 * outer join across two unrelated foreign keys anyway.
 */
async function consignmentOwners(): Promise<Map<string, string>> {
  const out = new Map<string, string>();

  // OUR OWN COLUMN FIRST, because it is the one that keeps being true.
  // products.owner_code says whose work a product is, set when the
  // piece is listed rather than inferred afterwards from an id Square
  // issued. The join below cannot survive stage 5: once we push our own
  // products out, square_catalog_object_id is a Square id that is no
  // longer our product's id, and the match silently stops happening.
  try {
    const { data, error } = await getSupabase()
      .from("products")
      .select("id, owner_code")
      .not("owner_code", "is", null);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as { id: string; owner_code: string }[]) {
      out.set(row.id, row.owner_code);
    }
  } catch (err) {
    // Not fatal, and not even unexpected before the import has run.
    console.error("Couldn't read product owners:", err);
  }

  // Then the art products, which covers everything listed before there
  // was a column for it. Only fills gaps: a value set on the product
  // itself is the more deliberate of the two and wins.
  try {
    const { data, error } = await getSupabase()
      .from("art_products")
      .select("square_catalog_object_id, ambassador_code")
      .not("square_catalog_object_id", "is", null);
    if (error) throw new Error(error.message);

    for (const row of (data ?? []) as { square_catalog_object_id: string; ambassador_code: string }[]) {
      if (!out.has(row.square_catalog_object_id)) {
        out.set(row.square_catalog_object_id, row.ambassador_code);
      }
    }
  } catch (err) {
    // Fails soft. A consignment marker missing from the list is a
    // cosmetic loss; a stock screen that will not load because of it
    // is not.
    console.error("Couldn't work out which stock is on consignment:", err);
  }

  return out;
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
  if (unique.length === 0) return out;

  const ours = await catalogueIsOurs();
  const table = ours ? "product_variations" : "square_product_variations";
  const parent = ours ? "products(name)" : "square_products(name)";

  // Chunked: PostgREST puts the `in` list in the URL, and a sheet of
  // sixty labels plus a 200-line screen is a long one.
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await getSupabase()
      .from(table)
      .select(`id, name, sku, price_cents, product_id, ${parent}`)
      .in("id", unique.slice(i, i + 200));
    if (error) throw new Error(`Couldn't read the catalogue: ${error.message}`);

    for (const row of (data ?? []) as unknown as {
      id: string;
      name: string;
      sku: string | null;
      price_cents: number;
      product_id: string;
      products?: { name: string } | { name: string }[] | null;
      square_products?: { name: string } | { name: string }[] | null;
    }[]) {
      out.set(row.id, {
        variationId: row.id,
        productName: joinedName(row.products ?? row.square_products ?? null),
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
