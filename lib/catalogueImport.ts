import "server-only";

import { listProductsFromSquare } from "@/lib/squareCatalog";
import { getSupabase } from "@/lib/supabase";
import type { ImportedProduct } from "@/lib/squareCatalog";
import type { ProductCategory } from "@/lib/types";

/**
 * Filling our catalogue from Square's, once.
 *
 * THE SEED IS THE OLD READER. The migration that made these tables
 * deliberately seeded nothing, because the Supabase mirror could not
 * do it faithfully: it has never held categories, item options or any
 * image past the first. So instead of translating a partial copy, this
 * runs the code that has been serving the shop all along and writes
 * down what it returns. What lands in our tables is, by construction,
 * exactly what the site was already showing.
 *
 * SLUGS COME ACROSS UNCHANGED, which is the part that must not be got
 * wrong. listProductsFromSquare assigns them with buildSlugIndex over
 * the whole catalogue, the same function and the same input as today,
 * so every product keeps the URL it already has. A slug that shifted
 * here would be a 404 on an indexed page and a broken link in
 * somebody's order confirmation.
 *
 * RE-RUNNABLE, and meant to be re-run: while Square hardware is still
 * on the shop floor, somebody may still add a product there. Running
 * this again brings it over. It upserts and never deletes, so a
 * product made in our own portal is not wiped by an import that has
 * never heard of it.
 */

export interface ImportResult {
  products: number;
  variations: number;
  categories: number;
  /** Products in our tables that Square no longer has. Reported, not deleted. */
  strays: string[];
}

export async function importCatalogueFromSquare(): Promise<ImportResult> {
  // Everything, not just the online half: the register sells
  // in-person-only items too, and this is the catalogue rather than a
  // shop listing.
  const products = await listProductsFromSquare();
  return writeProducts(products);
}

/**
 * Write a set of finished Products into our tables.
 *
 * Split out from the fetch so it can be exercised against made-up
 * products without Square, and so a future importer from anywhere else
 * has somewhere to go.
 */
export async function writeProducts(products: ImportedProduct[]): Promise<ImportResult> {
  const supabase = getSupabase();
  const now = new Date().toISOString();

  // ── Categories first: the links point at them.
  //
  // Parents before children, because parent_id is a foreign key onto
  // this same table and Square nests one deep. Sorting by whether a
  // row has a parent is enough for one level and says so; a deeper
  // tree would need a real topological pass.
  const categoryById = new Map<string, ProductCategory>();
  for (const product of products) {
    for (const category of product.categories) categoryById.set(category.id, category);
  }
  const categories = [...categoryById.values()].sort(
    (a, b) => Number(a.parentId !== null) - Number(b.parentId !== null),
  );

  for (const batch of chunk(categories, 100)) {
    const { error } = await supabase.from("product_categories").upsert(
      batch.map((c) => ({
        id: c.id,
        name: c.name,
        // A parent Square mentions but did not give us is dropped
        // rather than breaking the foreign key.
        parent_id: c.parentId && categoryById.has(c.parentId) ? c.parentId : null,
        updated_at: now,
      })),
      { onConflict: "id" },
    );
    if (error) throw new Error(`Couldn't write categories: ${error.message}`);
  }

  // ── Products.
  for (const batch of chunk(products, 100)) {
    const { error } = await supabase.from("products").upsert(
      batch.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        slug: p.slug,
        image_urls: p.imageUrls,
        options: p.options,
        // Square has been the only source of these, and its answer was
        // "is it on the online channel". listProductsFromSquare carries
        // that through as sellsOnline.
        sells_online: p.sellsOnline,
        sells_retail: true,
        active: true,
        owner_code: null,
        square_item_id: p.id,
        // Square's own last-modified, kept as-is. Null stays null:
        // see the column comment in 0067. Inventing a timestamp here
        // would tell Google every product changed on import day.
        updated_at: p.updatedAt,
      })),
      { onConflict: "id" },
    );
    if (error) throw new Error(`Couldn't write products: ${error.message}`);
  }

  // ── Variations, with their order preserved.
  const variationRows = products.flatMap((p) =>
    p.variations.map((v, i) => ({
      id: v.id,
      product_id: p.id,
      name: v.name,
      price_cents: v.priceCents,
      // CARRIED, NOT DROPPED. This wrote null, which quietly lost every
      // SKU in the shop: they were only ever read back out of the
      // Square mirror, and the point of this move is to stop depending
      // on a mirror of somebody else's system. Square's reader now
      // brings it across on the variation.
      sku: v.sku,
      option_value_ids: v.optionValueIds,
      position: i,
      updated_at: now,
    })),
  );
  for (const batch of chunk(variationRows, 200)) {
    const { error } = await supabase
      .from("product_variations")
      .upsert(batch, { onConflict: "id" });
    if (error) throw new Error(`Couldn't write variations: ${error.message}`);
  }

  // ── Which product is in which category.
  //
  // Replaced per product rather than merged: a category taken off an
  // item in Square has to come off here too, and an upsert alone would
  // leave it behind for ever.
  const productIds = products.map((p) => p.id);
  for (const batch of chunk(productIds, 100)) {
    const { error } = await supabase
      .from("product_category_links")
      .delete()
      .in("product_id", batch);
    if (error) throw new Error(`Couldn't clear category links: ${error.message}`);
  }

  const linkRows = products.flatMap((p) =>
    p.categories.map((c) => ({ product_id: p.id, category_id: c.id })),
  );
  for (const batch of chunk(linkRows, 200)) {
    const { error } = await supabase
      .from("product_category_links")
      .upsert(batch, { onConflict: "product_id,category_id" });
    if (error) throw new Error(`Couldn't write category links: ${error.message}`);
  }

  // ── What we hold that Square does not.
  //
  // REPORTED, NEVER DELETED. Once the portal can make products, a row
  // Square has never heard of is the normal case rather than a
  // leftover, and an importer that tidied those away would delete the
  // shop's own work the first time somebody ran it.
  const { data: held, error: heldError } = await supabase
    .from("products")
    .select("id")
    .not("square_item_id", "is", null);
  if (heldError) throw new Error(`Couldn't check for strays: ${heldError.message}`);

  const fromSquare = new Set(productIds);
  const strays = ((held ?? []) as { id: string }[])
    .map((r) => r.id)
    .filter((id) => !fromSquare.has(id));

  return {
    products: products.length,
    variations: variationRows.length,
    categories: categories.length,
    strays,
  };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
