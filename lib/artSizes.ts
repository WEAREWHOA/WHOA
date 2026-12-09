/**
 * The size ladder, on its own so a form can read it.
 *
 * Split out of lib/artCollective.ts for the same reason as
 * lib/mediaKinds.ts: that module reaches for Supabase, Square, `crypto`
 * and, through lib/media.ts, a HEIC decoder. A client form wanting
 * nothing but seven strings was pulling all of it behind the import,
 * and in this case the decoder really did ship: a 2.2MB chunk of
 * libheif-js on the ART, MUSIC and VENDOR tabs, for a size dropdown.
 *
 * lib/artCollective.ts re-exports everything here, so nothing that
 * already imports it from there has to change.
 */

/**
 * The size ladder offered on the submission form, in the order it's shown.
 * Apparel-shaped because that's what the collective sells most of; a
 * one-off piece just leaves the whole grid blank and uses the free-text
 * size instead.
 */
export const ART_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;

export type ArtSize = (typeof ART_SIZES)[number];

/**
 * How many the artist has of each size. Only sizes they actually stock
 * appear, so `{}` means "no size breakdown" rather than "none of
 * everything".
 */
export type ArtSizeStock = Partial<Record<ArtSize, number>>;

/** Total units across every size, for display and for "is this stocked". */
export function totalSizeStock(stock: ArtSizeStock | null | undefined): number {
  if (!stock) return 0;
  return Object.values(stock).reduce((sum, n) => sum + (Number(n) || 0), 0);
}
