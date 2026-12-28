import "server-only";

import { getSquare, getSquareLocationId } from "@/lib/square";
import { getOnlineStoreChannelId } from "@/lib/squareCatalog";
import { getSupabase } from "@/lib/supabase";
import type { StoredProduct } from "@/lib/productStore";

/**
 * Our products, pushed out to Square.
 *
 * ONE WAY, ALWAYS. Nothing in here reads Square's catalogue back into
 * ours. That is the whole point of the five stages this finishes:
 * Square stopped being the shop's brain, and a push that read back
 * would quietly make it one again the first time somebody edited a
 * price in Square's dashboard.
 *
 * WHY IT EXISTS AT ALL, given that. Because a Square Terminal is still
 * on the shop floor and cannot ring up something it has never heard
 * of. A product created in the portal would be invisible at the
 * counter without this. When the register is WHOA's own, the switch
 * goes off and nothing here runs again.
 *
 * NEVER THROWS. A product saved in the portal is saved whether or not
 * Square accepts it. Losing an edit because somebody else's API was
 * having a bad minute would be the tail wagging the dog, and the next
 * save pushes again.
 */

export interface PushResult {
  /** False when the push was off, or failed, or there was nothing to do. */
  pushed: boolean;
  squareItemId?: string;
  /**
   * True when nothing was sent because nothing needed to be.
   *
   * KEPT APART FROM A FAILURE, because the two read completely
   * differently to whoever saved the product. "Square did not take it"
   * is something to act on; "Square already has this one" is not, and
   * showing it as a warning on every edit of an imported product
   * teaches people to ignore the banner that matters.
   */
  skipped?: boolean;
  /** For the logs and the screen. Not an exception. */
  problem?: string;
}

/**
 * Create or update the Square item for one of our products.
 *
 * Idempotent on our product id: the first push records the Square item
 * id on our row, and later pushes update that same item rather than
 * making another.
 */
export async function pushProductToSquare(product: StoredProduct): Promise<PushResult> {
  if (product.variations.length === 0) {
    return { pushed: false, skipped: true, problem: "Nothing to sell, so nothing was sent." };
  }

  try {
    const square = getSquare();
    const onlineChannelId = product.sellsOnline ? await getOnlineStoreChannelId() : null;

    // ── READ BEFORE WRITING, AND WHY THAT IS NOT A CONTRADICTION ─
    //
    // Square's upsert REPLACES an item: every field left out is
    // cleared. Our model of a product does not include everything
    // Square holds for one it created, most obviously its images,
    // which Square stores as its own objects rather than as the URLs
    // we keep. Writing blind would strip the photographs off an
    // imported product, quietly, one edit at a time.
    //
    // So the existing item is read first and ours is merged into it.
    // "One way" means Square's data never becomes OUR data, and it
    // does not here: nothing read is stored, shown or trusted. It is
    // read so that a write does not destroy what it was not asked to
    // touch. An earlier version of this skipped imported products
    // rather than read them, which avoided the destruction and left a
    // worse bug in its place: a price changed in the portal never
    // reached the till, on the 698 products that are the whole shop.
    const before = product.squareItemId ? await existingItem(product.squareItemId) : null;

    // ── THE IDS SQUARE WILL USE ─────────────────────────────────
    //
    // An existing Square id for anything we have pushed before, so
    // this updates rather than duplicates; a "#" placeholder for
    // anything new, which is how Square's upsert asks to be given one.
    //
    // The placeholders are derived from OUR ids rather than counted,
    // so a variation keeps its place across pushes even if the
    // editor reorders the rows.
    const itemId = product.squareItemId ?? `#${safe(product.id)}`;

    // A StoredProduct read back from our tables always has ids; the
    // type allows them to be absent because the same shape is what the
    // editor posts for a variation being added. Anything without one
    // has not been saved and cannot be pushed.
    const saved = product.variations.filter((v): v is typeof v & { id: string } => Boolean(v.id));
    if (saved.length === 0) {
      return { pushed: false, problem: "Save the product before sending it to Square." };
    }

    const existing = await squareVariationIds(saved.map((v) => v.id));

    // What Square currently holds for each variation, by Square's id,
    // so the merge above can keep the parts we do not model.
    const beforeVariations = new Map(
      (before?.variations ?? []).flatMap((v) => (v.id ? [[v.id, v] as const] : [])),
    );

    const response = await square.catalog.object.upsert({
      // Keyed on our product and the moment, not on our product alone:
      // Square treats a repeated idempotency key as the same request
      // and would return the first push's result for every later edit.
      idempotencyKey: `whoa-product-${product.id}-${Date.now()}`,
      object: {
        type: "ITEM",
        id: itemId,
        presentAtAllLocations: true,
        itemData: {
          // EVERYTHING SQUARE ALREADY HAD, first. Images, categories,
          // the reporting category, tax ids, modifier lists, anything
          // Square has that we do not model. Then our fields over the
          // top. What is not named below is preserved exactly.
          ...(before?.itemData ?? {}),
          name: product.name,
          descriptionPlaintext: product.description || undefined,
          // Only when we sell it online. A retail-only product has no
          // business on the online store channel, and Square is where
          // somebody would notice it had appeared there.
          channels: onlineChannelId ? [onlineChannelId] : undefined,
          variations: saved.map((variation) => {
            const squareId = existing.get(variation.id) ?? variation.id;
            const had = beforeVariations.get(squareId);
            return {
              type: "ITEM_VARIATION" as const,
              id: had ? squareId : `#${safe(variation.id)}`,
              presentAtAllLocations: true,
              itemVariationData: {
                // Same rule one level down: per-location price
                // overrides, measurement units and the rest are
                // Square's and are kept.
                ...(had?.itemVariationData ?? {}),
                itemId: before?.id,
                name: variation.name || "Default",
                pricingType: "FIXED_PRICING" as const,
                priceMoney: {
                  amount: BigInt(Math.max(0, Math.round(variation.priceCents))),
                  currency: "USD" as const,
                },
                sku: variation.sku ?? undefined,
                // OFF, DELIBERATELY, and this is the decision that
                // keeps stage 2 intact. If Square tracked inventory
                // for these it would hold its own count, that count
                // would drift from ours the first time anything sold
                // anywhere else, and whichever number somebody looked
                // at would be the wrong one. Our book is the book.
                // Square's job here is to know the thing exists and
                // what it costs.
                trackInventory: false,
              },
            };
          }),
        },
      },
    });

    const created = response.catalogObject;
    if (!created?.id) return { pushed: false, problem: "Square did not return an item id." };

    await recordSquareIds(product, {
      id: created.id,
      variations:
        created.type === "ITEM"
          ? (created.itemData?.variations ?? []).map((variation) => ({
              id: variation.type === "ITEM_VARIATION" ? variation.id : undefined,
              name:
                variation.type === "ITEM_VARIATION"
                  ? variation.itemVariationData?.name
                  : undefined,
            }))
          : [],
    });
    return { pushed: true, squareItemId: created.id };
  } catch (err) {
    console.error(`Couldn't push product ${product.id} to Square:`, err);
    return {
      pushed: false,
      problem: err instanceof Error ? err.message : "Square refused the product.",
    };
  }
}

/**
 * Take a product off the Square catalogue.
 *
 * Used when a product stops being sold, so the Terminal stops offering
 * something the website no longer lists. Deletes rather than hides,
 * because Square's own "archive" is a different concept and leaving a
 * dead item in the search results at the counter is how the wrong
 * thing gets rung up.
 */
export async function removeProductFromSquare(squareItemId: string): Promise<PushResult> {
  try {
    await getSquare().catalog.object.delete({ objectId: squareItemId });
    return { pushed: true, squareItemId };
  } catch (err) {
    console.error(`Couldn't remove Square item ${squareItemId}:`, err);
    return {
      pushed: false,
      problem: err instanceof Error ? err.message : "Square refused the deletion.",
    };
  }
}

/**
 * What Square called the things it just made.
 *
 * WITHOUT THIS THE PUSH IS WORSE THAN NOTHING. A sale rung up on the
 * Terminal arrives naming Square's variation id; our stock, labels and
 * cart lines are keyed on ours. With no correspondence written down,
 * apply_square_sale is handed an id our book has never seen, creates a
 * row for it, and decrements that: the real shelf never moves and the
 * shop oversells everything it has pushed, with the count looking
 * healthy throughout.
 *
 * Matched back by variation NAME, because Square does not promise to
 * return variations in the order they were sent. Same reasoning, and
 * the same trap, as pairVariationIds in lib/artCollective.ts.
 */
async function recordSquareIds(
  product: StoredProduct,
  created: { id: string; variations: { id?: string | null; name?: string | null }[] },
): Promise<void> {
  const supabase = getSupabase();

  if (created.id !== product.squareItemId) {
    const { error } = await supabase
      .from("products")
      .update({ square_item_id: created.id })
      .eq("id", product.id);
    if (error) console.error(`Couldn't record Square's item id for ${product.id}:`, error.message);
  }

  const idByName = new Map<string, string>();
  for (const variation of created.variations) {
    if (!variation.id || !variation.name) continue;
    if (!idByName.has(variation.name)) idByName.set(variation.name, variation.id);
  }

  for (const ours of product.variations) {
    if (!ours.id) continue;
    const theirs = idByName.get(ours.name || "Default");
    // Nothing to write when Square kept our own id, which is every
    // product that came from Square in the first place.
    if (!theirs || theirs === ours.id) continue;

    const { error } = await supabase
      .from("product_variations")
      .update({ square_variation_id: theirs })
      .eq("id", ours.id);
    if (error) {
      console.error(`Couldn't record Square's id for variation ${ours.id}:`, error.message);
    }
  }
}

/**
 * The Square item as it stands, so a write can keep what it does not
 * change.
 *
 * Returns null when there is nothing there, which is the normal case
 * for a product being pushed for the first time, and also when the
 * read fails. A failed read means the merge has nothing to preserve,
 * so the push goes ahead with our fields alone: that is the old
 * behaviour, and it is better than refusing to save a price.
 */
async function existingItem(squareItemId: string): Promise<{
  id: string;
  itemData: Record<string, unknown>;
  variations: { id?: string; itemVariationData?: Record<string, unknown> }[];
} | null> {
  try {
    const response = await getSquare().catalog.object.get({ objectId: squareItemId });
    const object = response.object;
    if (!object || object.type !== "ITEM") return null;

    const itemData = (object.itemData ?? {}) as Record<string, unknown>;
    const variations = (object.itemData?.variations ?? []).flatMap((variation) =>
      variation.type === "ITEM_VARIATION" && variation.id
        ? [
            {
              id: variation.id,
              itemVariationData: (variation.itemVariationData ?? {}) as Record<string, unknown>,
            },
          ]
        : [],
    );

    // The variations are rebuilt from ours, so they must not also
    // arrive through the spread of itemData.
    const { variations: _ignored, ...rest } = itemData;
    void _ignored;

    return { id: object.id, itemData: rest, variations };
  } catch (err) {
    console.error(`Couldn't read Square item ${squareItemId} before updating it:`, err);
    return null;
  }
}

/** The Square ids we already hold for these variations, if any. */
async function squareVariationIds(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;

  const { data, error } = await getSupabase()
    .from("product_variations")
    .select("id, square_variation_id")
    .in("id", ids);
  if (error) {
    console.error("Couldn't read the Square variation links:", error.message);
    return out;
  }

  for (const row of (data ?? []) as { id: string; square_variation_id: string | null }[]) {
    if (row.square_variation_id) out.set(row.id, row.square_variation_id);
  }
  return out;
}

/**
 * A Square placeholder id, which may hold letters, digits, hyphens and
 * underscores and nothing else.
 *
 * Ours already satisfy that, so this is a guard rather than a
 * transformation: an id that somehow did not would otherwise be
 * rejected by Square with an error about a field nobody has heard of.
 */
function safe(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, "");
}

/** Where the register sells from. Kept here so callers need not care. */
export function pushLocationId(): string {
  return getSquareLocationId();
}
