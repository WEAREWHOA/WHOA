import { unstable_cache } from "next/cache";
import { cache } from "react";

import { isDiscountEligible } from "./discountEligibility";
import { looksLikeSquareId } from "./productSlug";
import { getSquareLocationId } from "./square";
import { getStock } from "./stockStore";
import { getSupabase } from "./supabase";
import type { Product, ProductCategory, ProductOption, ProductVariation } from "./types";

/**
 * The shop's catalogue, which is now ours.
 *
 * WHAT CHANGED AND WHY. Every function in here used to read Square's
 * Catalog API at request time: the shop index paged the whole
 * catalogue, a product page fetched its item, and both then asked
 * Square's Inventory API how many there were. That made Square the
 * shop's brain rather than its card reader. The shop was as fast as
 * Square was, it was down when Square was down, and a price could only
 * be changed by logging into somebody else's dashboard.
 *
 * It now reads `products`, `product_variations`, `product_categories`
 * and our own `stock` table (0067, 0052). Square keeps one job:
 * taking the money.
 *
 * EVERY EXPORT KEPT ITS SIGNATURE, deliberately. Twenty-two files
 * import from here and none of them had to change: they still get the
 * same `Product` out of `lib/types.ts`, built from different rows.
 * Swapping the source underneath a stable interface is the only way a
 * change this size is safely reviewable.
 *
 * Square's own catalogue reader still exists, in lib/squareCatalog.ts,
 * for exactly two things: seeding these tables once, and pushing our
 * products back out while the shop floor is still ringing sales on
 * Square hardware. Nothing on the request path touches it.
 */

import { listProductsFromSquare } from "./squareCatalog";

export {
  ART_COLLECTIVE_CATEGORY_DISPLAY_NAME,
  getOnlineStoreChannelId,
  getOrCreateArtCollectiveCategoryId,
  getOrCreateArtistCategoryId,
} from "./squareCatalog";

// ── Rows ──────────────────────────────────────────────────────────

interface ProductRow {
  id: string;
  name: string;
  description: string;
  slug: string;
  image_urls: string[] | null;
  options: ProductOption[] | null;
  sells_online: boolean;
  sells_retail: boolean;
  active: boolean;
  sort: number | null;
  owner_code: string | null;
  updated_at: string | null;
}

interface VariationRow {
  id: string;
  product_id: string;
  name: string;
  price_cents: number;
  sku: string | null;
  option_value_ids: Record<string, string> | null;
  position: number;
}

interface CategoryLinkRow {
  product_id: string;
  category_id: string;
  product_categories: { id: string; name: string; parent_id: string | null } | null;
}

const PRODUCT_COLUMNS =
  "id, name, description, slug, image_urls, options, sells_online, sells_retail, active, sort, owner_code, updated_at";

/**
 * Rows to the Product every caller already expects.
 *
 * The shape is `lib/types.ts`'s and has not moved. `imageUrl` is
 * `imageUrls[0]` because most call sites only want a thumbnail, and
 * `inStock` is null for anything untracked, which is what the old
 * Square path meant by a missing count and what lib/stock.ts still
 * reads as "available".
 */
function toProduct(
  row: ProductRow,
  variations: VariationRow[],
  categories: ProductCategory[],
  stock: Map<string, { quantity: number; tracked: boolean }>,
): Product {
  const imageUrls = Array.isArray(row.image_urls) ? row.image_urls : [];

  const mapped: ProductVariation[] = variations
    // Sorted here as well as in the query, because a Product assembled
    // from a batch read is grouped in memory and a size run that comes
    // back L, M, S, XL is nobody's idea of a size dropdown.
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((v) => {
      const held = stock.get(v.id);
      return {
        id: v.id,
        name: v.name,
        priceCents: v.price_cents,
        inStock: held && held.tracked ? held.quantity : null,
        sku: v.sku,
        optionValueIds: v.option_value_ids ?? {},
      };
    });

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    imageUrl: imageUrls[0] ?? null,
    imageUrls,
    variations: mapped,
    categories,
    options: Array.isArray(row.options) ? row.options : [],
    slug: row.slug,
    updatedAt: row.updated_at,
  };
}

/** Category rows for a set of products, as ProductCategory[] each. */
async function categoriesFor(productIds: string[]): Promise<Map<string, ProductCategory[]>> {
  const out = new Map<string, ProductCategory[]>();
  if (productIds.length === 0) return out;

  const { data, error } = await getSupabase()
    .from("product_category_links")
    .select("product_id, category_id, product_categories(id, name, parent_id)")
    .in("product_id", productIds);
  if (error) throw new Error(`Couldn't read categories: ${error.message}`);

  for (const row of (data ?? []) as unknown as CategoryLinkRow[]) {
    const category = row.product_categories;
    if (!category) continue;
    const list = out.get(row.product_id) ?? [];
    list.push({ id: category.id, name: category.name, parentId: category.parent_id });
    out.set(row.product_id, list);
  }
  return out;
}

// ── The cutover ───────────────────────────────────────────────────

/**
 * Have we actually got a catalogue yet?
 *
 * WHY THIS EXISTS. The migration creates these tables empty and the
 * import fills them, which leaves a window: deploy this code before
 * running the import and the shop has nothing to show. That window is
 * only as long as it takes somebody to press a button, but "only a
 * few minutes" is still a shop with no products in it, and the person
 * pressing the button should not have to race a deploy.
 *
 * So an EMPTY catalogue means the move has not happened yet, and the
 * shop keeps reading Square until it has. Empty, exactly: not "small",
 * not "fewer than expected". Zero rows is the one state that
 * unambiguously means "not imported", and anything looser would be a
 * fallback that hides a half-finished import instead of a cutover.
 *
 * It is loud about it. A shop quietly serving from Square months after
 * everyone believes it moved is worse than the empty window this
 * avoids.
 *
 * ONE CHECK PER PROCESS once it passes. The table can only go from
 * empty to filled during a cutover, never back, so the answer is worth
 * remembering; before that it is re-asked, which is what lets the
 * import take effect without a restart.
 */
let catalogueReady = false;

/**
 * Whether our own tables hold the catalogue yet.
 *
 * Exported because the INVENTORY screen has to make the same decision
 * and must make it the same way: a shop reading our products while the
 * stock screen reads Square's mirror would disagree with itself, and
 * the disagreement would show up as a product that cannot be counted.
 */
export async function catalogueIsOurs(): Promise<boolean> {
  return ourCatalogueIsReady();
}

async function ourCatalogueIsReady(): Promise<boolean> {
  if (catalogueReady) return true;

  const { count, error } = await getSupabase()
    .from("products")
    .select("id", { count: "exact", head: true });

  if (error) {
    // Our own table is unreachable. Square is the only chance of a
    // shop at all, so take it and say so.
    console.error("Couldn't check our catalogue; falling back to Square:", error.message);
    return false;
  }

  if ((count ?? 0) > 0) {
    catalogueReady = true;
    return true;
  }

  console.warn(
    "Our catalogue is empty, so the shop is still reading Square. " +
      "Run the import from the INVENTORY tab.",
  );
  return false;
}

/**
 * The shop, straight from Square, while the catalogue is empty.
 *
 * Transitional and marked as such: this whole function goes when the
 * import has run everywhere and ourCatalogueIsReady can be deleted
 * with it. It is deliberately the slow path, because the fast path is
 * to run the import.
 *
 * It reconstructs the one thing our tables hold and Square does not:
 * a product's own visibility, which Square expresses as channels.
 */
async function listFromSquare(options?: { onlineOnly?: boolean }): Promise<Product[]> {
  const live = await listProductsFromSquare();
  const visible = options?.onlineOnly ? live.filter((p) => p.sellsOnline) : live;
  // sellsOnline is Square's way of saying it; our own tables have a
  // column for it, and Product never carried it.
  return visible.map((p) => {
    const product: Product = {
      id: p.id,
      name: p.name,
      description: p.description,
      imageUrl: p.imageUrl,
      imageUrls: p.imageUrls,
      variations: p.variations,
      categories: p.categories,
      options: p.options,
      slug: p.slug,
      updatedAt: p.updatedAt,
    };
    return product;
  });
}

// ── Reads ─────────────────────────────────────────────────────────

async function listProductsUncached(options?: { onlineOnly?: boolean }): Promise<Product[]> {
  if (!(await ourCatalogueIsReady())) return listFromSquare(options);

  const supabase = getSupabase();

  // ONE QUERY FOR THE CATALOGUE, not one per product and not a page
  // of a hundred at a time. The old path made four round trips to
  // Square for a shop index: the items, a batch lookup of every
  // image, category and option, and an inventory call per chunk of
  // variations.
  let query = supabase.from("products").select(PRODUCT_COLUMNS).eq("active", true);
  // The register sells in-person-only items too, so the online filter
  // is the caller's to ask for rather than this function's to assume.
  if (options?.onlineOnly) query = query.eq("sells_online", true);

  const { data, error } = await query.order("sort", { ascending: true, nullsFirst: false }).order("name");
  if (error) throw new Error(`Couldn't read the catalogue: ${error.message}`);

  const rows = (data ?? []) as unknown as ProductRow[];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const { data: variationData, error: variationError } = await supabase
    .from("product_variations")
    .select("id, product_id, name, price_cents, sku, option_value_ids, position")
    .in("product_id", ids)
    .order("position");
  if (variationError) throw new Error(`Couldn't read variations: ${variationError.message}`);

  const variations = (variationData ?? []) as unknown as VariationRow[];
  const byProduct = new Map<string, VariationRow[]>();
  for (const v of variations) {
    const list = byProduct.get(v.product_id) ?? [];
    list.push(v);
    byProduct.set(v.product_id, list);
  }

  const [categories, stock] = await Promise.all([
    categoriesFor(ids),
    getStock(variations.map((v) => v.id), locationId()),
  ]);

  return rows.map((row) =>
    toProduct(row, byProduct.get(row.id) ?? [], categories.get(row.id) ?? [], stock),
  );
}

/**
 * One product, by id.
 *
 * Still its own function rather than a find() over listProducts. The
 * reason has changed: it used to be that loading the whole catalogue
 * to render one page took ten seconds against Square's API. It no
 * longer would, but reading four rows instead of four thousand is
 * still the right query, and the route is rendered on demand.
 */
export async function getProduct(itemId: string): Promise<Product | undefined> {
  if (!(await ourCatalogueIsReady())) {
    return (await listFromSquare({ onlineOnly: true })).find((p) => p.id === itemId);
  }

  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("id", itemId)
    .eq("active", true)
    // An item kept off the public site must not be reachable by typing
    // its URL either, which is the rule the Square channel check used
    // to enforce.
    .eq("sells_online", true)
    .maybeSingle();
  if (error) throw new Error(`Couldn't read that product: ${error.message}`);
  if (!data) return undefined;

  const row = data as unknown as ProductRow;

  const { data: variationData, error: variationError } = await supabase
    .from("product_variations")
    .select("id, product_id, name, price_cents, sku, option_value_ids, position")
    .eq("product_id", row.id)
    .order("position");
  if (variationError) throw new Error(`Couldn't read variations: ${variationError.message}`);

  const variations = (variationData ?? []) as unknown as VariationRow[];
  const [categories, stock] = await Promise.all([
    categoriesFor([row.id]),
    getStock(variations.map((v) => v.id), locationId()),
  ]);

  return toProduct(row, variations, categories.get(row.id) ?? [], stock);
}

/**
 * How many of each variation there are.
 *
 * READS OUR BOOK, not Square's. This is the function whose answer used
 * to come from `square.inventory.batchGetCounts`, which is what made
 * Square's number the truth and ours a copy. The `stock` table has
 * been the real one since 0052; this makes the shop agree.
 *
 * An untracked variation is absent from the map rather than zero,
 * exactly as a missing Square count was, so lib/stock.ts keeps reading
 * it as unlimited and a made-to-order piece stays on sale.
 */
export async function getInventoryCounts(
  variationIds: string[],
  location: string,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (variationIds.length === 0) return counts;

  const held = await getStock(variationIds, location);
  for (const [variationId, row] of held) {
    if (row.tracked) counts.set(variationId, row.quantity);
  }
  return counts;
}

/**
 * Which of these may not be discounted.
 *
 * Note the direction: it returns the INELIGIBLE ones, so anything that
 * cannot be read ends up excluded rather than quietly discounted. An
 * id we do not hold is still excluded, which is not the same as a
 * product with no marker: there we read the description and it said
 * nothing, here we could not read it at all, and guessing in favour of
 * a discount on an item we cannot see is how somebody else's
 * consignment piece gets sold at 15% off.
 *
 * Checked server-side at checkout, never trusting whatever the
 * client's cart claims.
 */
export async function getDiscountIneligibleProductIds(productIds: string[]): Promise<Set<string>> {
  const result = new Set<string>();
  if (productIds.length === 0) return result;

  if (!(await ourCatalogueIsReady())) {
    const live = await listFromSquare();
    const byId = new Map(live.map((p) => [p.id, p]));
    for (const id of productIds) {
      const product = byId.get(id);
      if (!product || !isDiscountEligible(product.description)) result.add(id);
    }
    return result;
  }

  const { data, error } = await getSupabase()
    .from("products")
    .select("id, description")
    .in("id", productIds);
  if (error) throw new Error(`Couldn't check discount eligibility: ${error.message}`);

  const seen = new Set<string>();
  for (const row of (data ?? []) as { id: string; description: string | null }[]) {
    seen.add(row.id);
    if (!isDiscountEligible(row.description ?? "")) result.add(row.id);
  }
  for (const id of productIds) {
    if (!seen.has(id)) result.add(id);
  }

  return result;
}

/**
 * Every product's id and name, and nothing more.
 *
 * The cheap half of listProducts, and what the slug map is built from.
 */
async function listCatalogNamesUncached(options?: { onlineOnly?: boolean }) {
  if (!(await ourCatalogueIsReady())) {
    return (await listFromSquare(options)).map((p) => ({ id: p.id, name: p.name, slug: p.slug }));
  }

  let query = getSupabase().from("products").select("id, name, slug").eq("active", true);
  if (options?.onlineOnly) query = query.eq("sells_online", true);

  const { data, error } = await query;
  if (error) throw new Error(`Couldn't read the catalogue: ${error.message}`);
  return ((data ?? []) as { id: string; name: string; slug: string }[]).map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
  }));
}

/**
 * Slug to id and back.
 *
 * SLUGS ARE STORED NOW. They used to be computed across the whole
 * catalogue on every lookup, because uniqueness is a property of the
 * set: two products called "Tie Dye Hoodie" cannot share a URL. That
 * worked, but it made a product's address a side effect of what else
 * happened to be in the shop, so renaming one thing could quietly move
 * another's page. The column is seeded with exactly what the old
 * computation produced, so no URL moved on the way over, and from here
 * it is a fact somebody can edit on purpose.
 *
 * NOT buildSlugMap, which is the trap here. That function derives a
 * slug from a NAME, which is right for seeding the column and wrong
 * for reading it: run over stored rows it would quietly recompute
 * every URL from the product's current name, so a slug somebody
 * edited on purpose would never take effect and renaming a product
 * would silently move its page. It still does the seeding, in
 * lib/catalogueImport.ts. Here the column is simply read.
 */
const slugMap = cache(async () => {
  const rows = await listCatalogNames({ onlineOnly: true });
  const idBySlug = new Map<string, string>();
  const slugById = new Map<string, string>();

  // Sorted by id so that if two rows ever did share a slug, which the
  // unique index in 0067 is there to prevent, the same one wins every
  // time rather than whichever the database happened to return first.
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const slug = row.slug || row.id.toLowerCase();
    if (idBySlug.has(slug)) {
      console.error(`Two products share the slug "${slug}". Ignoring ${row.id}.`);
      continue;
    }
    idBySlug.set(slug, row.id);
    slugById.set(row.id, slug);
  }

  return { idBySlug, slugById };
});

/** The canonical `/shop/<slug>` path for a product. */
export function productPath(product: Product): string {
  return `/shop/${product.slug || product.id}`;
}

/**
 * The canonical path for a product known only by its id.
 *
 * Falls back to the id, which still resolves and 301s, rather than
 * failing: a link is never broken by a catalogue hiccup.
 */
export async function productPathById(id: string): Promise<string> {
  try {
    const { slugById } = await slugMap();
    return `/shop/${slugById.get(id) ?? id}`;
  } catch {
    return `/shop/${id}`;
  }
}

export type ProductResolution =
  /** The URL is already canonical. Render it. */
  | { kind: "canonical"; product: Product }
  /** An id URL — still valid forever, but 301 it to the slug. */
  | { kind: "legacy-id"; product: Product; slug: string };

/**
 * Turns a `/shop/<segment>` URL into a product.
 *
 * Slugs win over ids, always, so a product whose name happens to
 * slugify into something id-shaped can never be shadowed by a lookup.
 *
 * Old id URLs keep resolving rather than being retired. They are
 * printed on cards, pasted into messages and sitting in Google's
 * index; the 301 moves the ranking to the slug while the original link
 * keeps working for ever. `looksLikeSquareId` keeps its name because
 * those ids are still in the wild, and new ones are minted in the same
 * shape so one rule covers both.
 */
export async function resolveProduct(segment: string): Promise<ProductResolution | undefined> {
  const { idBySlug, slugById } = await slugMap();

  const idForSlug = idBySlug.get(segment);
  if (idForSlug) {
    const product = await getProduct(idForSlug);
    if (!product) return undefined;
    return { kind: "canonical", product: { ...product, slug: segment } };
  }

  if (!looksLikeSquareId(segment)) return undefined;

  // Only ids the listing knows about resolve, which keeps the
  // online-only filter honest: an item hidden from the shop cannot be
  // reached by pasting its id.
  const slug = slugById.get(segment);
  if (!slug) return undefined;

  const product = await getProduct(segment);
  if (!product) return undefined;

  return { kind: "legacy-id", product: { ...product, slug }, slug };
}

/**
 * Which location's stock the shop sells against.
 *
 * Still Square's location id, because that is what the `stock` table
 * is keyed on and 0052 chose that deliberately. It is a string we own
 * now; Square merely issued it.
 *
 * THROWS WHEN IT IS MISSING, and that matters more than it looks. The
 * first draft of this defaulted to "default" when the variable was
 * unset, which does not fail: it quietly matches no stock row, so
 * every variation reads as zero and the entire shop renders sold out
 * with nothing in the logs. A missing configuration value should take
 * the page down loudly, not take the sales down silently.
 */
function locationId(): string {
  return getSquareLocationId();
}

/**
 * Cross-request caching for the two catalogue reads.
 *
 * Kept, though the reason has softened. These were cached because each
 * one paged Square's entire catalogue on every page view; now they are
 * two Supabase queries. The cache still earns its place on a shop
 * index that renders for everybody, and the tag is still what makes a
 * price edit show up immediately instead of up to a minute later.
 *
 * The tag keeps its name. It is revalidated from the product editor
 * now rather than from a Square webhook, but renaming a cache tag that
 * is referenced across the app buys nothing and risks a stale page
 * nobody can explain.
 */
export const SQUARE_CATALOG_TAG = "square-catalog";
const CATALOG_TTL_SECONDS = 60;

export const listCatalogNames = unstable_cache(
  async (options?: { onlineOnly?: boolean }) => listCatalogNamesUncached(options),
  ["catalog-names"],
  { revalidate: CATALOG_TTL_SECONDS, tags: [SQUARE_CATALOG_TAG] },
);

export const listProducts = unstable_cache(
  async (options?: { onlineOnly?: boolean }) => listProductsUncached(options),
  ["catalog-products"],
  { revalidate: CATALOG_TTL_SECONDS, tags: [SQUARE_CATALOG_TAG] },
);
