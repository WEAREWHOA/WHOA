import "server-only";

import { listProducts } from "@/lib/catalog";
import { RACK_GARMENTS, type RackColorwayStatic } from "@/lib/rackGarments";
import { variationInStock } from "@/lib/stock";
import type { Product, ProductVariation } from "@/lib/types";

/**
 * What hangs on the rail, what it comes in, and what it costs.
 *
 * The pictures and the prices come from different places on purpose.
 *
 * The PICTURES are the curated hanger shots in lib/rackGarments.ts.
 * They cannot come from Square, because Square holds photographs of
 * these garments on people, and a person wearing a t-shirt does not
 * cut out into a t-shirt on a hanger. A rail of torsos is not a
 * rail.
 *
 * The SIZES, the PRICE and the LINK come from Square when it can be
 * matched, so the rail never offers a size that is not for sale or
 * shows a number that has gone stale. A garment that matches nothing
 * shows neither and links to the shop instead.
 *
 * The COLOURS come from both. A colourway with its own photographs is
 * listed in lib/rackGarments.ts. A colour Square sells that has no
 * photograph is added here as a tint of the nearest photograph, so
 * the rail can show roughly what it looks like and say exactly what
 * it costs. Nothing on the rail is a colour that cannot be bought.
 *
 * A Square outage therefore costs the rail its sizes and prices and
 * nothing else. The rail still renders, and the photographed
 * colourways still dye, which is the whole reason the pictures are
 * not loaded from there.
 */

/** One thing that can go in the cart: this garment, this colour, this size. */
export interface RackVariant {
  variationId: string;
  productId: string;
  productName: string;
  /** Square's own name for it, which is what the cart and the packing slip show. */
  variationName: string;
  /** What the chip on the rail says. Empty when there is nothing to choose. */
  label: string;
  priceCents: number;
  /** False means it is a pre-order, not that it cannot be bought. */
  inStock: boolean;
  imageUrl: string | null;
}

export interface RackColorway {
  id: string;
  name: string;
  /** The colour of the swing tag. Null when Square names a colour nobody can draw. */
  swatch: string | null;
  front: string;
  back: string;
  /**
   * Null when `front` and `back` are photographs of this colour. A
   * hex when they are photographs of another colour and the rail
   * should dye them to this one.
   */
  tint: string | null;
  href: string;
  /** Cheapest size. Null when no catalogue match was found, or Square was unreachable. */
  priceCents: number | null;
  /** False only when Square says every size in this colour is off the shelf. */
  inStock: boolean;
  variants: RackVariant[];
  /** What to call the row of chips: sizes are "Size", anything else is not. */
  variantLabel: "Size" | "Option";
}

export interface RackGarment {
  id: string;
  name: string;
  blurb: string;
  /** Never empty. The first one is what hangs on the rail. */
  colorways: RackColorway[];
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
 * Colour names to something a swing tag can be painted with.
 *
 * Only used when Square has a colour by name and no hex for it, which
 * is every item that names its variations "Black / M" rather than
 * using Item Options. Garment colours, not CSS colours: "navy" here
 * is the navy of a sweatshirt, and "cream" is not #fffdd0.
 */
const COLOR_HEX: Record<string, string> = {
  black: "#17171a",
  white: "#f4f2ec",
  offwhite: "#ece7da",
  cream: "#e9dfc6",
  natural: "#e4d9bf",
  bone: "#e2dccb",
  sand: "#cdb994",
  tan: "#b99a6b",
  khaki: "#a89a6c",
  brown: "#6b4a34",
  chocolate: "#4a3024",
  grey: "#8b8f98",
  gray: "#8b8f98",
  heather: "#a3a6ab",
  heathergrey: "#a3a6ab",
  heathergray: "#a3a6ab",
  charcoal: "#3b3d42",
  acidwash: "#8b8f98",
  red: "#c22b2b",
  maroon: "#6d1f2a",
  burgundy: "#6d1f2a",
  pink: "#f2a3bd",
  hotpink: "#e84f93",
  orange: "#e9792b",
  peach: "#f3b98f",
  yellow: "#f0c92e",
  mustard: "#c99a2c",
  gold: "#c99a2c",
  green: "#3f8f4f",
  forest: "#24513a",
  forestgreen: "#24513a",
  olive: "#6c6a3a",
  sage: "#9cab8a",
  mint: "#a9dcc0",
  teal: "#1f7f82",
  blue: "#2f61c4",
  royal: "#2449b0",
  royalblue: "#2449b0",
  navy: "#1d2740",
  lightblue: "#9fc3e6",
  skyblue: "#9fc3e6",
  babyblue: "#a9cdea",
  purple: "#6a3fa0",
  lavender: "#b9a5dc",
  lilac: "#c3aee0",
};

const SIZE_RE =
  /^(xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl|[2-5]x|small|medium|large|x-?large|xx-?large|extra large|one size|os|o\/s|youth .+|kids .+|\d{1,2})$/i;

interface ColorGroup {
  name: string;
  hex: string | null;
  variants: RackVariant[];
}

interface Split {
  /** Null when the product is not sold in more than one named colour. */
  colors: ColorGroup[] | null;
  all: RackVariant[];
}

function toVariant(p: Product, v: ProductVariation, label: string): RackVariant {
  return {
    variationId: v.id,
    productId: p.id,
    productName: p.name,
    variationName: v.name,
    label,
    priceCents: v.priceCents,
    inStock: variationInStock(v),
    imageUrl: p.imageUrl,
  };
}

/**
 * Take a Square product apart into colours and the sizes within them.
 *
 * Two ways a product can say what colour it is. Item Options are the
 * structured way, and come with a hex. The other way is the variation
 * name, "Black / M", which is how most of the catalogue is entered
 * and has to be read rather than looked up. The reading is strict: it
 * only counts as a colour dimension when EVERY variation names exactly
 * one colour, because a product where half the names parse is a
 * product whose other half would vanish from the rail.
 */
function splitProduct(p: Product): Split {
  const colorOption =
    p.options.find((o) => o.showColors) ?? p.options.find((o) => /colou?r/i.test(o.name));

  if (colorOption) {
    const others = p.options.filter((o) => o.id !== colorOption.id);
    const labelOf = (v: ProductVariation) =>
      others
        .map((o) => o.values.find((val) => val.id === v.optionValueIds[o.id])?.name)
        .filter(Boolean)
        .join(" / ");
    const colors = colorOption.values
      .map((value) => ({
        name: value.name,
        hex: value.color ?? COLOR_HEX[norm(value.name)] ?? null,
        variants: p.variations
          .filter((v) => v.optionValueIds[colorOption.id] === value.id)
          .map((v) => toVariant(p, v, labelOf(v))),
      }))
      .filter((c) => c.variants.length > 0);
    return {
      colors: colors.length > 0 ? colors : null,
      all: p.variations.map((v) => toVariant(p, v, labelOf(v) || v.name)),
    };
  }

  if (p.options.length > 0) {
    // Item Options without a colour among them: sizes, usually.
    const labelOf = (v: ProductVariation) =>
      p.options
        .map((o) => o.values.find((val) => val.id === v.optionValueIds[o.id])?.name)
        .filter(Boolean)
        .join(" / ") || v.name;
    return { colors: null, all: p.variations.map((v) => toVariant(p, v, labelOf(v))) };
  }

  const parsed = p.variations.map((v) => {
    const tokens = v.name
      .split(/\s*[/,|]\s*|\s+[-–]\s+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const colorTokens = tokens.filter((t) => norm(t) in COLOR_HEX);
    const rest = tokens.filter((t) => !(norm(t) in COLOR_HEX));
    return { v, colorTokens, label: rest.join(" / ") };
  });

  const all = p.variations.map((v) => toVariant(p, v, v.name));
  if (parsed.length === 0 || !parsed.every((x) => x.colorTokens.length === 1)) {
    return { colors: null, all };
  }

  const groups = new Map<string, ColorGroup>();
  for (const { v, colorTokens, label } of parsed) {
    const name = colorTokens[0];
    const key = norm(name);
    const group = groups.get(key) ?? { name, hex: COLOR_HEX[key] ?? null, variants: [] };
    group.variants.push(toVariant(p, v, label));
    groups.set(key, group);
  }
  // One colour across every variation is not a choice of colour.
  if (groups.size < 2) return { colors: null, all };
  return { colors: [...groups.values()], all };
}

function findProduct(
  indexed: { p: Product; key: string }[],
  rule: RackColorwayStatic["match"],
): Product | undefined {
  return indexed.find(
    ({ key }) =>
      rule.all.every((t) => key.includes(t)) && !(rule.none ?? []).some((t) => key.includes(t)),
  )?.p;
}

function sameColor(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  return x === y || x.includes(y) || y.includes(x);
}

function finish(
  base: Pick<RackColorway, "id" | "name" | "swatch" | "front" | "back" | "tint" | "href">,
  variants: RackVariant[],
): RackColorway {
  // A single variation has nothing to choose between, so its label is
  // noise ("Regular", which is what Square calls the only one).
  const shown = variants.length === 1 ? [{ ...variants[0], label: "" }] : variants;
  return {
    ...base,
    priceCents: shown.length > 0 ? Math.min(...shown.map((v) => v.priceCents)) : null,
    // No match at all is not a reason to call something sold out.
    inStock: shown.length === 0 || shown.some((v) => v.inStock),
    variants: shown,
    variantLabel: shown.every((v) => SIZE_RE.test(v.label.trim())) ? "Size" : "Option",
  };
}

/**
 * The rail, from the catalogue. Pure, so it can be exercised with a
 * made-up catalogue without Square being there to ask.
 */
export function buildRack(products: Product[]): RackGarment[] {
  const indexed = products.map((p) => ({ p, key: norm(p.name) }));

  return RACK_GARMENTS.map((g) => {
    const matched = g.colorways.map((cw) => ({ cw, product: findProduct(indexed, cw.match) }));
    const splits = new Map<string, Split>();
    for (const { product } of matched) {
      if (product && !splits.has(product.id)) splits.set(product.id, splitProduct(product));
    }
    /** Square colours already spoken for by a photographed colourway. */
    const taken = new Set<ColorGroup>();

    const out: RackColorway[] = [];
    const dropped: RackColorwayStatic[] = [];

    for (const { cw, product } of matched) {
      const base = {
        id: cw.id,
        name: cw.name,
        swatch: cw.swatch,
        front: cw.front,
        back: cw.back,
        tint: null,
      };

      // Its own product first. Failing that, a sibling's: one Square
      // item sold in black and acid wash covers both colourways of the
      // tee, and only one of them has a name the match rule can find.
      const candidates = product
        ? [product]
        : matched.flatMap((m) => (m.product ? [m.product] : []));

      let placed = false;
      for (const candidate of candidates) {
        const split = splits.get(candidate.id)!;
        const href = `/shop/${candidate.slug}`;
        if (split.colors) {
          const hit = split.colors.find((c) => !taken.has(c) && sameColor(c.name, cw.name));
          if (hit) {
            taken.add(hit);
            out.push(finish({ ...base, href }, hit.variants));
            placed = true;
            break;
          }
        } else if (candidate === product) {
          out.push(finish({ ...base, href }, split.all));
          placed = true;
          break;
        }
      }
      if (placed) continue;

      if (product) {
        // Square sells this in named colours and none of them is the
        // one in the photograph. Hanging it anyway would be a picture
        // of something with no sizes under it.
        dropped.push(cw);
      } else {
        out.push(finish({ ...base, href: g.href }, []));
      }
    }

    // Whatever Square sells that nobody photographed, as a tint of the
    // photograph that product was matched from.
    for (const { cw, product } of matched) {
      if (!product) continue;
      const split = splits.get(product.id)!;
      for (const color of split.colors ?? []) {
        if (taken.has(color)) continue;
        taken.add(color);
        out.push(
          finish(
            {
              id: `sq-${norm(color.name)}`,
              name: color.name,
              swatch: color.hex,
              front: cw.front,
              back: cw.back,
              tint: color.hex,
              href: `/shop/${product.slug}`,
            },
            color.variants,
          ),
        );
      }
    }

    // Never an empty hanger: if everything was dropped, the photograph
    // goes back up with a link and no sizes.
    if (out.length === 0) {
      const cw = dropped[0] ?? g.colorways[0];
      out.push(
        finish(
          {
            id: cw.id,
            name: cw.name,
            swatch: cw.swatch,
            front: cw.front,
            back: cw.back,
            tint: null,
            href: g.href,
          },
          [],
        ),
      );
    }

    return { id: g.id, name: g.name, blurb: g.blurb, colorways: out };
  });
}

export async function loadRack(): Promise<Rack> {
  let products: Product[] = [];
  let pricesUnavailable = false;

  try {
    products = await listProducts({ onlineOnly: true });
  } catch (err) {
    // The rail is pictures first. Losing Square costs the sizes and
    // prices and leaves everything else standing.
    console.error("Couldn't read the catalogue for the rack's prices:", err);
    pricesUnavailable = true;
  }

  return { garments: buildRack(products), error: null, pricesUnavailable };
}
