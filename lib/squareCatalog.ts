import { randomUUID } from "crypto";

import { type Square } from "square";

import { buildSlugIndex } from "./productSlug";
import { getSquare, getSquareLocationId } from "./square";
import type { Product, ProductCategory, ProductOption, ProductOptionValue, ProductVariation } from "./types";

/**
 * Everything that talks to Square's Catalog API.
 *
 * ON ITS WAY OUT, and kept in one file so that leaving is a deletion
 * rather than surgery. The shop used to read all of this on every page
 * render; lib/catalog.ts now reads our own tables instead, and what is
 * left here has exactly two jobs:
 *
 *   THE IMPORT. lib/catalogueImport.ts runs listProductsFromSquare once
 *   and writes down what comes back. Using the code that has been
 *   serving the shop all along is what makes the import faithful: what
 *   lands in our tables is, by construction, what the site was already
 *   showing, slugs included.
 *
 *   THE CATEGORY WRITES. While Square hardware is still ringing sales
 *   on the shop floor, an approved consignment piece still has to
 *   appear in Square's own Items list under its artist. Those helpers
 *   live here because they are Square's shape, not ours.
 *
 * When SQUARE_CATALOG_PUSH is switched off for good, this file goes
 * with it.
 */

/**
 * A product as Square describes it, plus the one thing only Square
 * knows: whether the item is on the online channel.
 *
 * Kept off the Product type itself, because once the import has run
 * that fact lives in our own `sells_online` column and nothing reads
 * Square's channels again.
 */
export interface ImportedProduct extends Product {
  sellsOnline: boolean;
}

// Square's batch endpoints (catalog.batchGet, inventory.batchGetCounts)
// document a max object-ID count per request — chunking keeps every call
// safely under that regardless of how big the real catalog gets, instead
// of relying on it happening to stay small enough.
const BATCH_CHUNK_SIZE = 100;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

interface ItemOptionMeta {
  name: string;
  showColors: boolean;
}

interface ItemOptionValueMeta {
  name: string;
  color: string | null;
}

// Builds this item's ProductOption[] (Square's structured Item Options —
// e.g. Size, Color — see CatalogItem.itemOptions/CatalogItemVariation.
// itemOptionValues) plus each variation's optionValueIds, from a lookup of
// already-fetched ITEM_OPTION/ITEM_OPTION_VAL catalog objects. A product's
// option values are derived from what its own variations actually
// reference, not the option's global value list (which Square shares
// across every item using that option), so a dropdown never offers a
// choice this specific product doesn't have. Returns an empty options
// array for an item that doesn't use Item Options at all — the common
// case of one combined variation name (e.g. "Medium / Black") — so
// AddToCart can fall back to its existing single dropdown.
function resolveItemOptions(
  data: NonNullable<Square.CatalogObject.Item["itemData"]>,
  optionMetaById: Map<string, ItemOptionMeta>,
  optionValueMetaById: Map<string, ItemOptionValueMeta>,
): { options: ProductOption[]; optionValueIdsByVariationId: Map<string, Record<string, string>> } {
  const optionValueIdsByVariationId = new Map<string, Record<string, string>>();
  const valueIdsByOption = new Map<string, Set<string>>();

  for (const variation of data.variations ?? []) {
    if (variation.type !== "ITEM_VARIATION" || !variation.itemVariationData) continue;
    const optionValueIds: Record<string, string> = {};
    for (const ov of variation.itemVariationData.itemOptionValues ?? []) {
      if (!ov.itemOptionId || !ov.itemOptionValueId) continue;
      optionValueIds[ov.itemOptionId] = ov.itemOptionValueId;
      const values = valueIdsByOption.get(ov.itemOptionId) ?? new Set<string>();
      values.add(ov.itemOptionValueId);
      valueIdsByOption.set(ov.itemOptionId, values);
    }
    optionValueIdsByVariationId.set(variation.id, optionValueIds);
  }

  const options: ProductOption[] = [];
  for (const opt of data.itemOptions ?? []) {
    const optionId = opt.itemOptionId;
    if (!optionId) continue;
    const meta = optionMetaById.get(optionId);
    const valueIds = valueIdsByOption.get(optionId);
    if (!meta || !valueIds) continue;

    const values: ProductOptionValue[] = [];
    for (const valueId of valueIds) {
      const valueMeta = optionValueMetaById.get(valueId);
      if (valueMeta) values.push({ id: valueId, name: valueMeta.name, color: valueMeta.color });
    }
    if (values.length > 0) {
      options.push({ id: optionId, name: meta.name, showColors: meta.showColors, values });
    }
  }

  return { options, optionValueIdsByVariationId };
}

// The "Channels" section on a Square item (Online Store, POS, etc.) isn't
// exposed as a simple boolean — each item just carries a list of channel
// IDs it's enabled for, so the target channel's ID has to be looked up by
// name first. Cached per server instance since channels essentially never
// change; a cold start just re-fetches once.
let onlineStoreChannelId: string | null | undefined;

// Square's built-in "Online Store" channel only exists for sellers using
// Square's own hosted site — this account doesn't (that's the storefront
// this app replaces), so there's no channel literally named that. Sellers
// without one have used a custom channel of their own naming to mark
// "show this online" (here, one named "WHOA") — SQUARE_ONLINE_CHANNEL_NAME
// lets that real name be configured instead of guessed at. Falls back to
// the "Online Store"/"online" heuristic for accounts that do have Square's
// built-in channel.
export async function getOnlineStoreChannelId(): Promise<string | null> {
  if (onlineStoreChannelId !== undefined) return onlineStoreChannelId;

  const square = getSquare();
  const page = await square.channels.list({ status: "ACTIVE" });

  const configuredName = process.env.SQUARE_ONLINE_CHANNEL_NAME?.trim().toLowerCase();

  let configured: string | null = null;
  let match: string | null = null;
  let fallback: string | null = null;
  for await (const channel of page) {
    const name = channel.name?.trim().toLowerCase();
    if (!name || !channel.id) continue;
    if (configuredName && name === configuredName) {
      configured = channel.id;
      break;
    }
    if (name === "online store") match = channel.id;
    if (!fallback && name.includes("online")) fallback = channel.id;
  }

  onlineStoreChannelId = configured ?? match ?? fallback;
  return onlineStoreChannelId;
}

// `onlineOnly` scopes results to items with the "Online Store" channel
// checked in Square — used by the public shop, which shouldn't show
// internal/private inventory. The POS register (which doesn't pass this)
// still sees everything, since staff need to sell in-person-only items too.
// The item listing itself, shared by listProducts and listCatalogNames so
// the two can never disagree about which items count as online.
async function fetchCatalogItems(options?: { onlineOnly?: boolean }) {
  const square = getSquare();
  const locationId = getSquareLocationId();

  // searchItems paginates (100 items per page by default) — a catalog
  // with more than one page's worth of items would otherwise silently
  // lose everything past the first page from /shop's listing.
  let items: NonNullable<Awaited<ReturnType<typeof square.catalog.searchItems>>["items"]> = [];
  let cursor: string | undefined;
  do {
    // Only include `cursor` on the request at all once there is one —
    // some Square SDK request validators reject a key explicitly present
    // with value `undefined` differently than the key being absent.
    const response = await square.catalog.searchItems({
      enabledLocationIds: [locationId],
      limit: 100,
      ...(cursor ? { cursor } : {}),
    });
    items = items.concat(response.items ?? []);
    cursor = response.cursor;
  } while (cursor);

  if (options?.onlineOnly) {
    const channelId = await getOnlineStoreChannelId();
    // Fail closed: if the "Online Store" channel can't be identified at
    // all, showing nothing (an obviously broken shop that gets reported)
    // is a safer default than silently showing every item, including
    // ones deliberately kept off the public site.
    items = channelId
      ? items.filter((item) => item.type === "ITEM" && item.itemData?.channels?.includes(channelId))
      : [];
  }

  return items;
}

/**
 * The whole catalogue, as Square has it.
 *
 * Everything, never just the online half: this is the catalogue
 * itself, and the register sells in-person-only items too. Which
 * items are public comes back per product as `sellsOnline`, so the
 * import can write it down once instead of the shop asking Square
 * about channels on every render.
 */
export async function listProductsFromSquare(): Promise<ImportedProduct[]> {
  const square = getSquare();
  const locationId = getSquareLocationId();

  const items = await fetchCatalogItems();
  const channelId = await getOnlineStoreChannelId();

  const imageIds = new Set<string>();
  const categoryIds = new Set<string>();
  const optionIds = new Set<string>();
  const optionValueIds = new Set<string>();
  for (const item of items) {
    if (item.type !== "ITEM" || !item.itemData) continue;
    for (const id of item.itemData.imageIds ?? []) imageIds.add(id);
    for (const opt of item.itemData.itemOptions ?? []) {
      if (opt.itemOptionId) optionIds.add(opt.itemOptionId);
    }
    for (const variation of item.itemData.variations ?? []) {
      if (variation.type !== "ITEM_VARIATION" || !variation.itemVariationData) continue;
      for (const id of variation.itemVariationData.imageIds ?? []) imageIds.add(id);
      for (const ov of variation.itemVariationData.itemOptionValues ?? []) {
        if (ov.itemOptionValueId) optionValueIds.add(ov.itemOptionValueId);
      }
    }
    for (const category of item.itemData.categories ?? []) {
      if (category.id) categoryIds.add(category.id);
    }
  }

  const imageUrlById = new Map<string, string>();
  const categoryNameById = new Map<string, string>();
  const categoryParentById = new Map<string, string | null>();
  const optionMetaById = new Map<string, ItemOptionMeta>();
  const optionValueMetaById = new Map<string, ItemOptionValueMeta>();
  const lookupIds = [...imageIds, ...categoryIds, ...optionIds, ...optionValueIds];
  for (const idBatch of chunk(lookupIds, BATCH_CHUNK_SIZE)) {
    const lookupResponse = await square.catalog.batchGet({ objectIds: idBatch });
    for (const obj of lookupResponse.objects ?? []) {
      if (obj.type === "IMAGE" && obj.imageData?.url) {
        imageUrlById.set(obj.id, obj.imageData.url);
      } else if (obj.type === "CATEGORY" && obj.id && obj.categoryData?.name) {
        categoryNameById.set(obj.id, obj.categoryData.name);
        categoryParentById.set(obj.id, obj.categoryData.parentCategory?.id ?? null);
      } else if (obj.type === "ITEM_OPTION" && obj.id && obj.itemOptionData) {
        optionMetaById.set(obj.id, {
          name: obj.itemOptionData.displayName || obj.itemOptionData.name || "Option",
          showColors: Boolean(obj.itemOptionData.showColors),
        });
      } else if (obj.type === "ITEM_OPTION_VAL" && obj.id && obj.itemOptionValueData) {
        optionValueMetaById.set(obj.id, {
          name: obj.itemOptionValueData.name ?? "",
          color: obj.itemOptionValueData.color ?? null,
        });
      }
    }
  }

  const variationIds: string[] = [];
  for (const item of items) {
    if (item.type !== "ITEM" || !item.itemData) continue;
    for (const variation of item.itemData.variations ?? []) {
      if (variation.type === "ITEM_VARIATION") variationIds.push(variation.id);
    }
  }

  const inventoryByVariationId = await getInventoryCountsFromSquare(variationIds, locationId);

  const products: ImportedProduct[] = [];
  for (const item of items) {
    if (item.type !== "ITEM" || !item.itemData) continue;
    const data = item.itemData;

    const { options, optionValueIdsByVariationId } = resolveItemOptions(data, optionMetaById, optionValueMetaById);

    const variations: ProductVariation[] = [];
    for (const variation of data.variations ?? []) {
      if (variation.type !== "ITEM_VARIATION" || !variation.itemVariationData) continue;
      const varData = variation.itemVariationData;
      variations.push({
        id: variation.id,
        name: varData.name ?? "Default",
        priceCents: Number(varData.priceMoney?.amount ?? 0),
        inStock: inventoryByVariationId.get(variation.id) ?? null,
        // Read straight off Square's variation, where it has always
        // been. It used to be dropped here and picked up again from the
        // mirror (0055) by whoever needed it; now it travels with the
        // variation into our own catalogue, so the import does not lose
        // every SKU in the shop on the way over.
        sku: varData.sku ?? null,
        optionValueIds: optionValueIdsByVariationId.get(variation.id) ?? {},
      });
    }

    const imageUrls: string[] = [];
    for (const id of data.imageIds ?? []) {
      const url = imageUrlById.get(id);
      if (url) imageUrls.push(url);
    }

    const categories: ProductCategory[] = [];
    for (const category of data.categories ?? []) {
      if (!category.id) continue;
      const name = categoryNameById.get(category.id);
      if (name) {
        categories.push({ id: category.id, name, parentId: categoryParentById.get(category.id) ?? null });
      }
    }

    products.push({
      id: item.id,
      name: data.name ?? "Untitled",
      description: data.descriptionPlaintext ?? data.description ?? "",
      imageUrl: imageUrls[0] ?? null,
      imageUrls,
      variations,
      categories,
      options,
      slug: "",
      updatedAt: item.updatedAt ?? null,
      // Fails closed, as the shop listing always has: an account whose
      // online channel cannot be identified gets nothing marked
      // public, which is an obviously broken shop somebody reports,
      // rather than every private item quietly going on sale.
      sellsOnline: Boolean(channelId && data.channels?.includes(channelId)),
    });
  }

  // Slugs are assigned here, over the finished set, because uniqueness is
  // a property of the catalog rather than of any one item: two products
  // called "Tie Dye Hoodie" can't share a URL.
  const { slugById } = buildSlugIndex(products);
  for (const product of products) {
    product.slug = slugById.get(product.id) ?? product.id.toLowerCase();
  }

  return products;
}

/**
 * Square's counts, for the seed and nothing else.
 *
 * After the import our own `stock` table is the only answer to "how
 * many are there", and lib/catalog.ts reads it. This exists so a shop
 * whose stock book has never been filled in starts from the numbers
 * Square had rather than from zero.
 */
export async function getInventoryCountsFromSquare(
  variationIds: string[],
  locationId: string,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (variationIds.length === 0) return counts;

  const square = getSquare();

  for (const idBatch of chunk(variationIds, BATCH_CHUNK_SIZE)) {
    const page = await square.inventory.batchGetCounts({
      catalogObjectIds: idBatch,
      locationIds: [locationId],
      states: ["IN_STOCK"],
    });

    // batchGetCounts paginates just like catalog.searchItems does —
    // reading only `page.data` (the first page) would silently
    // under-report stock for anything past it once there's enough real
    // inventory to span pages.
    for await (const count of page) {
      if (!count.catalogObjectId) continue;
      const existing = counts.get(count.catalogObjectId) ?? 0;
      counts.set(count.catalogObjectId, existing + Number(count.quantity ?? 0));
    }
  }

  return counts;
}

// The umbrella category holding every artist's inventory, with each
// artist's own subcategory nested underneath it in Square (see
// getOrCreateArtistCategoryId below) — so Square's own Items list and
// reports show "Art Collective > <Artist Name>" instead of one flat,
// undifferentiated pile. Promo codes/discounts never apply to anything in
// it (everyone's cut except WHOA's own WHOAdega/WHOA products) — see
// checkoutAction. Was named "Artist Sales" before this hierarchy existed;
// getOrCreateArtCollectiveCategoryId renames the existing category in
// place (same id) rather than abandoning it, so every item already
// assigned to it stays assigned.
export const ART_COLLECTIVE_CATEGORY_DISPLAY_NAME = "Art Collective";
const LEGACY_ARTIST_SALES_CATEGORY_NAME = "artist sales";

async function findCategoryObjectByName(name: string): Promise<Square.CatalogObject.Category | undefined> {
  const key = name.trim().toLowerCase();
  const square = getSquare();
  const page = await square.catalog.list({ types: "CATEGORY" });
  for await (const obj of page) {
    if (obj.type === "CATEGORY" && obj.categoryData?.name?.trim().toLowerCase() === key) return obj;
  }
  return undefined;
}

let artCollectiveCategoryId: string | undefined;

// Get-or-create for the top-level "Art Collective" category, including a
// one-time migration: if it's still sitting under the old "Artist Sales"
// name, renames that exact object in place instead of creating a second,
// disconnected one. Cached per server instance — categories essentially
// never change once resolved.
export async function getOrCreateArtCollectiveCategoryId(): Promise<string> {
  if (artCollectiveCategoryId) return artCollectiveCategoryId;

  const existing = await findCategoryObjectByName(ART_COLLECTIVE_CATEGORY_DISPLAY_NAME);
  if (existing?.id) {
    artCollectiveCategoryId = existing.id;
    return existing.id;
  }

  const square = getSquare();

  const legacy = await findCategoryObjectByName(LEGACY_ARTIST_SALES_CATEGORY_NAME);
  if (legacy?.id) {
    const response = await square.catalog.object.upsert({
      idempotencyKey: `category-rename-${randomUUID()}`,
      object: {
        ...legacy,
        categoryData: { ...legacy.categoryData, name: ART_COLLECTIVE_CATEGORY_DISPLAY_NAME },
      },
    });
    const renamedId = response.catalogObject?.id;
    if (renamedId) {
      artCollectiveCategoryId = renamedId;
      return renamedId;
    }
  }

  const response = await square.catalog.object.upsert({
    idempotencyKey: `category-${randomUUID()}`,
    object: {
      type: "CATEGORY",
      id: `#category-${randomUUID()}`,
      categoryData: { name: ART_COLLECTIVE_CATEGORY_DISPLAY_NAME, isTopLevel: true },
    },
  });

  const id = response.catalogObject?.id;
  if (!id) throw new Error(`Square did not return a category id for "${ART_COLLECTIVE_CATEGORY_DISPLAY_NAME}"`);
  artCollectiveCategoryId = id;
  return id;
}

// Get-or-create for one artist's subcategory, nested under Art Collective
// via categoryData.parentCategory. If the category already exists but was
// created before this hierarchy existed (or its parent ever changes),
// patches the parent link in place rather than leaving it a stray
// top-level category. Cached per server instance per artist name. Not
// deduped across concurrent cold-start calls for a brand-new artist — an
// extremely rare race (two approvals for the same never-before-seen
// artist within milliseconds) that would just leave one harmless
// duplicate category to merge by hand in Square, not worth guarding
// against here.
const artistCategoryIdByName = new Map<string, string>();

export async function getOrCreateArtistCategoryId(artistName: string, parentCategoryId: string): Promise<string> {
  const key = artistName.trim().toLowerCase();
  const cached = artistCategoryIdByName.get(key);
  if (cached) return cached;

  const square = getSquare();
  const existing = await findCategoryObjectByName(artistName);

  if (existing?.id) {
    if (existing.categoryData?.parentCategory?.id !== parentCategoryId) {
      await square.catalog.object.upsert({
        idempotencyKey: `category-parent-${randomUUID()}`,
        object: {
          ...existing,
          categoryData: { ...existing.categoryData, parentCategory: { id: parentCategoryId } },
        },
      });
    }
    artistCategoryIdByName.set(key, existing.id);
    return existing.id;
  }

  const response = await square.catalog.object.upsert({
    idempotencyKey: `category-${randomUUID()}`,
    object: {
      type: "CATEGORY",
      id: `#category-${randomUUID()}`,
      categoryData: { name: artistName.trim(), parentCategory: { id: parentCategoryId } },
    },
  });

  const id = response.catalogObject?.id;
  if (!id) throw new Error(`Square did not return a category id for "${artistName}"`);
  artistCategoryIdByName.set(key, id);
  return id;
}

// Given a set of catalog item (product) IDs, returns the subset that must
// NOT take an ambassador/promo discount, decided by the marker in each
// item's own Square description (see lib/discountEligibility.ts).
//
