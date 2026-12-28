/**
 * The listing as it is being built, and the rules that read it.
 *
 * Pure: no React, no DOM, no network. The wizard holds one of these in
 * state and every step edits part of it; the same shape is what gets
 * turned into a FormData at the end. Keeping it out of the component
 * means the step logic — which step is complete, what the variants
 * should be for this type, what the checks see — can be exercised
 * without rendering anything.
 */

import { needsParcelDetails } from "@/lib/artFulfilment";
import type { StoredDraft } from "@/lib/wizardDraftStore";
import type { Check } from "@/lib/artProductChecks";
import { runArtProductChecks } from "@/lib/artProductChecks";
import {
  MIN_PHOTOS,
  STORY_MAX,
  STORY_MIN,
  artProductType,
  requiredFieldsFor,
  type ArtProductTypeId,
} from "@/lib/artProductTypes";

export interface DraftVariant {
  /** Stable across re-renders so React keys and edits do not jump. */
  key: string;
  label: string;
  /** As typed, in dollars. Parsed late so "12." while typing is not an error. */
  price: string;
  quantity: string;
}

export interface DraftPhoto {
  key: string;
  file: File;
  /**
   * What the artist picked, before any cropping.
   *
   * Kept because adding a photo shrinks every photo's share of the
   * request, and the ones already here then have to be made smaller.
   * Re-compressing the compressed copy would stack artefacts, so the
   * original is re-done instead. See refitPhotos in lib/imageCrop.ts.
   */
  source: File;
  previewUrl: string;
  sourceLongEdge: number;
  bytes: number;
  /** Exactly one photo is the clean product shot: the first, always. */
  /** At least one should show the piece in use or to scale. */
  showsScale: boolean;
}

export interface Draft {
  sellsOnline: boolean;
  sellsRetail: boolean;
  type: ArtProductTypeId | null;
  photos: DraftPhoto[];
  name: string;
  story: string;
  materials: string;
  care: string;
  oneOfOne: boolean;
  variants: DraftVariant[];
  typeFields: Record<string, string>;
  weightGrams: string;
  pkgL: string;
  pkgW: string;
  pkgH: string;
  processingDays: string;
  fragile: boolean;
  /**
   * Anything the artist wants staff to know about bringing it in.
   *
   * There used to be two checkboxes here as well, "ships from me" and
   * "request consignment", and they could contradict the channels the
   * artist had already picked: a piece marked RETAIL and "ships from
   * me" is a piece in two places at once. Who posts it is now derived
   * from the channels (lib/artFulfilment.ts), so the only thing left to
   * ask is this.
   */
  consignmentNote: string;
  promosOptIn: boolean;
}

export function emptyDraft(): Draft {
  return {
    sellsOnline: false,
    sellsRetail: false,
    type: null,
    photos: [],
    name: "",
    story: "",
    materials: "",
    care: "",
    oneOfOne: false,
    variants: [],
    typeFields: {},
    weightGrams: "",
    pkgL: "",
    pkgW: "",
    pkgH: "",
    processingDays: "3",
    fragile: false,
    consignmentNote: "",
    promosOptIn: false,
  };
}

let seq = 0;
export function newKey(): string {
  seq += 1;
  return `k${seq}-${Math.random().toString(36).slice(2, 8)}`;
}

export function dollarsToCents(value: string): number {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

export function toInt(value: string): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The variant rows a type starts with.
 *
 * A size run opens with the common sizes so an apparel listing is a few
 * quantities rather than six rounds of "add a row". A one-off opens
 * with a single unnamed line, because asking a painter to name the
 * variant of their painting is a question about nothing.
 */
export function startingVariants(typeId: ArtProductTypeId | null, oneOfOne: boolean): DraftVariant[] {
  const type = artProductType(typeId);
  if (!type) return [];
  if (type.variantMode === "sizes" && type.sizeOptions) {
    return type.sizeOptions.slice(0, 5).map((label) => ({
      key: newKey(),
      label,
      price: "",
      quantity: "",
    }));
  }
  return [{ key: newKey(), label: "One size", price: "", quantity: oneOfOne ? "1" : "" }];
}

/** What the checks and the preview see. */
export function draftToCheckable(
  draft: Draft,
  existingTitles: string[] = [],
  /**
   * Photographs already uploaded, on a draft being reopened.
   *
   * COUNTED, or a finished draft fails the one check that stops a
   * submission outright: its photos are URLs by then, not files, so
   * draft.photos is empty and the artist is told to add three
   * photographs they can see on the screen in front of them.
   */
  savedPhotoCount = 0,
) {
  return {
    name: draft.name,
    productType: draft.type,
    story: draft.story,
    materials: draft.materials,
    photoCount: draft.photos.length + savedPhotoCount,
    photoLongEdges: draft.photos.map((p) => p.sourceLongEdge),
    variants: draft.variants
      // A row the artist never filled in is not a variant they are
      // selling, so it is not judged as one.
      .filter((v) => v.label.trim() !== "" && (v.price !== "" || v.quantity !== ""))
      .map((v) => ({
        label: v.label.trim(),
        priceCents: dollarsToCents(v.price),
        quantity: toInt(v.quantity),
      })),
    typeFields: draft.typeFields,
    oneOfOne: draft.oneOfOne,
    sellsOnline: draft.sellsOnline,
    sellsRetail: draft.sellsRetail,
    weightGrams: toInt(draft.weightGrams),
    packageCm:
      toInt(draft.pkgL) && toInt(draft.pkgW) && toInt(draft.pkgH)
        ? { l: toInt(draft.pkgL), w: toInt(draft.pkgW), h: toInt(draft.pkgH) }
        : null,
    processingDays: toInt(draft.processingDays),
    existingTitles,
  };
}

export function draftChecks(
  draft: Draft,
  existingTitles: string[] = [],
  savedPhotoCount = 0,
): Check[] {
  return runArtProductChecks(draftToCheckable(draft, existingTitles, savedPhotoCount));
}

/**
 * Which steps are done.
 *
 * Used to let somebody jump back to a step they have finished, and to
 * decide whether Next is available. Deliberately looser than the final
 * checks: a step is "done" when it has what IT asked for, and the full
 * list of what is still missing is shown once, on the preview, rather
 * than nagging at every step.
 */
export const STEPS = [
  "channels",
  "type",
  "photos",
  "details",
  "pricing",
  "shipping",
  "where",
  "promos",
  "preview",
] as const;

export type StepId = (typeof STEPS)[number];

export const STEP_TITLES: Record<StepId, string> = {
  channels: "Where it goes",
  type: "What it is",
  photos: "Photos",
  details: "Details",
  pricing: "Price and variants",
  shipping: "Shipping",
  where: "Who sends it",
  promos: "Sales",
  preview: "Preview",
};

export function stepComplete(draft: Draft, step: StepId): boolean {
  switch (step) {
    case "channels":
      return draft.sellsOnline || draft.sellsRetail;
    case "type":
      return Boolean(draft.type);
    case "photos":
      return draft.photos.length >= MIN_PHOTOS;
    case "details":
      return (
        draft.name.trim().length >= 3 &&
        draft.story.trim().length >= STORY_MIN &&
        draft.story.trim().length <= STORY_MAX &&
        draft.materials.trim().length > 0 &&
        requiredFieldsFor(draft.type).every((f) => (draft.typeFields[f.id] ?? "").trim() !== "")
      );
    case "pricing": {
      const rows = draft.variants.filter((v) => v.label.trim() !== "");
      return rows.length > 0 && rows.every((v) => dollarsToCents(v.price) > 0 && toInt(v.quantity) > 0);
    }
    case "shipping":
      // Only the person who will actually post it needs a box. See
      // lib/artFulfilment.ts: anything on a WHOADEGA shelf is packed by
      // us, out of stock we are holding, so the artist has nothing to
      // weigh.
      if (!needsParcelDetails(draft)) return true;
      return toInt(draft.weightGrams) > 0 && toInt(draft.pkgL) > 0 && toInt(draft.pkgW) > 0 && toInt(draft.pkgH) > 0;
    case "where":
      // Nothing to answer: who posts it follows from the channels, and
      // the step says so rather than asking again.
      return true;
    case "promos":
      // A yes/no with a default is always answered.
      return true;
    case "preview":
      return true;
  }
}

/**
 * Steps that apply to this draft.
 *
 * Shipping drops out for anything WHOA is fulfilling, which is every
 * piece that touches retail and not only the retail-only ones. It used
 * to read `!draft.sellsOnline`, which asked an artist selling both ways
 * for the packed weight of something they will never pack.
 */
export function activeSteps(draft: Draft): StepId[] {
  return STEPS.filter((s) => !(s === "shipping" && !needsParcelDetails(draft)));
}

// --- Coming back to it later ------------------------------------------

/**
 * The draft as it goes into storage, and as it comes back out.
 *
 * Here rather than in lib/wizardDraftStore.ts because this is the file
 * that knows what a Draft is. The store knows how to keep bytes safely
 * and nothing about listings; this knows about listings and nothing
 * about IndexedDB. Neither has to change when the other does.
 *
 * WHAT IS NOT KEPT, and why:
 *
 *   previewUrl   an object URL, which is a pointer into this page's
 *                memory. Written down it would come back as a broken
 *                image. Made again on restore.
 *
 *   key          only has to be unique within one render. Made again.
 *
 *   source       the uncropped original, 3-5MB a photo against the
 *                200KB prepared one. It exists only so that adding a
 *                photo later can re-fit the others from clean
 *                originals, which with the current compressor
 *                essentially never happens: eight photos come to
 *                1.5MB against a 3.4MB budget. Twenty-five megabytes
 *                of storage against that is not worth it, so a
 *                restored photo stands in as its own source.
 */
export function draftToStored(
  draft: Draft,
  code: string,
  step: number,
): Omit<StoredDraft, "savedAt"> {
  const { photos, ...fields } = draft;
  return {
    code,
    step,
    fields: fields as unknown as Record<string, unknown>,
    photos: photos.map((p) => ({
      blob: p.file,
      name: p.file.name,
      type: p.file.type,
      sourceLongEdge: p.sourceLongEdge,
      bytes: p.bytes,
      showsScale: p.showsScale,
    })),
  };
}

/**
 * Merged over a fresh empty draft, never trusted as one.
 *
 * A draft saved by an older version of this form is missing whatever
 * has been added since, and a draft is exactly the thing most likely
 * to be old. Starting from emptyDraft() means a field this version
 * knows about but that draft does not gets its default, rather than
 * arriving undefined halfway through a render.
 */
export function storedToDraft(stored: StoredDraft): { draft: Draft; step: number } {
  const base = emptyDraft();
  const photos: DraftPhoto[] = stored.photos.map((p) => {
    const file = new File([p.blob], p.name, { type: p.type });
    return {
      key: newKey(),
      file,
      source: file,
      previewUrl: URL.createObjectURL(file),
      sourceLongEdge: p.sourceLongEdge,
      bytes: p.bytes,
      showsScale: p.showsScale,
    };
  });

  return {
    draft: { ...base, ...(stored.fields as Partial<Draft>), photos },
    step: Math.max(0, Math.min(STEPS.length - 1, stored.step)),
  };
}

/** How much of the form is filled in, for the resume prompt. */
export function draftSummary(draft: Draft): string {
  const bits: string[] = [];
  if (draft.name.trim()) bits.push(`“${draft.name.trim()}”`);
  if (draft.photos.length > 0) {
    bits.push(`${draft.photos.length} photo${draft.photos.length === 1 ? "" : "s"}`);
  }
  const type = draft.type ? artProductType(draft.type)?.label : null;
  if (type) bits.push(type.toLowerCase());
  return bits.length > 0 ? bits.join(", ") : "nothing filled in yet";
}
