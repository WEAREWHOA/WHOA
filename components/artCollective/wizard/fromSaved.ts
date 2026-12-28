import { emptyDraft, type Draft, type DraftVariant } from "@/components/artCollective/wizard/draft";
import { artProductType } from "@/lib/artProductTypes";
import type { ArtProduct } from "@/lib/artCollective";

/**
 * A saved draft, as the wizard's own shape.
 *
 * SEPARATE FROM storedToDraft, which reads the browser's autosave.
 * The two sources are genuinely different: the autosave holds the
 * photos as blobs and the step somebody had reached, and a saved
 * draft holds uploaded URLs and nothing about where they were. Making
 * one function do both would mean a shape where half the fields are
 * always absent.
 *
 * Pure, so it can be checked without a database or a browser, which
 * matters because getting it wrong loses somebody's work silently:
 * a field dropped here reopens as blank and is then saved back over
 * the real value.
 */
export function savedToDraft(product: ArtProduct): {
  draft: Draft;
  savedPhotos: string[];
} {
  const base = emptyDraft();

  const variants: DraftVariant[] = (product.variants ?? []).map((v, i) => ({
    key: `saved-${i}`,
    label: v.label ?? "",
    // Back into dollars as typed, because that is what the field
    // holds. Two decimal places always, so a price reopens as "32.00"
    // rather than "32" and does not look like it has changed.
    price: v.priceCents > 0 ? (v.priceCents / 100).toFixed(2) : "",
    quantity: String(v.quantity ?? 0),
  }));

  return {
    savedPhotos: Array.isArray(product.photoUrls) ? product.photoUrls : [],
    draft: {
      ...base,
      sellsOnline: product.sellsOnline,
      sellsRetail: product.sellsRetail,
      // Looked up rather than cast: the column is free text, and a
      // type the wizard does not have would send it to a step that
      // does not exist.
      type: artProductType(product.productType)?.id ?? null,
      photos: [],
      name: product.name === "Untitled" ? "" : product.name,
      story: product.story ?? product.description ?? "",
      materials: product.materials ?? "",
      care: product.care ?? "",
      oneOfOne: product.oneOfOne,
      variants: variants.length > 0 ? variants : base.variants,
      typeFields: Object.fromEntries(
        Object.entries(product.typeFields ?? {}).map(([k, v]) => [k, String(v ?? "")]),
      ),
      weightGrams: product.weightGrams === null ? "" : String(product.weightGrams),
      pkgL: product.packageCm ? String(product.packageCm.l) : "",
      pkgW: product.packageCm ? String(product.packageCm.w) : "",
      pkgH: product.packageCm ? String(product.packageCm.h) : "",
      processingDays: product.processingDays === null ? "" : String(product.processingDays),
      fragile: product.fragile,
      // Not stored on a draft: it is a note to staff about a handover
      // that has not been asked for yet.
      consignmentNote: "",
      promosOptIn: product.promosOptIn,
    },
  };
}
