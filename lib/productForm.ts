import type { EditableProduct, EditableVariation } from "@/lib/productStore";
import type { ProductOption } from "@/lib/types";

/**
 * Turning the product form's fields into a product.
 *
 * SPLIT OUT OF THE ACTION so it can be tested. An action file is
 * "use server", so everything in it is an exported endpoint or is
 * unreachable; parsing that nobody can call directly is parsing nobody
 * can check, and this is where the bugs live. A price read as dollars
 * instead of cents is a product sold for a hundredth of its price.
 *
 * Pure: no database, no Next, nothing but a FormData in and a product
 * out.
 */

export function readProductForm(formData: FormData): EditableProduct {
  return {
    id: str(formData, "id") || undefined,
    name: str(formData, "name"),
    description: str(formData, "description"),
    slug: str(formData, "slug"),
    // Photos are uploaded one at a time before the save and arrive as
    // hidden inputs, so the order on the page is the order stored and
    // the first is the thumbnail everywhere else.
    imageUrls: formData.getAll("imageUrl").map(String).filter(Boolean),
    options: parseOptions(str(formData, "options")),
    sellsOnline: formData.get("sellsOnline") === "on",
    sellsRetail: formData.get("sellsRetail") === "on",
    active: formData.get("active") === "on",
    sort: numberOrNull(str(formData, "sort")),
    ownerCode: str(formData, "ownerCode").trim().toUpperCase() || null,
    categoryIds: formData.getAll("categoryId").map(String).filter(Boolean),
    variations: readVariations(formData),
  };
}

export function str(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function numberOrNull(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? Math.round(n) : null;
}

/**
 * Dollars on the form, cents in the database.
 *
 * Money is stored in cents everywhere in this codebase and typed in
 * dollars by every human being, so the conversion happens exactly once,
 * here.
 *
 * ROUNDED, NOT TRUNCATED. 19.99 in floating point is
 * 1998.9999999999998 cents, and truncating that sells the thing for a
 * penny less for ever.
 */
export function dollarsToCents(value: string): number {
  // Everything but digits and a dot, so "$32.00" and "32 USD" both
  // work and a stray comma cannot turn 1,200 into 1.
  const n = Number(value.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/**
 * The variation rows, as parallel arrays.
 *
 * A form cannot post an array of objects, so each field comes back as
 * its own list and they are zipped by position. The id list is what
 * keeps an existing variation attached to its row: an empty string in
 * it means "this one is new", which is what the editor's blank row
 * sends.
 *
 * ZIPPED BY POSITION, so the lists must stay aligned. They do because
 * every row renders every field, including the hidden id and including
 * a disabled quantity box. A field rendered conditionally would shift
 * every later row onto the wrong name, which is the kind of bug that
 * reprices a whole size run.
 */
export function readVariations(formData: FormData): EditableVariation[] {
  const keys = formData.getAll("variationKey").map(String);
  const ids = formData.getAll("variationId").map(String);
  const names = formData.getAll("variationName").map(String);
  const prices = formData.getAll("variationPrice").map(String);
  const skus = formData.getAll("variationSku").map(String);
  const quantities = formData.getAll("variationQuantity").map(String);

  // ── THE CHECKBOX IS NOT ZIPPED, AND THIS IS THE WHOLE POINT ─────
  //
  // An unticked checkbox posts NOTHING. Not "off", not an empty
  // string: it is simply absent. So reading the ticks as a positional
  // list is wrong the moment any row is unticked, and wrong in the
  // worst way: with three rows where only the last is ticked, the list
  // holds one entry, it lands at index 0, and the FIRST row is read as
  // tracked while the last is read as untracked. Both answers are
  // inverted, silently, and the consequences are a made-to-order piece
  // delisted as sold out and a real one oversold as unlimited.
  //
  // So each row posts a key in a field that is always present, and the
  // checkbox posts that key as its VALUE. What comes back is the set of
  // rows that were ticked, which is what was actually being asked.
  const ticked = new Set(formData.getAll("variationTracked").map(String));

  const out: EditableVariation[] = [];
  for (let i = 0; i < names.length; i += 1) {
    const name = (names[i] ?? "").trim();
    const id = (ids[i] ?? "").trim();
    // A blank row nobody filled in is not an error, it is a blank row.
    if (!name && !id) continue;

    // UNTRACKED IS NOT ZERO, per the note above.
    const isTracked = ticked.has(keys[i] ?? `row-${i}`);
    const quantity = isTracked ? Math.max(0, Math.round(Number(quantities[i] ?? 0) || 0)) : null;

    out.push({
      id: id || undefined,
      name,
      priceCents: dollarsToCents(prices[i] ?? "0"),
      sku: (skus[i] ?? "").trim() || null,
      quantity,
    });
  }
  return out;
}

/**
 * The structured options, carried through untouched.
 *
 * The editor does not build Square's Item Options: they come from
 * imported products and the shop reads them to draw colour swatches.
 * Dropping them on every save would strip the swatches off every
 * imported product the first time somebody fixed a typo in its name,
 * so the form round-trips them as JSON in a hidden field.
 *
 * SHAPE-CHECKED RATHER THAN CAST. It arrives from a hidden field, so it
 * is whatever was in the page when it was posted, and it goes into a
 * jsonb column the shop reads to draw those swatches. A cast would put
 * anything at all in front of a customer; this puts in either a
 * ProductOption or nothing.
 */
export function parseOptions(raw: string): ProductOption[] {
  if (!raw.trim()) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error("Couldn't read the product's options; leaving them empty.");
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const options: ProductOption[] = [];
  for (const candidate of parsed) {
    if (!candidate || typeof candidate !== "object") continue;
    const option = candidate as Record<string, unknown>;
    if (typeof option.id !== "string" || typeof option.name !== "string") continue;

    const values = Array.isArray(option.values) ? option.values : [];
    options.push({
      id: option.id,
      name: option.name,
      showColors: option.showColors === true,
      values: values.flatMap((v) => {
        if (!v || typeof v !== "object") return [];
        const value = v as Record<string, unknown>;
        if (typeof value.id !== "string" || typeof value.name !== "string") return [];
        return [
          {
            id: value.id,
            name: value.name,
            color: typeof value.color === "string" ? value.color : null,
          },
        ];
      }),
    });
  }
  return options;
}
