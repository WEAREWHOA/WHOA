import "server-only";

import { listProducts } from "@/lib/catalog";

/**
 * The catalogue as a rail of garments.
 *
 * Its own loader rather than the one the games use, for one reason:
 * that one trims every product to a single photo, and this page is
 * built around turning a garment round. Square already stores every
 * image for an item in order, so front and back are imageUrls[0] and
 * imageUrls[1] where somebody uploaded both, and the toggle simply
 * does not appear where they did not.
 *
 * Everything else is trimmed hard. A rail shows a silhouette, a name
 * and a price; the option matrices and paragraph descriptions that
 * the full Product carries would all be shipped to the browser to be
 * thrown away.
 */

export interface RackGarment {
  id: string;
  name: string;
  /** One line, under the garment when it is pulled out. */
  blurb: string;
  slug: string;
  priceCents: number;
  /** Hanging, and what you see first. */
  front: string;
  /** Only where a second photo was uploaded. No toggle without it. */
  back: string | null;
  categories: string[];
  /** False once every variation is known to be out of stock. */
  inStock: boolean;
}

export interface Rack {
  garments: RackGarment[];
  categories: string[];
  /** Null unless the catalogue could not be read at all. */
  error: string | null;
}

/** Enough to tell one garment from another, short enough to sit on one line. */
function oneLine(description: string): string {
  const flat = description
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!flat) return "";
  const stop = flat.search(/[.!?](\s|$)/);
  const first = stop > 0 && stop < 120 ? flat.slice(0, stop + 1) : flat;
  if (first.length <= 96) return first;
  return first.slice(0, first.lastIndexOf(" ", 96)).trimEnd() + "…";
}

/**
 * How many hang on the rail at once.
 *
 * A real rail is packed and a web one cannot be: past about a dozen
 * each garment is a few pixels wide on a phone and the whole thing
 * reads as a smear. The rest of the catalogue is one tap away on the
 * shop, which this page links to rather than trying to replace.
 */
export const RACK_SIZE = 12;

export async function loadRack(): Promise<Rack> {
  let products: Awaited<ReturnType<typeof listProducts>>;
  try {
    products = await listProducts({ onlineOnly: true });
  } catch (err) {
    console.error("Couldn't load the catalogue for the rack:", err);
    return { garments: [], categories: [], error: "The rail is empty. Try the shop." };
  }

  const garments: RackGarment[] = products
    // A garment with no photograph cannot hang on a rail. On every
    // other surface a missing image is a grey box with a question
    // mark in it; here it would be a gap in the rail with a price
    // under it, so those items are left to the shop instead.
    .filter((p) => p.imageUrl && p.variations.length > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      blurb: oneLine(p.description ?? ""),
      slug: p.slug,
      priceCents: Math.min(...p.variations.map((v) => v.priceCents)),
      front: p.imageUrl as string,
      back: p.imageUrls[1] ?? null,
      categories: p.categories.map((c) => c.name),
      // null means Square is not tracking stock for that variation,
      // which is not the same as zero and must not read as sold out.
      inStock: p.variations.some((v) => v.inStock === null || v.inStock > 0),
    }))
    .slice(0, RACK_SIZE);

  const categories = [...new Set(garments.flatMap((g) => g.categories))].sort();

  return { garments, categories, error: null };
}
