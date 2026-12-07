/**
 * The nine kinds of thing the collective sells, and what each one has
 * to be asked.
 *
 * This is the table the whole wizard turns on. Picking a type on step 1
 * decides which fields appear on later steps, which of them are
 * required, and what the price hint says — so a painter is never asked
 * for a fit and a t-shirt is never asked for framing.
 *
 * WHY IT IS ONE TABLE AND NOT NINE COMPONENTS. The same answer has to
 * be given in three places: the wizard renders the questions, the
 * submit action re-validates them server-side because the browser
 * cannot be trusted, and the reviewer's checklist says whether they
 * were answered. Three copies of "a print needs an edition size" is
 * three places for it to drift. They all read this.
 *
 * The answers land in art_products.type_fields keyed by `id`, so adding
 * a question here needs no migration. See 0063_art_product_wizard.sql.
 */

export type ArtProductTypeId =
  | "original"
  | "print"
  | "apparel"
  | "hat"
  | "jewelry"
  | "accessory"
  | "ceramic"
  | "handmade";

/** How a per-type question is drawn and what counts as an answer. */
export interface TypeField {
  id: string;
  label: string;
  /** Under the input. Say the thing people get wrong, not the obvious. */
  hint?: string;
  kind: "text" | "number" | "select";
  /** For kind "select". */
  options?: readonly string[];
  required: boolean;
  /** For kind "number". */
  min?: number;
  max?: number;
  /** Shown after the value on the product page, e.g. "cm". */
  suffix?: string;
}

export interface ArtProductType {
  id: ArtProductTypeId;
  label: string;
  /** One line on the chooser tile. */
  blurb: string;
  /**
   * Whether this type is normally sold in named variants (sizes), which
   * decides whether step 4 opens with a size run or a single line.
   * An original is one object; a tee is a size run.
   */
  variantMode: "sizes" | "single";
  /** Offered as variant labels when variantMode is "sizes". */
  sizeOptions?: readonly string[];
  /**
   * What a piece like this usually goes for, in cents. Shown as a hint,
   * never enforced: an artist who prices outside it gets a note on the
   * reviewer's checklist, not a blocked form. Pricing somebody else's
   * work for them is not this form's job.
   */
  priceHintCents: { low: number; high: number };
  fields: readonly TypeField[];
}

const APPAREL_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;
const HAT_SIZES = ["One size", "S/M", "L/XL"] as const;

export const ART_PRODUCT_TYPES: readonly ArtProductType[] = [
  {
    id: "original",
    label: "Original art",
    blurb: "A one-off piece. Painting, drawing, collage.",
    variantMode: "single",
    priceHintCents: { low: 8000, high: 120000 },
    fields: [
      { id: "widthCm", label: "Width", kind: "number", required: true, min: 1, max: 1000, suffix: "cm" },
      { id: "heightCm", label: "Height", kind: "number", required: true, min: 1, max: 1000, suffix: "cm" },
      { id: "depthCm", label: "Depth", kind: "number", required: false, min: 0, max: 500, suffix: "cm",
        hint: "For anything on a stretcher or a panel." },
      {
        id: "framing",
        label: "Framing",
        kind: "select",
        required: true,
        options: ["Unframed", "Framed", "Ready to hang, unframed", "Float mounted"],
      },
      { id: "year", label: "Year made", kind: "number", required: false, min: 1900, max: 2100 },
    ],
  },
  {
    id: "print",
    label: "Print",
    blurb: "A reproduction, open or limited edition.",
    variantMode: "sizes",
    sizeOptions: ["A4", "A3", "A2", "11x14in", "18x24in", "24x36in"],
    priceHintCents: { low: 2500, high: 25000 },
    fields: [
      {
        id: "editionSize",
        label: "Edition size",
        kind: "number",
        required: true,
        min: 1,
        max: 10000,
        hint: "How many will ever exist. Put the run length for an open edition.",
      },
      {
        id: "paper",
        label: "Paper",
        kind: "text",
        required: true,
        hint: "Stock and weight, e.g. Hahnemühle Photo Rag 308gsm.",
      },
      { id: "signed", label: "Signed", kind: "select", required: false, options: ["Signed", "Unsigned"] },
    ],
  },
  {
    id: "apparel",
    label: "Apparel",
    blurb: "Tees, hoodies, anything worn.",
    variantMode: "sizes",
    sizeOptions: APPAREL_SIZES,
    priceHintCents: { low: 2500, high: 12000 },
    fields: [
      {
        id: "fit",
        label: "Fit",
        kind: "select",
        required: true,
        options: ["True to size", "Oversized", "Boxy", "Slim", "Unisex", "Cropped"],
      },
      { id: "blank", label: "Blank used", kind: "text", required: false,
        hint: "The garment it is printed on, e.g. Comfort Colors 1717." },
    ],
  },
  {
    id: "hat",
    label: "Hat",
    blurb: "Caps, beanies, bucket hats.",
    variantMode: "sizes",
    sizeOptions: HAT_SIZES,
    priceHintCents: { low: 2500, high: 9000 },
    fields: [
      { id: "closure", label: "Closure", kind: "select", required: false,
        options: ["Snapback", "Strapback", "Fitted", "Elastic", "None"] },
    ],
  },
  {
    id: "jewelry",
    label: "Jewelry",
    blurb: "Worn, small, usually one of one.",
    variantMode: "single",
    priceHintCents: { low: 2000, high: 40000 },
    fields: [
      { id: "metal", label: "Metal or base", kind: "text", required: true,
        hint: "Say if it is plated, so nobody is surprised." },
      { id: "lengthCm", label: "Length", kind: "number", required: false, min: 1, max: 200, suffix: "cm" },
      { id: "hypoallergenic", label: "Hypoallergenic", kind: "select", required: false,
        options: ["Yes", "No", "Not sure"] },
    ],
  },
  {
    id: "accessory",
    label: "Accessory",
    blurb: "Bags, patches, pins, stickers.",
    variantMode: "single",
    priceHintCents: { low: 500, high: 15000 },
    fields: [
      { id: "widthCm", label: "Width", kind: "number", required: false, min: 1, max: 500, suffix: "cm" },
      { id: "heightCm", label: "Height", kind: "number", required: false, min: 1, max: 500, suffix: "cm" },
    ],
  },
  {
    id: "ceramic",
    label: "Ceramic or home good",
    blurb: "Mugs, vases, candles, anything for a room.",
    variantMode: "single",
    priceHintCents: { low: 2000, high: 30000 },
    fields: [
      { id: "heightCm", label: "Height", kind: "number", required: true, min: 1, max: 300, suffix: "cm" },
      { id: "capacityMl", label: "Capacity", kind: "number", required: false, min: 1, max: 10000, suffix: "ml" },
      {
        id: "foodSafe",
        label: "Food safe",
        kind: "select",
        required: true,
        options: ["Food safe", "Not food safe", "Decorative only"],
      },
      { id: "dishwasher", label: "Dishwasher", kind: "select", required: false,
        options: ["Dishwasher safe", "Hand wash only"] },
    ],
  },
  {
    id: "handmade",
    label: "Handmade or other",
    blurb: "Anything that does not fit the rest.",
    variantMode: "single",
    priceHintCents: { low: 1000, high: 50000 },
    fields: [
      {
        id: "whatItIs",
        label: "What it is",
        kind: "text",
        required: true,
        hint: "One line, because the type does not say it for you.",
      },
    ],
  },
] as const;

export function artProductType(id: string | null | undefined): ArtProductType | undefined {
  return ART_PRODUCT_TYPES.find((t) => t.id === id);
}

/** Every field of a type that has to be answered before it can be submitted. */
export function requiredFieldsFor(id: string | null | undefined): readonly TypeField[] {
  return artProductType(id)?.fields.filter((f) => f.required) ?? [];
}

/**
 * The story a buyer reads. Long enough to say something, short enough
 * that nobody writes an essay into a product card.
 */
export const STORY_MIN = 40;
export const STORY_MAX = 400;

/** Photos: how many, and how big the smallest side of the original may be. */
export const MIN_PHOTOS = 3;
export const MIN_PHOTO_LONG_EDGE = 1500;

/** The shop's shape. Every photo is cropped to it on the way in. */
export const PHOTO_ASPECT = { w: 4, h: 5 } as const;
