/**
 * Is this listing ready?
 *
 * One function, asked in two places, and that is the whole point of it
 * existing. The wizard runs it on the preview step so the artist sees
 * what is missing before they submit; the reviewer's screen runs it on
 * the submitted row so staff approve a green list instead of reading a
 * form. Both see the same words, so nothing comes back for a reason the
 * artist was never shown.
 *
 * It is pure, takes no database and no network, and that is deliberate:
 * it can be exercised with a made-up product, and it can run in the
 * browser on a listing that does not exist yet.
 *
 * SEVERITY IS NOT THE SAME AS CORRECTNESS. A "fail" is something the
 * shop cannot list — no photos, no price. A "warn" is something a human
 * should look at and may well be right about: a price outside the usual
 * band for its type is a note for the reviewer, not a blocked form.
 * Pricing somebody else's work for them is not this function's job.
 */

import { needsParcelDetails } from "@/lib/artFulfilment";
import {
  MIN_PHOTOS,
  MIN_PHOTO_LONG_EDGE,
  STORY_MAX,
  STORY_MIN,
  artProductType,
  requiredFieldsFor,
} from "@/lib/artProductTypes";

export type CheckLevel = "pass" | "warn" | "fail";

export interface Check {
  id: string;
  /** Said in the affirmative, so a green list reads as a list of facts. */
  label: string;
  level: CheckLevel;
  /** Only when it is not a pass: what is wrong, specifically. */
  detail?: string;
}

/**
 * The shape the checks need. Deliberately not ArtProduct: the wizard
 * runs this on a half-filled draft that has no id, no row and no
 * photoUrls yet, and the reviewer runs it on a saved row. This is the
 * overlap, so both can pass what they have.
 */
export interface CheckableProduct {
  name?: string | null;
  productType?: string | null;
  story?: string | null;
  materials?: string | null;
  photoCount: number;
  /** Long edge of each original, before cropping. Empty if not known. */
  photoLongEdges?: number[];
  variants: { label: string; priceCents: number; quantity: number }[];
  typeFields?: Record<string, string | number | null | undefined>;
  oneOfOne?: boolean;
  sellsOnline?: boolean;
  sellsRetail?: boolean;
  weightGrams?: number | null;
  packageCm?: { l: number; w: number; h: number } | null;
  processingDays?: number | null;
  /** Titles already live for this artist, lowercased. For the duplicate check. */
  existingTitles?: string[];
}

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

export function runArtProductChecks(p: CheckableProduct): Check[] {
  const checks: Check[] = [];
  const type = artProductType(p.productType);

  const add = (id: string, label: string, ok: boolean, detail?: string, level: CheckLevel = "fail") =>
    checks.push({ id, label, level: ok ? "pass" : level, ...(ok ? {} : { detail }) });

  // --- The things a listing cannot exist without ----------------------

  add("title", "Has a title", Boolean(p.name && p.name.trim().length >= 3), "A title of at least three characters.");

  add("type", "Type chosen", Boolean(type), "Pick what kind of thing this is.");

  add(
    "photos",
    `At least ${MIN_PHOTOS} photos`,
    p.photoCount >= MIN_PHOTOS,
    `${p.photoCount} so far. The shop needs ${MIN_PHOTOS}: a clean shot, and one showing it in use or to scale.`,
  );

  // Resolution is checked against the ORIGINALS, before the wizard
  // crops them. A file that was 1200px to begin with is still 1200px of
  // real detail after a crop to 4:5, and upscaling it would only hide
  // that.
  //
  // A WARNING, NOT A BLOCK, and that is a deliberate change. The
  // uploader used to refuse anything under the minimum outright, which
  // meant an artist with a 1024px render of their own work could not
  // list it at all. Whether a soft photo is good enough to sell from is
  // a judgement somebody should make while looking at it, so the photo
  // goes through and both the artist and the reviewer are told. Same
  // reasoning as the price band: see the note at the top of this file.
  const edges = p.photoLongEdges ?? [];
  const tooSmall = edges.filter((e) => e > 0 && e < MIN_PHOTO_LONG_EDGE);
  const smallest = tooSmall.length > 0 ? Math.min(...tooSmall) : 0;
  checks.push({
    id: "resolution",
    label: `Photos at least ${MIN_PHOTO_LONG_EDGE}px`,
    level: tooSmall.length === 0 ? "pass" : "warn",
    ...(tooSmall.length === 0
      ? {}
      : {
          detail:
            (tooSmall.length === 1
              ? `One photo is ${smallest}px on its long side`
              : `${tooSmall.length} photos are under ${MIN_PHOTO_LONG_EDGE}px, the smallest ${smallest}px`) +
            `. It will still list; it may just look soft at full width.`,
        }),
  });

  // --- Price and stock -------------------------------------------------

  const priced = p.variants.filter((v) => v.priceCents > 0);
  add("price", "Every variant priced", p.variants.length > 0 && priced.length === p.variants.length,
    p.variants.length === 0 ? "Add at least one variant." : "One or more variants have no price.");

  const stocked = p.variants.filter((v) => v.quantity > 0);
  add("stock", "Every variant has a quantity", p.variants.length > 0 && stocked.length === p.variants.length,
    "A variant with no quantity cannot be bought, so it should be removed rather than listed at zero.");

  if (p.oneOfOne) {
    const allOne = p.variants.every((v) => v.quantity === 1);
    add("oneofone", "One of one, quantity locked to 1", allOne,
      "Marked one of one but a quantity is above 1.");
  }

  // A warning, never a block. See the note at the top of this file.
  if (type && priced.length > 0) {
    const low = Math.min(...priced.map((v) => v.priceCents));
    const high = Math.max(...priced.map((v) => v.priceCents));
    const band = type.priceHintCents;
    const inBand = low >= band.low && high <= band.high;
    checks.push({
      id: "priceband",
      label: "Price in the usual range",
      level: inBand ? "pass" : "warn",
      ...(inBand
        ? {}
        : {
            detail:
              `${type.label} usually goes for ${money(band.low)} to ${money(band.high)}. ` +
              `This is ${low === high ? money(low) : `${money(low)} to ${money(high)}`}, which may well be right.`,
          }),
    });
  }

  // --- The story and the type's own questions --------------------------

  const story = (p.story ?? "").trim();
  add(
    "story",
    `Story is ${STORY_MIN}–${STORY_MAX} characters`,
    story.length >= STORY_MIN && story.length <= STORY_MAX,
    story.length === 0
      ? "Tell a buyer what this is."
      : story.length < STORY_MIN
        ? `${story.length} characters so far, ${STORY_MIN} needed.`
        : `${story.length} characters, ${STORY_MAX} is the limit.`,
  );

  add("materials", "Materials given", Boolean(p.materials && p.materials.trim()), "Say what it is made of.");

  for (const field of requiredFieldsFor(p.productType)) {
    const value = p.typeFields?.[field.id];
    const given = value !== undefined && value !== null && String(value).trim() !== "";
    add(`field-${field.id}`, `${field.label} given`, given, `${type?.label ?? "This type"} needs ${field.label.toLowerCase()}.`);
  }

  // --- Posting it ------------------------------------------------------

  // ONLY ASKED OF THE PERSON WHO WILL ACTUALLY POST IT.
  //
  // Which, per lib/artFulfilment.ts, is the artist only when the piece
  // is online and nowhere else. Anything that touches retail is posted
  // by WHOA out of the WHOADEGA, where the box is packed by whoever is
  // working and its weight is known at that moment. Asking the artist
  // for the packed weight of a canvas that will sit on a shelf is a
  // question with no answer, and it used to be a hard fail.
  if (
    needsParcelDetails({
      sellsOnline: p.sellsOnline !== false,
      sellsRetail: p.sellsRetail === true,
    })
  ) {
    add("weight", "Weight given", (p.weightGrams ?? 0) > 0, "A live shipping rate cannot be quoted without it.");
    const box = p.packageCm;
    add(
      "package",
      "Package size given",
      Boolean(box && box.l > 0 && box.w > 0 && box.h > 0),
      "A live shipping rate cannot be quoted without it.",
    );
    add("processing", "Processing time given", (p.processingDays ?? 0) > 0,
      "How long before it goes in the post.", "warn");
  }

  // --- Is this the same thing twice? -----------------------------------

  if (p.name && p.existingTitles && p.existingTitles.length > 0) {
    const dup = p.existingTitles.some((t) => norm(t) === norm(p.name!));
    checks.push({
      id: "duplicate",
      label: "Not a duplicate title",
      level: dup ? "warn" : "pass",
      ...(dup ? { detail: "This artist already has a live product with this exact title." } : {}),
    });
  }

  return checks;
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(0)}`;
}

/**
 * A saved row, as the checks see it.
 *
 * Takes the fields rather than ArtProduct so this file stays free of
 * lib/artCollective.ts, which reaches for Supabase, Square and `crypto`
 * the moment it is imported: these checks run in the browser too.
 *
 * photoLongEdges is deliberately absent. The originals were cropped
 * away before the submission was sent (lib/imageCrop.ts), so nothing
 * stored knows what they were, and the resolution check reads as a pass
 * rather than inventing a number. The wizard refused anything too small
 * at the only moment it could still tell.
 */
export function checkableFromRow(row: {
  name: string;
  productType: string | null;
  story: string | null;
  materials: string | null;
  photoUrls: string[];
  variants: { label: string; priceCents: number; quantity: number }[];
  typeFields: Record<string, string | number | null>;
  oneOfOne: boolean;
  sellsOnline: boolean;
  sellsRetail: boolean;
  weightGrams: number | null;
  packageCm: { l: number; w: number; h: number } | null;
  processingDays: number | null;
  priceCents: number;
}): CheckableProduct {
  return {
    name: row.name,
    productType: row.productType,
    story: row.story,
    materials: row.materials,
    photoCount: row.photoUrls.length,
    // A row from the old five-product form has no variants, so its one
    // price and the stock behind it stand in as the single line being
    // approved. Without this every pre-wizard product in the queue
    // would read as "no price", which is not true of any of them.
    variants:
      row.variants.length > 0
        ? row.variants
        : [{ label: "Default", priceCents: row.priceCents, quantity: 1 }],
    typeFields: row.typeFields,
    oneOfOne: row.oneOfOne,
    sellsOnline: row.sellsOnline,
    sellsRetail: row.sellsRetail,
    weightGrams: row.weightGrams,
    packageCm: row.packageCm,
    processingDays: row.processingDays,
  };
}

/** Nothing is broken. Warnings do not count: a human decides those. */
export function checksPass(checks: Check[]): boolean {
  return checks.every((c) => c.level !== "fail");
}

export function countByLevel(checks: Check[]): Record<CheckLevel, number> {
  return checks.reduce(
    (acc, c) => ({ ...acc, [c.level]: acc[c.level] + 1 }),
    { pass: 0, warn: 0, fail: 0 } as Record<CheckLevel, number>,
  );
}
