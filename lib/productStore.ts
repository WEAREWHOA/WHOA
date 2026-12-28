import "server-only";

import { randomUUID } from "crypto";

import { getSupabase } from "@/lib/supabase";
import { getStock, setStock } from "@/lib/stockStore";
import { slugify } from "@/lib/productSlug";
import { schemaProblem, schemaProblemAdvice } from "@/lib/schemaCache";
import type { ProductCategory, ProductOption } from "@/lib/types";

/**
 * Making and changing our own products.
 *
 * THE POINT OF THE WHOLE EXERCISE. Stages 1 and 2 moved the catalogue
 * and the stock book into our own tables, which stopped Square being
 * able to overwrite them. It did not give anybody a way to add a
 * product without logging into Square's dashboard, so in practice
 * Square was still where the shop was edited. This is the other half.
 *
 * Reads live in lib/catalog.ts and are deliberately not duplicated
 * here: that file serves the shop and filters to what the public may
 * see, which is the wrong answer for an editor. The two readers below
 * exist for the editor alone and say so.
 */

/** A variation as the editor hands it over. */
export interface EditableVariation {
  /** Absent on a variation being added. */
  id?: string;
  name: string;
  priceCents: number;
  sku: string | null;
  /**
   * How many are on the shelf, or null for something not counted.
   *
   * Null is not zero and the difference is the whole of lib/stock.ts:
   * an untracked variation reads as available for ever, which is what a
   * made-to-order piece or a service wants, and zero means sold out.
   */
  quantity: number | null;
}

/** A product as the editor hands it over. */
export interface EditableProduct {
  /** Absent on a product being created. */
  id?: string;
  name: string;
  description: string;
  /** Blank derives one from the name. */
  slug: string;
  imageUrls: string[];
  options: ProductOption[];
  sellsOnline: boolean;
  sellsRetail: boolean;
  active: boolean;
  sort: number | null;
  ownerCode: string | null;
  categoryIds: string[];
  variations: EditableVariation[];
}

/** A product as the editor needs to read it back. */
export interface StoredProduct extends EditableProduct {
  id: string;
  slug: string;
  squareItemId: string | null;
  updatedAt: string | null;
  createdAt: string | null;
  categories: ProductCategory[];
}

export class ProductSaveError extends Error {
  /** Set when the failure was the schema rather than the input. */
  readonly advice?: string;

  constructor(message: string, advice?: string) {
    super(message);
    this.name = "ProductSaveError";
    this.advice = advice;
  }
}

// ── Ids ───────────────────────────────────────────────────────────

/**
 * An id for something we are making ourselves.
 *
 * SQUARE-SHAPED ON PURPOSE, and this is load-bearing rather than
 * cosmetic. `looksLikeSquareId` in lib/productSlug.ts gates whether a
 * /shop/<segment> URL that matched no slug is worth looking up at all,
 * and it tests /^[A-Z0-9]{20,32}$/. An id outside that shape would
 * resolve through its slug and 404 the moment anybody used the id form
 * of the URL, which is the form printed on cards and sitting in
 * Google's index for every product the shop has ever had.
 *
 * The WHOA prefix makes ours recognisable in a log or a database row
 * without needing to look anything up, and still satisfies the rule.
 * 26 characters all told, which is inside Square's own range.
 *
 * Built from randomUUID rather than Math.random: these end up as
 * primary keys and in URLs, and a collision is a product overwriting
 * another product.
 */
export function mintProductId(): string {
  return `WHOA${base32(22)}`;
}

/** The same, for a variation. Distinguishable at a glance from an item. */
export function mintVariationId(): string {
  return `WHOAV${base32(21)}`;
}

function base32(length: number): string {
  // A-Z and 2-7 would be real base32; the full digit range is used
  // because the only rule that matters is looksLikeSquareId's.
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "";
  while (out.length < length) {
    for (const byte of Buffer.from(randomUUID().replace(/-/g, ""), "hex")) {
      if (out.length >= length) break;
      out += alphabet[byte % alphabet.length];
    }
  }
  return out;
}

// ── Slugs ─────────────────────────────────────────────────────────

/**
 * A URL segment nothing else is using.
 *
 * The uniqueness is enforced by an index (0067), so this is about
 * giving somebody a working answer rather than about correctness: the
 * index would reject the save and the editor would have to explain a
 * database error instead of quietly using "tie-dye-hoodie-2".
 *
 * `exceptId` is what stops a product colliding with itself on every
 * save after the first.
 */
export async function uniqueSlug(desired: string, exceptId?: string): Promise<string> {
  const base = slugify(desired) || "product";

  const { data, error } = await getSupabase()
    .from("products")
    .select("id, slug")
    .like("slug", `${base}%`);
  if (error) throw new ProductSaveError(`Couldn't check the web address: ${error.message}`);

  const taken = new Set(
    ((data ?? []) as { id: string; slug: string }[])
      .filter((row) => row.id !== exceptId)
      .map((row) => row.slug),
  );

  if (!taken.has(base)) return base;
  for (let n = 2; n < 500; n += 1) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  // Five hundred products with the same name is not a case worth
  // handling gracefully, but it must still not loop or collide.
  return `${base}-${base32(6).toLowerCase()}`;
}

// ── Writing ───────────────────────────────────────────────────────

export interface SaveResult {
  id: string;
  slug: string;
  /** True when this call created the product rather than changing one. */
  created: boolean;
}

/**
 * Create or update one product, its variations and its categories.
 *
 * NOT A TRANSACTION, and worth being honest about: PostgREST has no
 * way to wrap several statements in one, so a failure halfway through
 * leaves the product saved and, say, its categories not. The order
 * below is chosen so that the halfway states are the harmless ones:
 * the product row first, because everything else references it, and
 * stock last, because stock has its own ledger and can be corrected on
 * the INVENTORY screen without anybody losing work.
 *
 * What it will not do is delete a variation that has stock or history
 * behind it. See removeVariations.
 */
export async function saveProduct(input: EditableProduct, locationId: string): Promise<SaveResult> {
  const name = input.name.trim();
  if (!name) throw new ProductSaveError("A product needs a name.");

  const variations = input.variations
    .map((v) => ({ ...v, name: v.name.trim(), sku: v.sku?.trim() || null }))
    .filter((v) => v.name || v.id);
  if (variations.length === 0) {
    throw new ProductSaveError(
      "A product needs at least one variation. If it only comes one way, call it Default.",
    );
  }
  for (const v of variations) {
    if (!Number.isFinite(v.priceCents) || v.priceCents < 0) {
      throw new ProductSaveError(`"${v.name}" needs a price of zero or more.`);
    }
    if (v.quantity !== null && (!Number.isInteger(v.quantity) || v.quantity < 0)) {
      throw new ProductSaveError(`"${v.name}" needs a count of zero or more, or no count at all.`);
    }
  }

  const supabase = getSupabase();
  const id = input.id ?? mintProductId();

  // ── WAS THERE ALREADY ONE? ASKED, NOT INFERRED ──────────────────
  //
  // This used to be `!input.id`, which was wrong as soon as the editor
  // started sending a minted id for a product that does not exist yet:
  // it has to, so that the photos uploaded before the first save are
  // filed under the id the product will actually have. With an id
  // always present, "created" inferred from its absence is always
  // false, and somebody creating their first product is told it was
  // saved rather than created.
  //
  // One head query, no rows returned. Cheap enough to be worth not
  // guessing about.
  const { count, error: existsError } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("id", id);
  if (existsError) throw saveFailure("product", existsError);
  const created = (count ?? 0) === 0;

  const slug = await uniqueSlug(input.slug.trim() || name, id);
  const now = new Date().toISOString();

  // ── The product itself.
  //
  // updated_at is set to now because this IS a real edit, which is the
  // distinction 0067's column comment draws: the import leaves it
  // alone precisely so that moving house does not tell Google every
  // product changed, and a person pressing Save is the case it exists
  // for.
  const { error } = await supabase.from("products").upsert(
    {
      id,
      name,
      description: input.description.trim(),
      slug,
      image_urls: input.imageUrls,
      options: input.options,
      sells_online: input.sellsOnline,
      sells_retail: input.sellsRetail,
      active: input.active,
      sort: input.sort,
      owner_code: input.ownerCode,
      updated_at: now,
    },
    { onConflict: "id" },
  );
  if (error) throw saveFailure("product", error);

  // ── Variations, in the order the editor listed them.
  const rows = variations.map((v, position) => ({
    id: v.id ?? mintVariationId(),
    product_id: id,
    name: v.name || "Default",
    price_cents: Math.round(v.priceCents),
    sku: v.sku,
    position,
    updated_at: now,
  }));

  const { error: variationError } = await supabase
    .from("product_variations")
    .upsert(rows, { onConflict: "id" });
  if (variationError) throw saveFailure("variations", variationError);

  // ── Categories: replaced, not merged.
  //
  // A category taken off a product has to come off, and an upsert alone
  // would leave it there for ever. Same call as the importer makes, for
  // the same reason.
  const { error: clearError } = await supabase
    .from("product_category_links")
    .delete()
    .eq("product_id", id);
  if (clearError) throw saveFailure("categories", clearError);

  const links = [...new Set(input.categoryIds.filter(Boolean))].map((category_id) => ({
    product_id: id,
    category_id,
  }));
  if (links.length > 0) {
    const { error: linkError } = await supabase
      .from("product_category_links")
      .upsert(links, { onConflict: "product_id,category_id" });
    if (linkError) throw saveFailure("categories", linkError);
  }

  // ── Stock, last, and through the ledger.
  //
  // setStock rather than a direct write, so a count set here appears in
  // the movement history alongside every other change with a reason and
  // an actor. A stock figure that changed with no record of who changed
  // it is the thing the ledger exists to prevent.
  //
  // Each one is allowed to fail on its own: a count that did not take
  // is visible and fixable on the INVENTORY screen, and losing the
  // whole save over it would lose the product.
  for (const [i, row] of rows.entries()) {
    const wanted = variations[i].quantity;
    try {
      await setStock({
        variationId: row.id,
        locationId,
        quantity: wanted ?? 0,
        tracked: wanted !== null,
        reason: "count",
        actor: "product editor",
      });
    } catch (err) {
      console.error(`Couldn't set the count for ${row.id} (${row.name}):`, err);
    }
  }

  return { id, slug, created };
}

/**
 * Take variations off a product.
 *
 * SEPARATE FROM SAVING, deliberately. Saving a product with a variation
 * missing from the list could mean "I deleted it" or "the form did not
 * send it", and the two have very different consequences: a variation
 * is the thing a cart line, an order line, a QR label and a stock row
 * are all keyed on, so removing one by accident orphans real history.
 * So the editor asks for it explicitly and this is what it calls.
 *
 * The row goes; the stock row and the movement ledger stay. History is
 * history, and a sale that happened still happened. Those rows are
 * keyed on the variation id with no foreign key, by design (0052), so
 * nothing breaks when the catalogue row is gone.
 */
export async function removeVariations(productId: string, variationIds: string[]): Promise<number> {
  const ids = variationIds.filter(Boolean);
  if (ids.length === 0) return 0;

  const { data, error } = await getSupabase()
    .from("product_variations")
    .delete()
    .eq("product_id", productId)
    .in("id", ids)
    .select("id");
  if (error) throw saveFailure("variations", error);

  return ((data ?? []) as { id: string }[]).length;
}

// ── Reading, for the editor only ──────────────────────────────────

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  variationCount: number;
  priceFromCents: number | null;
  sellsOnline: boolean;
  sellsRetail: boolean;
  active: boolean;
  ownerCode: string | null;
  /** Null for anything we made ourselves. */
  squareItemId: string | null;
  updatedAt: string | null;
}

/**
 * Every product we hold, live or not.
 *
 * NOT lib/catalog.ts's listProducts, which filters to active and, for
 * the shop, to online. An editor that cannot see the inactive products
 * cannot turn one back on, which makes "active" a one-way door.
 */
export async function listAllProducts(): Promise<ProductSummary[]> {
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, slug, image_urls, sells_online, sells_retail, active, owner_code, square_item_id, updated_at",
    )
    .order("name");
  if (error) throw saveFailure("products", error);

  const rows = (data ?? []) as unknown as {
    id: string;
    name: string;
    slug: string;
    image_urls: string[] | null;
    sells_online: boolean;
    sells_retail: boolean;
    active: boolean;
    owner_code: string | null;
    square_item_id: string | null;
    updated_at: string | null;
  }[];
  if (rows.length === 0) return [];

  // One query for the counts and the lowest price rather than one per
  // product: a listing screen with three hundred products would
  // otherwise make three hundred round trips.
  const { data: variationData, error: variationError } = await supabase
    .from("product_variations")
    .select("product_id, price_cents")
    .in("product_id", rows.map((r) => r.id));
  if (variationError) throw saveFailure("variations", variationError);

  const counts = new Map<string, { n: number; from: number }>();
  for (const v of (variationData ?? []) as { product_id: string; price_cents: number }[]) {
    const held = counts.get(v.product_id);
    if (held) {
      held.n += 1;
      held.from = Math.min(held.from, v.price_cents);
    } else {
      counts.set(v.product_id, { n: 1, from: v.price_cents });
    }
  }

  return rows.map((row) => {
    const held = counts.get(row.id);
    const images = Array.isArray(row.image_urls) ? row.image_urls : [];
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      imageUrl: images[0] ?? null,
      variationCount: held?.n ?? 0,
      priceFromCents: held?.from ?? null,
      sellsOnline: row.sells_online,
      sellsRetail: row.sells_retail,
      active: row.active,
      ownerCode: row.owner_code ?? null,
      // Normalised rather than passed through: a column the select
      // omitted and a column that is null both have to read as "there
      // is no Square item", and `undefined` leaking into a prop is how
      // a check for null quietly stops being one.
      squareItemId: row.square_item_id ?? null,
      updatedAt: row.updated_at ?? null,
    };
  });
}

/**
 * One product as the editor needs it: everything, filtered by nothing.
 *
 * Again not lib/catalog.ts's getProduct, which refuses an inactive or
 * retail-only product because the shop must not serve one. Editing is
 * the opposite requirement.
 */
export async function getProductForEditing(
  id: string,
  locationId: string,
): Promise<StoredProduct | undefined> {
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, description, slug, image_urls, options, sells_online, sells_retail, active, sort, owner_code, square_item_id, created_at, updated_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw saveFailure("product", error);
  if (!data) return undefined;

  const row = data as unknown as {
    id: string;
    name: string;
    description: string | null;
    slug: string;
    image_urls: string[] | null;
    options: ProductOption[] | null;
    sells_online: boolean;
    sells_retail: boolean;
    active: boolean;
    sort: number | null;
    owner_code: string | null;
    square_item_id: string | null;
    created_at: string | null;
    updated_at: string | null;
  };

  const { data: variationData, error: variationError } = await supabase
    .from("product_variations")
    .select("id, name, price_cents, sku, position")
    .eq("product_id", id)
    .order("position");
  if (variationError) throw saveFailure("variations", variationError);

  const variations = (variationData ?? []) as unknown as {
    id: string;
    name: string;
    price_cents: number;
    sku: string | null;
    position: number;
  }[];

  const [categories, stock] = await Promise.all([
    categoriesOf(id),
    getStock(variations.map((v) => v.id), locationId),
  ]);

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    slug: row.slug,
    imageUrls: Array.isArray(row.image_urls) ? row.image_urls : [],
    options: Array.isArray(row.options) ? row.options : [],
    sellsOnline: row.sells_online,
    sellsRetail: row.sells_retail,
    active: row.active,
    sort: row.sort,
    ownerCode: row.owner_code ?? null,
    squareItemId: row.square_item_id ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
    categories,
    categoryIds: categories.map((c) => c.id),
    variations: variations.map((v) => {
      const held = stock.get(v.id);
      return {
        id: v.id,
        name: v.name,
        priceCents: v.price_cents,
        sku: v.sku,
        // Absent means nobody has ever counted it, which the editor
        // shows as untracked rather than as zero: zero would claim the
        // shelf is empty when the truth is that nobody has looked.
        quantity: held ? (held.tracked ? held.quantity : null) : null,
      };
    }),
  };
}

/** Every category, for the picker. */
export async function listCategories(): Promise<ProductCategory[]> {
  const { data, error } = await getSupabase()
    .from("product_categories")
    .select("id, name, parent_id")
    .order("name");
  if (error) throw saveFailure("categories", error);

  return ((data ?? []) as { id: string; name: string; parent_id: string | null }[]).map((row) => ({
    id: row.id,
    name: row.name,
    parentId: row.parent_id,
  }));
}

/** A category made here rather than in Square. */
export async function createCategory(name: string, parentId: string | null): Promise<ProductCategory> {
  const clean = name.trim();
  if (!clean) throw new ProductSaveError("A category needs a name.");

  const category = { id: `WHOAC${base32(21)}`, name: clean, parent_id: parentId };
  const { error } = await getSupabase().from("product_categories").insert(category);
  if (error) throw saveFailure("categories", error);

  return { id: category.id, name: clean, parentId };
}

/**
 * Make sure these categories exist in our table, by id.
 *
 * For categories that already have an id somewhere else, which today
 * means Square's: the Art Collective umbrella and the per-artist one
 * underneath it are created in Square when a piece is approved, and
 * our tables need rows with those same ids or the product cannot be
 * linked to them and the shop's Art Collective filter does not see it.
 *
 * Upserts, so running it on every approval costs one write and never
 * duplicates. Parents first, because parent_id is a foreign key onto
 * this same table.
 */
export async function ensureCategories(categories: ProductCategory[]): Promise<void> {
  if (categories.length === 0) return;

  const known = new Set(categories.map((c) => c.id));
  const ordered = [...categories].sort(
    (a, b) => Number(a.parentId != null) - Number(b.parentId != null),
  );

  const { error } = await getSupabase()
    .from("product_categories")
    .upsert(
      ordered.map((c) => ({
        id: c.id,
        name: c.name,
        // A parent we were not also given is dropped rather than
        // breaking the foreign key.
        parent_id: c.parentId && known.has(c.parentId) ? c.parentId : null,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "id" },
    );
  if (error) throw saveFailure("categories", error);
}

async function categoriesOf(productId: string): Promise<ProductCategory[]> {
  const { data, error } = await getSupabase()
    .from("product_category_links")
    .select("category_id, product_categories(id, name, parent_id)")
    .eq("product_id", productId);
  if (error) throw saveFailure("categories", error);

  const out: ProductCategory[] = [];
  for (const link of (data ?? []) as unknown as {
    category_id: string;
    product_categories: { id: string; name: string; parent_id: string | null } | null;
  }[]) {
    const joined = Array.isArray(link.product_categories)
      ? link.product_categories[0]
      : link.product_categories;
    if (joined) out.push({ id: joined.id, name: joined.name, parentId: joined.parent_id });
  }
  return out;
}

/**
 * How many products we hold.
 *
 * Read by the editor to answer a question that matters more than it
 * looks: lib/catalog.ts switches the whole shop from Square to our
 * tables the moment this is not zero. Creating the first product
 * before the import has run would therefore leave the shop showing
 * that product and nothing else.
 */
export async function productCount(): Promise<number> {
  const { count, error } = await getSupabase()
    .from("products")
    .select("id", { count: "exact", head: true });
  if (error) throw saveFailure("products", error);
  return count ?? 0;
}

/**
 * A database failure, with the one useful thing to do about it.
 *
 * Everything in this file writes to tables 0067 added, so "the
 * migration has not run here" is a live possibility for every one of
 * these, and it is the failure a person can actually act on.
 */
function saveFailure(what: string, error: { code?: string; message?: string }): ProductSaveError {
  const problem = schemaProblem(error);
  return new ProductSaveError(
    `Couldn't save the ${what}: ${error.message ?? "the database refused it"}`,
    problem ? schemaProblemAdvice(problem, "supabase/migrations/0067_own_catalogue.sql") : undefined,
  );
}
