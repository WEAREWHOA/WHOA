import "server-only";

import { listProducts } from "@/lib/catalog";
import { RACK_GARMENTS } from "@/lib/rackGarments";

/**
 * What hangs on the rail, and what it costs.
 *
 * The pictures and the prices come from different places on purpose.
 *
 * The PICTURES are the curated hanger shots in lib/rackGarments.ts.
 * They cannot come from Square, because Square holds photographs of
 * these garments on people, and a person wearing a t-shirt does not
 * cut out into a t-shirt on a hanger. A rail of torsos is not a
 * rail.
 *
 * The PRICE and the LINK come from Square when it can be matched,
 * so the rail never shows a number that has gone stale. Matching is
 * by explicit tokens rather than anything clever: a fuzzy match that
 * silently puts the hoodie's price under a tee is worse than no
 * price at all, which is why a garment that matches nothing shows
 * none and links to the shop instead.
 *
 * A Square outage therefore costs the rail its prices and nothing
 * else. The rail still renders, which is the whole reason the
 * pictures are not loaded from there.
 */

export interface RackGarment {
  id: string;
  name: string;
  blurb: string;
  /** Where "see availability" and "take it" go. */
  href: string;
  /** Null when no catalogue match was found, or Square was unreachable. */
  priceCents: number | null;
  front: string;
  /** Every garment here has a back. The toggle is the point of the page. */
  back: string;
  /** False only when Square says every variation is out of stock. */
  inStock: boolean;
}

export interface Rack {
  garments: RackGarment[];
  /** Set when the pictures themselves could not be built, which should be never. */
  error: string | null;
  /** True when prices are missing because Square could not be read. */
  pricesUnavailable: boolean;
}

/** Lowercase, no accents, letters and digits only. "WHOAkémon" -> "whoakemon". */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Which Square product, if any, is this garment.
 *
 * Every token must appear and no excluded token may. The excludes
 * are load-bearing: "whoakemon" plus "tee" matches the acid wash
 * one just as well as the black one, and whichever Square returned
 * first would win.
 */
const MATCH: Record<string, { all: string[]; none?: string[] }> = {
  "music-heals": { all: ["music", "heals"] },
  "whoakemon-hoodie": { all: ["whoakemon", "hoodie"] },
  "whoakemon-tee-acid": { all: ["whoakemon", "acid"] },
  "whoakemon-tee-black": { all: ["whoakemon"], none: ["acid", "hoodie"] },
  // "upport" rather than "support" on purpose: the print reads
  // $UPPORT, norm() drops the dollar sign, and the shop's own slug
  // is upport-local-art-tee. As a substring it still matches a
  // product named "Support Local Art", so this works whichever way
  // the register spells it.
  "support-local-art": { all: ["upport", "local", "art"] },
};

export async function loadRack(): Promise<Rack> {
  let products: Awaited<ReturnType<typeof listProducts>> = [];
  let pricesUnavailable = false;

  try {
    products = await listProducts({ onlineOnly: true });
  } catch (err) {
    // The rail is pictures first. Losing Square costs the prices and
    // leaves everything else standing.
    console.error("Couldn't read the catalogue for the rack's prices:", err);
    pricesUnavailable = true;
  }

  const indexed = products.map((p) => ({ p, key: norm(p.name) }));

  const garments: RackGarment[] = RACK_GARMENTS.map((g) => {
    const rule = MATCH[g.id];
    const hit = rule
      ? indexed.find(
          ({ key }) =>
            rule.all.every((t) => key.includes(t)) &&
            !(rule.none ?? []).some((t) => key.includes(t)),
        )
      : undefined;
    const p = hit?.p;

    return {
      id: g.id,
      name: g.name,
      blurb: g.blurb,
      href: p ? `/shop/${p.slug}` : g.href,
      priceCents:
        p && p.variations.length > 0
          ? Math.min(...p.variations.map((v) => v.priceCents))
          : null,
      front: g.front,
      back: g.back,
      // null means Square is not tracking stock for that variation,
      // which is not the same as zero and must not read as sold out.
      // No match at all is not a reason to call something sold out.
      inStock: p ? p.variations.some((v) => v.inStock === null || v.inStock > 0) : true,
    };
  });

  return { garments, error: null, pricesUnavailable };
}
