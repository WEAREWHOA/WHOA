import { createHash, randomUUID } from "crypto";
import { initialState, type RetailState } from "./artRetailFlow";
import { getSupabase } from "./supabase";
import { uploadMedia } from "./media";
import { ART_SIZES, type ArtSize, type ArtSizeStock } from "./artSizes";
import { getSquare, getSquareLocationId } from "./square";
import {
  ART_COLLECTIVE_CATEGORY_DISPLAY_NAME,
  getOnlineStoreChannelId,
  getOrCreateArtCollectiveCategoryId,
  getOrCreateArtistCategoryId,
} from "./catalog";
import { matchesArtistName } from "./vendorMatch";
import { schemaProblem } from "./schemaCache";
import { squareCatalogPushOn } from "./shopSettings";
import {
  ensureCategories,
  mintProductId,
  mintVariationId,
  saveProduct,
  type EditableProduct,
} from "./productStore";
import { getMusicianProfile } from "./musicianProfiles";
import { getByCode } from "./store";
import { sendProductDecisionNotification } from "./email";
import { SITE_URL } from "./siteUrl";
import type { AccountPermissions, ProductCategory } from "./types";

/**
 * Who may put a product into the shop.
 *
 * Started as an Art Collective feature and stayed one for a while, but the
 * pipeline was never actually about art: it's "someone with a stall here
 * has something to sell". Vendors and musicians have exactly the same need
 * — a rack of hats, a run of vinyl — and building them a second pipeline
 * would mean a second review queue and a second way for a product to reach
 * Square. So they share this one, and this is the single place that says
 * who's in.
 */
export function canSubmitProducts(permissions: AccountPermissions): boolean {
  return permissions.art || permissions.vendor || permissions.music;
}

export interface ArtLink {
  label: string;
  url: string;
}

export interface ArtProfile {
  ambassadorCode: string;
  artistName: string;
  medium: string | null;
  tagline: string | null;
  bio: string | null;
  profileImageUrl: string | null;
  links: ArtLink[];
  updatedAt: string;
}

interface ArtProfileRow {
  ambassador_code: string;
  artist_name: string;
  medium: string | null;
  tagline: string | null;
  bio: string | null;
  profile_image_url: string | null;
  links: ArtLink[];
  updated_at: string;
}

function mapProfile(row: ArtProfileRow): ArtProfile {
  return {
    ambassadorCode: row.ambassador_code,
    artistName: row.artist_name,
    medium: row.medium,
    tagline: row.tagline,
    bio: row.bio,
    profileImageUrl: row.profile_image_url,
    links: Array.isArray(row.links) ? row.links : [],
    updatedAt: row.updated_at,
  };
}

// Same posture as lib/musicianProfiles.ts's getMusicianProfile/
// saveMusicianProfile — one row backs both the application (created while
// perm_art is still false, i.e. pending) and the ART tab's self-editing
// form once approved.
export async function getArtProfile(code: string): Promise<ArtProfile | undefined> {
  const { data, error } = await getSupabase()
    .from("art_profiles")
    .select("*")
    .eq("ambassador_code", code.trim().toUpperCase())
    .maybeSingle();

  if (error) throw new Error(`Failed to load art profile: ${error.message}`);
  return data ? mapProfile(data as ArtProfileRow) : undefined;
}

export async function saveArtProfile(
  code: string,
  input: { artistName: string; medium?: string; tagline?: string; bio?: string; profileImageUrl?: string; links: ArtLink[] },
): Promise<void> {
  const { error } = await getSupabase()
    .from("art_profiles")
    .upsert({
      ambassador_code: code.trim().toUpperCase(),
      artist_name: input.artistName,
      medium: input.medium || null,
      tagline: input.tagline || null,
      bio: input.bio || null,
      profile_image_url: input.profileImageUrl || null,
      links: input.links,
      updated_at: new Date().toISOString(),
    });

  if (error) throw new Error(`Failed to save art profile: ${error.message}`);
}

// Every art_profiles row, for attributing synced Square products back to
// the right artist (see matchArtCollectiveCode below) — fetched once per
// full catalog resync rather than per item.
export async function getAllArtProfileNames(): Promise<{ code: string; artistName: string }[]> {
  const { data, error } = await getSupabase().from("art_profiles").select("ambassador_code, artist_name");
  if (error) throw new Error(`Failed to load art profiles: ${error.message}`);
  return (data ?? []).map((row) => ({ code: row.ambassador_code as string, artistName: row.artist_name as string }));
}

// Same conventions as lib/vendorMatch.ts's matchVendorSlug (a Square
// product's title either ends with "- <Artist Name>", which is how every
// product this app creates itself is named — see buildSquareItemName
// below — or starts with "<Artist Name> ARTIST <Item Name>", the
// convention used for consignment items entered directly in Square by
// hand), applied to dynamic Art Collective artists instead of the static
// curated list — so a full catalog resync (lib/squareSync.ts) can always
// re-derive ownership instead of it being wiped back to null on the next
// catalog.version.updated webhook.
export function matchArtCollectiveCode(productName: string, profiles: { code: string; artistName: string }[]): string | undefined {
  const sorted = [...profiles].sort((a, b) => b.artistName.length - a.artistName.length);
  for (const profile of sorted) {
    if (matchesArtistName(productName, profile.artistName)) return profile.code;
  }
  return undefined;
}


// Uploads one file to the shared art-photos Storage bucket and returns its
// public URL. Used for both product photos and the profile picture — the
// bucket must exist and be public (see migration 0019_art_collective.sql,
// or create it by hand in the Supabase dashboard if that insert didn't
// take).
export async function uploadArtPhoto(folder: "products" | "profile", code: string, file: File): Promise<string> {
  // Delegates to the shared media library rather than writing straight to
  // Storage. That gets three things this used to lack: the bucket creates
  // itself on first use (the old one had to be made by hand in the
  // dashboard, and every upload failed until someone did), the file is
  // indexed so the artist can see and delete it from their tab, and size
  // and format limits apply here the same as everywhere else.
  //
  // Photos uploaded before this change keep working untouched — their
  // absolute URLs are stored on the profile and product rows.
  const item = await uploadMedia(code, folder === "profile" ? "profile" : "art", file);
  return item.publicUrl;
}

/**
 * Re-exported from ./artSizes, which holds no server imports so a
 * client form can read the ladder without pulling this module in. See
 * the note at the top of that file.
 */
export { ART_SIZES, totalSizeStock } from "./artSizes";
export type { ArtSize, ArtSizeStock } from "./artSizes";

/**
 * "removed" is a status of its own rather than a flavour of declined: the
 * product was live, it sold or could have, and its history is real — it
 * just isn't listed any more.
 */
export type ArtProductStatus =
  | "draft"
  | "pending"
  /**
   * Looked at, and the answer is neither yes nor no: it is back with
   * the artist to finish. See 0073 for why a third answer was needed
   * and why it is called "Needs review" to staff and "Needs your
   * changes" to the artist.
   */
  | "needs_changes"
  | "approved"
  | "declined"
  | "removed";

/** What staff can answer a submission with. */
export type ArtReviewDecision = "approved" | "declined" | "needs_changes";

export function isArtReviewDecision(value: string): value is ArtReviewDecision {
  return value === "approved" || value === "declined" || value === "needs_changes";
}

/**
 * The statuses an artist may still open and edit in the wizard.
 *
 * Declared here rather than in artDrafts because artDrafts already
 * depends on this module (mapProductRow) and the reverse would be a
 * cycle.
 *
 * 'draft' is their own unfinished work. 'needs_changes' is work staff
 * sent back, which HAS to be editable or the send-back is a dead end:
 * a listing that says "Needs your changes" and gives no way to change
 * it asks for something and then refuses to let them do it.
 *
 * Nothing else belongs here. An approved listing is live and is changed
 * through a change request that staff review; letting the wizard
 * rewrite it directly would route round that review.
 */
export const EDITABLE_STATUSES = ["draft", "needs_changes"] as const;

/** What an artist is asking for on an already-approved product. */
export type ArtProductAction = "edit" | "removal";

/**
 * Only the fields an artist actually wants changed. Applied over the row on
 * approval, so anything they left alone keeps its current value instead of
 * being overwritten by a stale copy of the form.
 */
export interface ArtProductChanges {
  name?: string;
  description?: string;
  price_cents?: number;
  size?: string;
  details?: string;
}

/**
 * One thing that can be bought: this product, this option, this price.
 *
 * Supersedes sizeStock without replacing it. sizeStock is a quantity
 * per apparel size at ONE price for the whole product, which is right
 * for a size run of tees and wrong for a print sold in three sizes at
 * three prices. A row written by the old five-product form has an
 * empty `variants` and is still described by sizeStock; a row from the
 * wizard has variants and leaves sizeStock empty.
 */
export interface ArtVariant {
  /** What the buyer picks: "M", "A3", "One size". */
  label: string;
  priceCents: number;
  quantity: number;
  /** AC-VIVID-0042-M. Minted server-side at submission. */
  sku: string;
}

/** A packed box, in centimetres. */
export interface ArtPackage {
  l: number;
  w: number;
  h: number;
}

export interface ArtProduct {
  id: string;
  batchId: string;
  ambassadorCode: string;
  name: string;
  description: string | null;
  /**
   * The "from" price: the cheapest variant, or the single price on a
   * row from the old form. Every existing reader of this keeps showing
   * a true number without knowing about variants.
   */
  priceCents: number;
  size: string | null;
  /** Per-size quantities; empty when the product has no size breakdown. */
  sizeStock: ArtSizeStock;
  details: string | null;
  photoUrls: string[];
  alsoRetailEvents: boolean;
  status: ArtProductStatus;
  squareCatalogObjectId: string | null;
  createdAt: string;
  reviewedAt: string | null;
  /**
   * What staff said when they answered. Ours, answering; not to be
   * confused with pendingNote, which is the artist asking. See 0073.
   */
  reviewNote: string | null;
  /** The ambassador code of whoever answered. */
  reviewedBy: string | null;

  // --- From the wizard. Null or empty on everything the old form
  // --- wrote, and on every music and vendor submission. See
  // --- 0063_art_product_wizard.sql.
  productType: string | null;
  story: string | null;
  materials: string | null;
  care: string | null;
  oneOfOne: boolean;
  variants: ArtVariant[];
  typeFields: Record<string, string | number | null>;
  weightGrams: number | null;
  packageCm: ArtPackage | null;
  processingDays: number | null;
  fragile: boolean;
  sellsOnline: boolean;
  sellsRetail: boolean;
  promosOptIn: boolean;
  skuSeq: number | null;
  /**
   * Where a consignment piece is between "yes, bring it in" and a
   * shelf. NOT_RETAIL for anything sold online only, which never
   * enters that track. See lib/artRetailFlow.ts and 0064.
   */
  retailState: RetailState;
  /** How many were counted in at the counter. Null until it arrives. */
  retailUnitsReceived: number | null;
  shelfLocation: string | null;
  /** An open request from the artist, waiting on staff. Null if none. */
  pendingAction: ArtProductAction | null;
  pendingChanges: ArtProductChanges | null;
  pendingNote: string | null;
  pendingRequestedAt: string | null;
}

interface ArtProductRow {
  id: string;
  batch_id: string;
  ambassador_code: string;
  name: string;
  description: string | null;
  price_cents: number;
  size: string | null;
  size_stock: ArtSizeStock | null;
  details: string | null;
  photo_urls: string[];
  also_retail_events: boolean;
  status: ArtProductStatus;
  square_catalog_object_id: string | null;
  created_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  reviewed_by: string | null;
  pending_action: ArtProductAction | null;
  pending_changes: ArtProductChanges | null;
  pending_note: string | null;
  pending_requested_at: string | null;
  product_type: string | null;
  story: string | null;
  materials: string | null;
  care: string | null;
  one_of_one: boolean | null;
  variants: ArtVariant[] | null;
  type_fields: Record<string, string | number | null> | null;
  weight_grams: number | null;
  package_cm: ArtPackage | null;
  processing_days: number | null;
  fragile: boolean | null;
  sells_online: boolean | null;
  sells_retail: boolean | null;
  promos_opt_in: boolean | null;
  sku_seq: number | null;
  retail_state: RetailState | null;
  retail_units_received: number | null;
  shelf_location: string | null;
}

/**
 * Exported as mapProductRow for lib/artDrafts.ts, which reads the same
 * table and must not grow a second mapper: two readings of one row is
 * how a field ends up right in one place and stale in the other.
 */
export function mapProductRow(row: unknown): ArtProduct {
  return mapProduct(row as ArtProductRow);
}

function mapProduct(row: ArtProductRow): ArtProduct {
  return {
    id: row.id,
    batchId: row.batch_id,
    ambassadorCode: row.ambassador_code,
    name: row.name,
    description: row.description,
    priceCents: row.price_cents,
    size: row.size,
    sizeStock: (row.size_stock ?? {}) as ArtSizeStock,
    details: row.details,
    photoUrls: Array.isArray(row.photo_urls) ? row.photo_urls : [],
    alsoRetailEvents: row.also_retail_events,
    status: row.status,
    squareCatalogObjectId: row.square_catalog_object_id,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note ?? null,
    reviewedBy: row.reviewed_by ?? null,
    pendingAction: row.pending_action ?? null,
    pendingChanges: row.pending_changes ?? null,
    pendingNote: row.pending_note ?? null,
    pendingRequestedAt: row.pending_requested_at ?? null,
    // Defaulted rather than left null, so callers never have to ask
    // whether a row came from the wizard before they can read it.
    productType: row.product_type ?? null,
    story: row.story ?? null,
    materials: row.materials ?? null,
    care: row.care ?? null,
    oneOfOne: row.one_of_one ?? false,
    variants: Array.isArray(row.variants) ? row.variants : [],
    typeFields: row.type_fields ?? {},
    weightGrams: row.weight_grams ?? null,
    packageCm: row.package_cm ?? null,
    processingDays: row.processing_days ?? null,
    fragile: row.fragile ?? false,
    // True by default: every approved product has always gone to the
    // online store, so that is what a row predating the column means.
    sellsOnline: row.sells_online ?? true,
    sellsRetail: row.sells_retail ?? row.also_retail_events ?? false,
    promosOptIn: row.promos_opt_in ?? false,
    skuSeq: row.sku_seq ?? null,
    // A row from before 0064 reads as NOT_RETAIL rather than being
    // guessed at from sells_retail: the migration already decided what
    // the existing rows should be, and re-deciding it here on every
    // read would disagree with it the moment staff move one.
    retailState: row.retail_state ?? "NOT_RETAIL",
    retailUnitsReceived: row.retail_units_received ?? null,
    shelfLocation: row.shelf_location ?? null,
  };
}

export interface SubmitArtProductInput {
  ambassadorCode: string;
  name: string;
  description?: string;
  priceCents: number;
  size?: string;
  sizeStock?: ArtSizeStock;
  details?: string;
  photoUrls: string[];
  alsoRetailEvents: boolean;
}

/**
 * The wizard's half of a submission: everything the old form never
 * asked for. Kept as its own type rather than widening
 * SubmitArtProductInput, so the five-product form cannot accidentally
 * acquire a half-filled version of it.
 */
export interface SubmitArtWizardExtras {
  productType: string;
  story: string;
  materials: string;
  care?: string;
  oneOfOne: boolean;
  /** Without SKUs: those are minted here, where the sequence lives. */
  variants: { label: string; priceCents: number; quantity: number }[];
  typeFields: Record<string, string | number | null>;
  weightGrams?: number | null;
  packageCm?: ArtPackage | null;
  processingDays?: number | null;
  fragile: boolean;
  sellsOnline: boolean;
  sellsRetail: boolean;
  promosOptIn: boolean;
}

/** "Large / 18x24in" -> "LARGE18X24IN", trimmed to something a label can hold. */
function skuPart(label: string): string {
  const cleaned = label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return cleaned.slice(0, 8) || "STD";
}

/**
 * AC-VIVID-0042-M.
 *
 * AC for Art Collective, then the artist's own code, then their
 * forty-second product, then which one of it. Readable by a person
 * reading a packing slip, and unique without a lookup.
 */
export function buildSku(code: string, seq: number, variantLabel: string): string {
  return `AC-${skuPart(code)}-${String(seq).padStart(4, "0")}-${skuPart(variantLabel)}`;
}

/**
 * The next product number for this artist.
 *
 * Counts what they already have rather than keeping a counter column,
 * because the count is the number: product forty-two is their
 * forty-second. Read-then-write is only safe because one artist
 * submitting two products in the same second is not a thing that
 * happens, and the worst case is two products sharing a number, which
 * is cosmetic — the SKU is not a key here or in Square.
 */
/**
 * The number a listing already has, if it has one.
 *
 * Only asked when a submission is a resubmission, so that a listing
 * sent back for changes keeps the SKU it was given the first time.
 * Returns null for a draft, which has never had one.
 */
async function skuSeqOf(id: string, code: string): Promise<number | null> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("sku_seq")
    .eq("id", id)
    .eq("ambassador_code", code)
    .maybeSingle();
  // Not worth failing a submission over: without it the listing gets a
  // fresh number, which is wrong but harmless next to refusing the
  // whole submission.
  if (error) {
    console.error(`Couldn't read the existing SKU number for ${id}:`, error.message);
    return null;
  }
  const seq = data?.sku_seq;
  return typeof seq === "number" ? seq : null;
}

async function nextSkuSeq(code: string): Promise<number> {
  const { count, error } = await getSupabase()
    .from("art_products")
    .select("id", { count: "exact", head: true })
    .eq("ambassador_code", code.trim().toUpperCase())
    // DRAFTS DO NOT COUNT. A draft is a listing that may never be
    // sent, and counting it would burn a number on nothing: an artist
    // with four drafts would find their first real product numbered
    // five. The SKU is cosmetic, but it is printed on a label and
    // read out over a counter, so it should mean what it looks like.
    .neq("status", "draft");
  if (error) throw new Error(`Failed to number the product: ${error.message}`);
  return (count ?? 0) + 1;
}

/**
 * One product from the wizard.
 *
 * Its own insert rather than a branch inside submitArtProducts: that
 * one takes an array because the old form submits up to five at once,
 * and the wizard is deliberately one product done properly. They share
 * the table, the queue and the review screen, which is what matters.
 */
export async function submitWizardProduct(
  base: SubmitArtProductInput,
  extras: SubmitArtWizardExtras,
  /**
   * The draft this came from, if it came from one.
   *
   * UPDATED IN PLACE RATHER THAN COPIED. Inserting a new row and
   * deleting the draft is two writes that can half happen, and the
   * half that happens first decides whether the artist ends up with
   * two listings or none. One status change cannot.
   */
  draftId?: string,
): Promise<ArtProduct> {
  const code = base.ambassadorCode.trim().toUpperCase();

  // A RESUBMISSION KEEPS ITS NUMBER. nextSkuSeq counts the rows that are
  // not drafts, so a listing staff sent back is already in that count:
  // asking for a new number would hand it one higher than it should be,
  // and one higher again on every further round. The SKU is printed on
  // a label and read out over a counter, so it has to stay put.
  const existingSeq = draftId ? await skuSeqOf(draftId, code) : null;
  const seq = existingSeq ?? (await nextSkuSeq(code));
  const variants: ArtVariant[] = extras.variants.map((v) => ({
    label: v.label,
    priceCents: v.priceCents,
    quantity: v.quantity,
    sku: buildSku(code, seq, v.label),
  }));

  // The "from" price, so every existing reader of price_cents keeps
  // showing a true number. See the comment on ArtProduct.priceCents.
  const priceCents = variants.length > 0 ? Math.min(...variants.map((v) => v.priceCents)) : base.priceCents;

  const row = {
    batch_id: randomUUID(),
    ambassador_code: code,
    name: base.name,
    description: base.description || null,
    price_cents: priceCents,
    size: base.size || null,
    // size_stock IS DELIBERATELY NOT WRITTEN. It used to be sent as
    // {}, which is a write with no content: the column is
    // `not null default '{}'`, so sending it and omitting it produce
    // the identical row. What it did do was make every wizard
    // submission depend on 0023 having run, and on this shop 0023 had
    // not, so the only symptom of a migration missing since 2024 was
    // the wizard refusing listings with a message about a schema
    // cache. Variants describe a wizard product; filling size_stock as
    // well would give two answers to "how many are there".
    details: base.details || null,
    photo_urls: base.photoUrls,
    also_retail_events: extras.sellsRetail,
    product_type: extras.productType,
    story: extras.story,
    materials: extras.materials,
    care: extras.care || null,
    one_of_one: extras.oneOfOne,
    variants,
    type_fields: extras.typeFields,
    weight_grams: extras.weightGrams ?? null,
    package_cm: extras.packageCm ?? null,
    processing_days: extras.processingDays ?? null,
    fragile: extras.fragile,
    sells_online: extras.sellsOnline,
    sells_retail: extras.sellsRetail,
    promos_opt_in: extras.promosOptIn,
    sku_seq: seq,
    // The intake track, for the half of the submission that only
    // applies to a piece going into the shop. SUBMITTED means waiting on
    // a yes or a no; NOT_RETAIL means this one never enters the track at
    // all. See lib/artRetailFlow.ts for why those are different things
    // rather than one of them being null.
    retail_state: initialState(extras.sellsRetail),
  };

  const supabase = getSupabase();

  // A draft becoming a submission: the same row, with a status and a
  // SKU number it did not have before. Scoped to the owner and to
  // 'draft' so a submitted listing cannot be re-submitted and one
  // artist cannot promote another's draft by sending its id.
  if (draftId) {
    const { data, error } = await supabase
      .from("art_products")
      .update({
        ...row,
        status: "pending",
        batch_id: row.batch_id,
        // THE OLD ANSWER GOES. On a resubmission the artist has done
        // what was asked, and leaving our note on the row would show
        // them "what needs changing" under a badge that says we are
        // reviewing it, about changes they have already made. The
        // review that follows writes a fresh one.
        review_note: null,
        reviewed_by: null,
        reviewed_at: null,
      })
      .eq("id", draftId)
      .eq("ambassador_code", code)
      // Both the statuses an artist may still edit: their own draft, and
      // a listing staff sent back for changes. Scoped to those two so a
      // listing that is already live or already refused cannot be
      // rewritten by posting its id.
      .in("status", EDITABLE_STATUSES)
      .select("*")
      .maybeSingle();
    if (error) throw wizardInsertFailure(error);
    if (data) return mapProduct(data as ArtProductRow);
    // The draft is gone, or was never theirs, or has already been
    // sent. Falling through to an insert would make a second listing
    // of something that may already be in the queue.
    throw new Error("That listing is not there any more. It may already have been submitted.");
  }

  const { data, error } = await supabase.from("art_products").insert(row).select("*").single();
  if (error) {
    // The columns this writes come from 0063 and 0064. When one of
    // them is not there, "something went wrong" sends somebody hunting
    // through their own form for a mistake that is not in it.
    //
    // TWO DIFFERENT PROBLEMS WITH TWO DIFFERENT FIXES, and they used
    // to be reported as one. The migration genuinely not being run is
    // one. The other is PostgREST still serving a cached copy of the
    // schema from before it was: the column is there, every SELECT can
    // see it, and only writes fail. Telling somebody who has just run
    // the migration to go and run the migration is the worst answer we
    // can give them.
    throw wizardInsertFailure(error);
  }
  return mapProduct(data as ArtProductRow);
}

/**
 * A write to art_products that failed, read for what it really means.
 *
 * Pulled out so the insert and the draft promotion give the same
 * answer: both write the same columns, so both hit the same two
 * problems, and one of them explaining itself while the other says
 * "something went wrong" is the worse half of a pair.
 */
function wizardInsertFailure(error: { code?: string; message?: string }): Error {
  const problem = schemaProblem(error);
  if (problem) {
    return new WizardColumnsError(
      problem.cached ? "stale-cache" : "missing",
      error.message ?? "",
      problem.missing,
    );
  }
  return new Error(`Failed to submit product: ${error.message}`);
}

export type WizardColumnFailure = "missing" | "stale-cache";

export const MISSING_WIZARD_COLUMNS_MESSAGE =
  "The product wizard's columns aren't in the database yet. Run " +
  "supabase/migrations/0063_art_product_wizard.sql and " +
  "0064_art_retail_intake.sql, then submit again.";

export const STALE_SCHEMA_CACHE_MESSAGE =
  "The columns are there, but the API is still serving a copy of the schema from before they " +
  "were added, so reads work and writes do not. Run NOTIFY pgrst, 'reload schema'; in the " +
  "Supabase SQL editor, then submit again.";

export class WizardColumnsError extends Error {
  readonly kind: WizardColumnFailure;
  /** What PostgREST said, which names the column. For the logs. */
  readonly detail: string;
  /**
   * JUST THE COLUMN NAME, pulled out of that message.
   *
   * It used to stay in the log, where nobody looking at the broken
   * screen could read it, and three rounds of this were spent guessing
   * which column it was while the error had been naming it all along.
   * The name alone is safe to put on the page: it is a column of our
   * own table, it tells the artist nothing about anybody else, and it
   * turns "try again shortly" into something somebody can act on.
   */
  readonly missing: string | null;

  constructor(kind: WizardColumnFailure, detail = "", missing: string | null = null) {
    super(kind === "stale-cache" ? STALE_SCHEMA_CACHE_MESSAGE : MISSING_WIZARD_COLUMNS_MESSAGE);
    this.name = "WizardColumnsError";
    this.kind = kind;
    this.detail = detail;
    this.missing = missing;
  }
}

/**
 * PostgREST's way of saying a column is not there.
 *
 * The judgement itself lives in lib/schemaCache.ts now, which the
 * catalogue import needed too and which carries the long explanation
 * of why a cached answer and a genuinely missing column cannot be told
 * apart. This is the wizard's two-word reading of it, kept because the
 * wizard's messages and tests are written in these terms.
 */
export function wizardColumnFailure(error: {
  code?: string;
  message?: string;
}): WizardColumnFailure | null {
  const problem = schemaProblem(error);
  if (!problem) return null;
  // A cached answer means a reload is worth trying first; Postgres's
  // own means the migration really has not run.
  return problem.cached ? "stale-cache" : "missing";
}

/**
 * The art product behind a live Square item, if there is one.
 *
 * The join is exact and needs no SKU matching: square_catalog_object_id
 * is written when the product is approved and pushed, and Product.id
 * from lib/catalog.ts IS that Square id. Used by the product page to
 * show the story, the materials and the rest, which Square has nowhere
 * to keep.
 *
 * Returns undefined for every product that is not a collective piece,
 * which is most of the catalogue, so the page is unchanged for them.
 */
export async function getArtProductByCatalogId(
  squareCatalogObjectId: string,
): Promise<ArtProduct | undefined> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("*")
    .eq("square_catalog_object_id", squareCatalogObjectId)
    .eq("status", "approved")
    .maybeSingle();
  if (error) throw new Error(`Failed to load the artist's details: ${error.message}`);
  return data ? mapProduct(data as ArtProductRow) : undefined;
}

/** Live titles for this artist, for the duplicate check at review. */
export async function getLiveTitlesForAccount(code: string): Promise<string[]> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("name")
    .eq("ambassador_code", code.trim().toUpperCase())
    .eq("status", "approved");
  if (error) return [];
  return (data ?? []).map((r) => (r as { name: string }).name);
}

// Inserts up to 5 products from one ART tab submission as a single batch
// (shared batch_id) — the "approve all" action and the admin/email view
// both key off this to treat the submission as one unit while still
// allowing each product to be approved or declined individually. Returns
// the inserted rows (with their real ids) so the caller can send one
// notification email per product, each with its own approve/decline link.
export async function submitArtProducts(products: SubmitArtProductInput[]): Promise<ArtProduct[]> {
  const batchId = randomUUID();
  const rows = products.map((p) => ({
    batch_id: batchId,
    ambassador_code: p.ambassadorCode,
    name: p.name,
    description: p.description || null,
    price_cents: p.priceCents,
    size: p.size || null,
    size_stock: p.sizeStock ?? {},
    details: p.details || null,
    photo_urls: p.photoUrls,
    also_retail_events: p.alsoRetailEvents,
  }));

  const { data, error } = await getSupabase().from("art_products").insert(rows).select("*");
  if (error) throw new Error(`Failed to submit products: ${error.message}`);
  return (data ?? []).map((row) => mapProduct(row as ArtProductRow));
}

/**
 * Everything this account has SUBMITTED.
 *
 * Drafts are excluded, and they have to be. This list is "what you
 * have sent us and where it got to", shown on the ART, MUSIC and
 * VENDOR tabs; a half-written listing sitting in it with no status
 * anybody recognises reads as a submission that went wrong. Drafts
 * have their own list, which says plainly that they have not been
 * sent. See lib/artDrafts.ts.
 */
export async function getProductsForAccount(code: string): Promise<ArtProduct[]> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("*")
    .eq("ambassador_code", code.trim().toUpperCase())
    .neq("status", "draft")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to load your products: ${error.message}`);
  return (data ?? []).map((row) => mapProduct(row as ArtProductRow));
}

export async function getArtProductById(id: string): Promise<ArtProduct | undefined> {
  const { data, error } = await getSupabase().from("art_products").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Failed to load product: ${error.message}`);
  return data ? mapProduct(data as ArtProductRow) : undefined;
}

export interface PendingArtBatch {
  batchId: string;
  ambassadorCode: string;
  accountName: string;
  accountEmail: string;
  products: ArtProduct[];
}

// Powers the ART ADMIN tab — every pending product, grouped by submission
// batch. Unscoped, so callers must already have confirmed the caller is
// allowed to see it (Super Admin or the artAdmin permission).
export async function getPendingArtBatches(): Promise<PendingArtBatch[]> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("*, ambassadors(name, email)")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) throw new Error(`Failed to load pending products: ${error.message}`);

  const rows = (data ?? []) as (ArtProductRow & { ambassadors: { name: string; email: string } | null })[];
  const batches = new Map<string, PendingArtBatch>();

  for (const row of rows) {
    const existing = batches.get(row.batch_id);
    if (existing) {
      existing.products.push(mapProduct(row));
      continue;
    }
    batches.set(row.batch_id, {
      batchId: row.batch_id,
      ambassadorCode: row.ambassador_code,
      accountName: row.ambassadors?.name ?? "Unknown",
      accountEmail: row.ambassadors?.email ?? "",
      products: [mapProduct(row)],
    });
  }

  return Array.from(batches.values());
}

/**
 * The name a seller's products go out under.
 *
 * Products no longer come only from Art Collective artists — a vendor or a
 * musician can submit through the same pipeline — so the name can't just be
 * read off art_profiles any more. Falls through the profiles a seller might
 * have, then the name on their account, and only reaches the raw code if
 * they somehow have neither.
 *
 * It matters beyond the label: buildSquareItemName puts this in the Square
 * item's title, and matchArtCollectiveCode reads it back out to attribute
 * sales. A seller whose name resolved differently on the way in and the way
 * out would sell things and never see the money on their dashboard.
 */
export async function getSellerName(code: string): Promise<string> {
  const artProfile = await getArtProfile(code);
  if (artProfile?.artistName?.trim()) return artProfile.artistName.trim();

  const musicianProfile = await getMusicianProfile(code);
  if (musicianProfile?.artistName?.trim()) return musicianProfile.artistName.trim();

  const account = await getByCode(code);
  if (account?.name?.trim()) return account.name.trim();

  return code.trim().toUpperCase();
}

/**
 * Every name that can own a product, for attributing Square items back to
 * an account.
 *
 * getAllArtProfileNames covers artists; this adds the vendors and musicians
 * who've submitted something, so their sales attribute too. Deliberately
 * limited to accounts with at least one product rather than every account
 * on the platform: matchesArtistName matches a Square title ending in
 * "- <Name>", and throwing every account name into that pool would let a
 * common one claim listings it has nothing to do with.
 */
export async function getAllSellerNames(): Promise<{ code: string; artistName: string }[]> {
  const byCode = new Map<string, string>();
  for (const profile of await getAllArtProfileNames()) {
    if (profile.artistName?.trim()) byCode.set(profile.code.toUpperCase(), profile.artistName.trim());
  }

  const { data, error } = await getSupabase().from("art_products").select("ambassador_code");
  if (error) throw new Error(`Failed to load product owners: ${error.message}`);

  const missing = [...new Set((data ?? []).map((row) => String(row.ambassador_code).toUpperCase()))].filter(
    (code) => !byCode.has(code),
  );

  for (const code of missing) {
    const name = await getSellerName(code);
    // getSellerName falls back to the code itself, which would match
    // nothing useful and could match a title that happens to end in it.
    if (name.toUpperCase() !== code) byCode.set(code, name);
  }

  return [...byCode].map(([code, artistName]) => ({ code, artistName }));
}

/**
 * Tells a seller what we decided about one of their products.
 *
 * Best-effort by design, and always called after the decision has already
 * been recorded: an approval that reached Square must not be undone because
 * Resend was having a bad minute.
 */
async function notifySellerOfDecision(
  product: ArtProduct,
  decision: ArtReviewDecision,
  request: "submission" | "edit" | "removal",
  /** THE ARTIST'S OWN WORDS, echoed back as "you told us". */
  note?: string | null,
  /**
   * OURS, answering. A separate argument from `note` and not a rename
   * of it: the email prints both, and feeding our reply into the field
   * that says "you told us" would quote the artist's own request back
   * at them as though they had written our answer.
   */
  staffNote?: string | null,
): Promise<void> {
  try {
    const account = await getByCode(product.ambassadorCode);
    if (!account?.email) return;

    await sendProductDecisionNotification({
      email: account.email,
      sellerName: await getSellerName(product.ambassadorCode),
      productName: product.name,
      decision,
      request,
      note,
      staffNote,
      portalUrl: `${SITE_URL}/portal`,
    });
  } catch (err) {
    console.error(`Failed to email decision for product ${product.id}:`, err);
  }
}

function buildSquareItemName(product: ArtProduct, artistName: string): string {
  return `${product.name} - ${artistName}`;
}

export interface SquareVariationLine {
  label: string;
  priceCents: number;
  quantity: number;
  sku?: string;
}

/**
 * What Square should be told this product comes in.
 *
 * Two shapes, because two forms write these rows. A wizard product
 * carries `variants`, each with its own price, quantity and SKU. A
 * product from the old five-product form carries none, and is described
 * by its size run at one price, exactly as before: that branch is the
 * behaviour this has always had, and the music and vendor tabs still
 * depend on it.
 *
 * Pulled out of pushArtProductToSquare so it can be checked against a
 * made-up product without a Square account. It is the part of the push
 * worth checking: the rest is four API calls in a row.
 *
 * `tracksStock` is here rather than at the call site because Square
 * only decrements stock for variations that track it, and an untracked
 * one shows as "unlimited" in the shop, so it has to be on wherever we
 * actually know a count — which is a fact about these lines.
 */
export function squareVariationLines(product: {
  variants: ArtVariant[];
  sizeStock?: ArtSizeStock | null;
  size?: string | null;
  priceCents: number;
}): { lines: SquareVariationLine[]; tracksStock: boolean } {
  if (product.variants.length > 0) {
    const lines = product.variants.map((v) => ({
      label: v.label,
      priceCents: v.priceCents,
      quantity: v.quantity,
      sku: v.sku,
    }));
    return { lines, tracksStock: lines.some((l) => l.quantity > 0) };
  }

  // One Square variation per size the artist actually stocks, which is
  // how Square models this and why a size run is one item with
  // variations rather than one item per size. A product with no size
  // breakdown keeps the single variation it always had, named by the
  // free-text size.
  const stockedSizes = ART_SIZES.filter((size) => (product.sizeStock?.[size] ?? 0) > 0);
  const hasSizeRun = stockedSizes.length > 0;
  const labels: string[] = hasSizeRun ? [...stockedSizes] : [product.size || "Default"];

  return {
    lines: labels.map((label) => ({
      label,
      priceCents: product.priceCents,
      quantity: hasSizeRun ? (product.sizeStock?.[label as ArtSize] ?? 0) : 0,
    })),
    tracksStock: hasSizeRun,
  };
}

// Creates the real Square Catalog item + variation for an approved
// product, uploading its photos to Square directly (Square needs image
// bytes, not a hosted URL, so this re-fetches each Storage copy once) and
// making it visible both online (the configured online-store channel) and
// in person (present at the configured location, which is all POS needs —
// see lib/catalog.ts's listProducts comment on why channels only gate the
// public /shop, not the register).
/**
 * What the push to Square created, so our own catalogue can use the
 * same ids.
 *
 * It used to return the item id alone and throw the variation ids
 * away. They matter now: the stock table, the QR labels, every cart
 * line and the order webhook's decrement are all keyed on a variation
 * id, and while Square hardware is still on the shop floor that id has
 * to be the one Square knows. Writing our product under different ids
 * would mean a sale rung on the Terminal decrementing a variation our
 * book has never heard of.
 */
export interface SquarePush {
  itemId: string;
  variations: { id: string; label: string }[];
  /**
   * The Art Collective umbrella and this artist's own category under
   * it, as Square ids.
   *
   * Carried out so our tables can hold rows with the SAME ids. The
   * shop's Art Collective filter matches on category id (see
   * ShopGrid), so a piece whose categories exist only in Square is a
   * piece that never appears under its artist on our own site.
   */
  categories: ProductCategory[];
}

/**
 * Square's new variation ids, matched back to the labels we sent.
 *
 * MATCHED BY NAME, NOT BY POSITION. Square does not promise to return
 * variations in the order they were sent, and the existing stock code
 * right below already says so. Paired by index, a size run would get
 * its ids shuffled, and every id in this system is load-bearing: the
 * stock row, the QR label, the cart line and the Terminal's decrement
 * all hang off it. A shuffle would price the small at the large's
 * price and sell stock out of the wrong bin.
 *
 * Returned in the order WE sent, which is the order a size dropdown
 * has to read in.
 *
 * A label Square did not give back an id for is dropped rather than
 * guessed at. One missing variation is a gap; a variation pointed at
 * somebody else's id is a wrong number nobody can see.
 */
export function pairVariationIds(
  lines: { label: string }[],
  created: { id?: string | null; name?: string | null }[],
): { id: string; label: string }[] {
  const byLabel = new Map<string, string>();
  for (const variation of created) {
    if (!variation.id || !variation.name) continue;
    // First one wins, so two variations sharing a name cannot have the
    // second quietly overwrite the first's id.
    if (!byLabel.has(variation.name)) byLabel.set(variation.name, variation.id);
  }

  const used = new Set<string>();
  return lines.flatMap((line) => {
    const id = byLabel.get(line.label);
    if (!id || used.has(id)) return [];
    used.add(id);
    return [{ id, label: line.label }];
  });
}

async function pushArtProductToSquare(
  product: ArtProduct,
  artistName: string,
): Promise<SquarePush> {
  const square = getSquare();
  const locationId = getSquareLocationId();
  const onlineChannelId = await getOnlineStoreChannelId();
  const idempotencyKey = `art-product-${product.id}`;

  // Every approved product gets the umbrella "Art Collective" category
  // (which checkout's discount exclusion keys off — see
  // getArtCollectiveProductIds in lib/catalog.ts) *and* its own per-artist
  // subcategory nested underneath it, set as the reporting category — so
  // Square's own Items list and Sales reports show "Art Collective >
  // <Artist>" and break sales out by artist instead of lumping everyone
  // under one undifferentiated bucket.
  const artCollectiveCategoryId = await getOrCreateArtCollectiveCategoryId();
  const artistCategoryId = await getOrCreateArtistCategoryId(artistName, artCollectiveCategoryId);

  const { lines, tracksStock } = squareVariationLines(product);

  const upsertResponse = await square.catalog.object.upsert({
    idempotencyKey,
    object: {
      type: "ITEM",
      id: `#${idempotencyKey}`,
      presentAtAllLocations: true,
      itemData: {
        name: buildSquareItemName(product, artistName),
        descriptionPlaintext: [product.description, product.details].filter(Boolean).join("\n\n") || undefined,
        channels: onlineChannelId ? [onlineChannelId] : undefined,
        categories: [{ id: artCollectiveCategoryId }, { id: artistCategoryId }],
        reportingCategory: { id: artistCategoryId },
        variations: lines.map((line) => ({
          type: "ITEM_VARIATION" as const,
          id: `#${idempotencyKey}-variation-${line.label.replace(/[^A-Za-z0-9]/g, "") || "default"}`,
          presentAtAllLocations: true,
          itemVariationData: {
            name: line.label,
            pricingType: "FIXED_PRICING" as const,
            // Per variant, not per product: a print sold in three sizes
            // is three prices, which the old single-price model could
            // not say.
            priceMoney: { amount: BigInt(line.priceCents), currency: "USD" },
            // The name everyone else knows it by. Square holds it, and
            // 0055_variation_sku.sql mirrors it back into our own
            // inventory, so a packing slip and a stock line can be
            // matched up without reading product names and guessing.
            sku: line.sku,
            trackInventory: tracksStock,
          },
        })),
      },
    },
  });

  const objectId = upsertResponse.catalogObject?.id;
  if (!objectId) throw new Error("Square did not return a catalog object id");

  const created =
    upsertResponse.catalogObject?.type === "ITEM"
      ? (upsertResponse.catalogObject.itemData?.variations ?? [])
      : [];

  const variations = pairVariationIds(
    lines,
    created.map((variation) => ({
      id: variation.type === "ITEM_VARIATION" ? variation.id : undefined,
      name: variation.type === "ITEM_VARIATION" ? variation.itemVariationData?.name : undefined,
    })),
  );

  // Stock counts, once the variations exist and have real ids. Matched back
  // to sizes by variation name rather than by array position, because the
  // order Square returns them in isn't promised to be the order we sent.
  if (tracksStock) {
    // Matched back by variation NAME rather than by position, because
    // the order Square returns them in is not promised to be the order
    // we sent. The names are the labels we just set, so one lookup
    // serves both the variant and the size-run shape.
    const quantityByLabel = new Map(lines.map((l) => [l.label, l.quantity]));

    const changes = created.flatMap((variation) => {
      if (variation.type !== "ITEM_VARIATION" || !variation.id) return [];
      const label = variation.itemVariationData?.name;
      const quantity = label ? (quantityByLabel.get(label) ?? 0) : 0;
      if (quantity <= 0) return [];

      return [
        {
          type: "PHYSICAL_COUNT" as const,
          physicalCount: {
            catalogObjectId: variation.id,
            state: "IN_STOCK" as const,
            locationId,
            quantity: String(quantity),
            occurredAt: new Date().toISOString(),
          },
        },
      ];
    });

    if (changes.length > 0) {
      try {
        await square.inventory.batchCreateChanges({
          idempotencyKey: `${idempotencyKey}-stock`,
          changes,
        });
      } catch (err) {
        // The item is live either way; stock can be corrected in Square.
        // Better a listing with no counts than a failed approval.
        console.error(`Failed to set stock for art product ${product.id}:`, err);
      }
    }
  }

  for (const [i, url] of product.photoUrls.entries()) {
    try {
      const imageResponse = await fetch(url);
      if (!imageResponse.ok) continue;
      const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
      const contentType = imageResponse.headers.get("content-type") || "image/jpeg";

      await square.catalog.images.create({
        request: {
          idempotencyKey: `${idempotencyKey}-image-${i}`,
          objectId,
          isPrimary: i === 0,
          image: { type: "IMAGE", id: `#${idempotencyKey}-image-${i}`, imageData: { caption: product.name } },
        },
        imageFile: new Blob([imageBuffer], { type: contentType }),
      });
    } catch (err) {
      // A failed photo upload shouldn't sink the whole approval — the
      // item still gets created and can have photos added in Square
      // directly if needed.
      console.error(`Failed to attach photo ${i} for art product ${product.id}:`, err);
    }
  }

  return {
    itemId: objectId,
    variations,
    categories: [
      { id: artCollectiveCategoryId, name: ART_COLLECTIVE_CATEGORY_DISPLAY_NAME, parentId: null },
      { id: artistCategoryId, name: artistName, parentId: artCollectiveCategoryId },
    ],
  };
}

/**
 * An approved piece, written into our own catalogue.
 *
 * THE GAP THIS CLOSES. Approving used to mean one thing: create the
 * item in Square. That worked while the shop read Square's catalogue
 * at request time. It does not now (0067): the shop reads our tables,
 * so an approved piece would sit in Square, invisible on the site,
 * until somebody happened to run the catalogue import. An artist would
 * be told their work was live and be looking at a shop without it.
 *
 * IT USES SQUARE'S IDS, deliberately, and this is the same call 0067
 * made for the whole catalogue. While Square hardware is still ringing
 * sales, a variation id has to be the one Square knows, or a sale on
 * the Terminal would decrement a variation our book has never heard
 * of. The ids simply stop meaning "Square's id" and start meaning "our
 * id, which Square happens to share". When the push goes behind a flag
 * (stage 5) and is turned off, new pieces get ids of our own and
 * nothing else changes.
 *
 * Never throws. The piece is approved either way, and an approval that
 * failed because a catalogue row would not write is an approval the
 * artist has to be told about twice. What is lost if this fails is
 * visibility on the site, which the import repairs.
 */
async function writeApprovedProductToOurCatalogue(
  product: ArtProduct,
  artistName: string,
  push: SquarePush,
): Promise<void> {
  try {
    // The category rows first, because the product links to them and
    // the link is a foreign key.
    await ensureCategories(push.categories);
    await saveProduct(approvedProductFor(product, artistName, push), getSquareLocationId());
  } catch (err) {
    console.error(
      `Approved art product ${product.id} is live in Square but did not reach our catalogue:`,
      err,
    );
  }
}

/**
 * The same shape the Square push returns, minted here instead.
 *
 * Used when the push is off. The ids are ours, which is what they
 * would always have been if Square had never been in the middle, and
 * the categories are ours too: the umbrella and the artist, created
 * on first use the same way Square's were.
 *
 * The category ids are derived from the names rather than random, so
 * two artists with the same name share one category and the same
 * artist approved twice does not accumulate duplicates.
 */
function ourOwnIdsFor(product: ArtProduct, artistName: string): SquarePush {
  const { lines } = squareVariationLines(product);
  const umbrella = "WHOACATARTCOLLECTIVEAAAAAA";

  return {
    itemId: mintProductId(),
    variations: lines.map((line) => ({ id: mintVariationId(), label: line.label })),
    categories: [
      { id: umbrella, name: ART_COLLECTIVE_CATEGORY_DISPLAY_NAME, parentId: null },
      { id: artistCategoryId(artistName), name: artistName, parentId: umbrella },
    ],
  };
}

/**
 * A stable id for an artist's own category.
 *
 * Derived from the name so the same artist lands in the same category
 * every time, without a lookup. Hashed rather than slugified because
 * the id has to satisfy looksLikeSquareId, and a name can be any
 * length and any alphabet.
 */
function artistCategoryId(artistName: string): string {
  const digest = createHash("sha256").update(artistName.trim().toLowerCase()).digest("hex");
  return `WHOACATA${digest.slice(0, 18).toUpperCase()}`;
}

/**
 * An approved piece as one of our products.
 *
 * Pure, and split from the write so it can be checked without a
 * Square account or a database: this is the mapping, and the write is
 * one call.
 */
export function approvedProductFor(
  product: ArtProduct,
  artistName: string,
  push: SquarePush,
): EditableProduct {
  const { lines } = squareVariationLines(product);
  const byLabel = new Map(lines.map((l) => [l.label, l]));

  return {
    id: push.itemId,
    name: buildSquareItemName(product, artistName),
    description: [product.description, product.details].filter(Boolean).join("\n\n"),
    // Left blank so the slug is derived from the name, which is what
    // the import would have done for this product anyway.
    slug: "",
    imageUrls: product.photoUrls,
    options: [],
    sellsOnline: product.sellsOnline,
    sellsRetail: product.sellsRetail,
    active: true,
    sort: null,
    // WHOSE WORK IT IS, recorded on the product rather than inferred
    // later from its name or from a Square id. This is what marks the
    // stock as consignment on the inventory screen: on our shelf, and
    // not ours.
    ownerCode: product.ambassadorCode,
    // The umbrella and the artist's own, which is how the shop groups
    // the collective and how checkout's discount exclusion finds it.
    categoryIds: push.categories.map((c) => c.id),
    variations: push.variations.map((v) => {
      const line = byLabel.get(v.label);
      return {
        id: v.id,
        name: v.label,
        priceCents: line?.priceCents ?? product.priceCents,
        sku: line?.sku ?? null,
        // UNCOUNTED, NOT ZERO. A piece with no quantity is made to
        // order, or a one-of-one held somewhere else; either way an
        // untracked variation reads as available rather than sold out,
        // and writing zero here would delist it the moment it went
        // live.
        quantity: line && line.quantity > 0 ? line.quantity : null,
      };
    }),
  };
}

export async function reviewArtProduct(
  id: string,
  decision: ArtReviewDecision,
  /**
   * What staff said, which travels with the product and goes in the
   * email. Optional on an approval, where there may be nothing to add,
   * and the actions layer insists on it for the other two: a decline or
   * a send-back with no reason given is the thing this exists to stop.
   */
  note?: string | null,
  /** The ambassador code of whoever answered. */
  reviewedBy?: string | null,
): Promise<void> {
  // Read first so the decision email has a product to describe. Only
  // approving actually needs the row — declining stays a no-op on an id
  // that's already gone, the way a double-clicked Decline link always was.
  const product = await getArtProductById(id);

  // The decision fields every branch writes the same way, so a new
  // branch cannot forget one and leave a note belonging to the previous
  // decision sitting on the row.
  const answered = {
    reviewed_at: new Date().toISOString(),
    // Written even when empty, deliberately: an approval with nothing
    // added must clear whatever the last answer said rather than leave
    // the artist reading an old decline under a live listing.
    review_note: note?.trim() || null,
    reviewed_by: reviewedBy ?? null,
  };

  // ── SENT BACK ────────────────────────────────────────────────────
  //
  // Not in the shop, not refused. Nothing is pushed anywhere and
  // nothing is written to our catalogue: the only change is that the
  // piece stops sitting in the staff queue and starts sitting with the
  // artist, with a sentence saying what to do.
  if (decision === "needs_changes") {
    const { error } = await getSupabase()
      .from("art_products")
      .update({
        status: "needs_changes",
        ...answered,
        // Out of the intake queue while it is with the artist. It goes
        // back in if and when it is approved, which is the same write
        // approval already does.
        ...(product?.sellsRetail ? { retail_state: "NOT_RETAIL" } : {}),
      })
      .eq("id", id);
    if (error) throw new Error(`Failed to send product back: ${error.message}`);
    if (product) await notifySellerOfDecision(product, "needs_changes", "submission", null, answered.review_note);
    return;
  }

  if (decision === "declined") {
    const { error } = await getSupabase()
      .from("art_products")
      .update({
        status: "declined",
        ...answered,
        // Taken out of the intake queue in the same write, so a
        // declined piece does not sit under "waiting for drop-off"
        // waiting for something nobody is bringing.
        ...(product?.sellsRetail ? { retail_state: "DECLINED" } : {}),
      })
      .eq("id", id);
    if (error) throw new Error(`Failed to decline product: ${error.message}`);
    if (product)
      await notifySellerOfDecision(product, "declined", "submission", null, answered.review_note);
    return;
  }

  if (!product) throw new Error("Product not found");

  const artistName = await getSellerName(product.ambassadorCode);

  // ── SQUARE ONLY IF SQUARE IS STILL LISTENING ──────────────────
  //
  // The push exists so a Square Terminal can ring the piece up, and
  // it is switched off once the register is ours. With it off, the
  // piece gets ids of our own and Square is not called at all, which
  // is the whole point of the switch: Square takes payments and
  // nothing else.
  const push = (await squareCatalogPushOn())
    ? await pushArtProductToSquare(product, artistName)
    : ourOwnIdsFor(product, artistName);

  // AND INTO OUR OWN CATALOGUE, which is what the shop actually reads
  // since 0067. Without this an approved piece is live in Square and
  // invisible on the site until somebody runs the import, so the
  // artist is told it is up and finds a shop without it.
  await writeApprovedProductToOurCatalogue(product, artistName, push);

  const { error } = await getSupabase()
    .from("art_products")
    .update({
      status: "approved",
      ...answered,
      square_catalog_object_id: push.itemId,
      // APPROVED IS NOT ON A SHELF. For a piece that sells in the shop,
      // approving it means "yes, bring it in": the thing is still in the
      // artist's car and does not become stock until somebody carries it
      // through the door and counts it. See 0064 and lib/artRetailFlow.ts.
      ...(product.sellsRetail ? { retail_state: "APPROVED" } : {}),
    })
    .eq("id", id);
  if (error) throw new Error(`Failed to mark product approved: ${error.message}`);

  await notifySellerOfDecision(product, "approved", "submission", null, answered.review_note);
}

// Approves or declines every still-pending product in a batch — the "one
// click for the whole submission" counterpart to reviewing products
// individually. Products already handled (approved/declined) are left
// alone.
export async function reviewArtBatch(
  batchId: string,
  decision: ArtReviewDecision,
  note?: string | null,
  reviewedBy?: string | null,
): Promise<void> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("id")
    .eq("batch_id", batchId)
    .eq("status", "pending");
  if (error) throw new Error(`Failed to load batch: ${error.message}`);

  // The same answer on every product in the batch, which is what the
  // artist gets: one note, repeated, rather than one note on whichever
  // row happened to be first. They were submitted together and they are
  // being answered together.
  for (const row of data ?? []) {
    await reviewArtProduct(row.id, decision, note, reviewedBy);
  }
}

export interface ArtStats {
  totalSalesCents: number;
  itemsSold: number;
  orderCount: number;
}

const EMPTY_STATS: ArtStats = { totalSalesCents: 0, itemsSold: 0, orderCount: 0 };

// Sales for this artist's approved products, computed from synced Square
// order line items — same approach as lib/vendor.ts's getVendorStats, but
// keyed directly by the artist's own ambassador code (set as owner_code
// via matchArtCollectiveCode during the next catalog resync) rather than
// a separate static vendor slug.
export async function getArtStats(code: string): Promise<ArtStats> {
  const supabase = getSupabase();
  const ownerCode = code.trim().toUpperCase();

  const { data: products } = await supabase.from("square_products").select("id").eq("owner_code", ownerCode);
  const productIds = (products ?? []).map((p) => p.id);
  if (productIds.length === 0) return EMPTY_STATS;

  const { data: variations } = await supabase
    .from("square_product_variations")
    .select("id")
    .in("product_id", productIds);
  const variationIds = (variations ?? []).map((v) => v.id);
  if (variationIds.length === 0) return EMPTY_STATS;

  const { data: lineItems } = await supabase
    .from("square_order_line_items")
    .select("order_id, quantity, total_money_cents")
    .in("catalog_object_id", variationIds);

  const rows = lineItems ?? [];
  return {
    totalSalesCents: rows.reduce((sum, li) => sum + Number(li.total_money_cents ?? 0), 0),
    itemsSold: rows.reduce((sum, li) => sum + Number(li.quantity ?? 0), 0),
    orderCount: new Set(rows.map((li) => li.order_id)).size,
  };
}

export interface ArtInventoryItem {
  id: string;
  name: string;
  imageUrl: string | null;
  minPriceCents: number;
  totalStock: number;
  /**
   * Whether this can be sold in the shop, which decides where a
   * replenishment goes: straight into the book for online-only, or
   * into the queue for staff to count in for anything retail. See
   * replenishRoute in lib/artReplenishPlan.ts.
   */
  sellsRetail: boolean;
  variations: { id: string; name: string; priceCents: number; inStock: number }[];
}

interface SyncedVariationRow {
  id: string;
  name: string;
  price_cents: number;
  square_inventory_counts?: { quantity: number }[];
}

interface SyncedProductRow {
  id: string;
  name: string;
  image_url: string | null;
  square_product_variations?: SyncedVariationRow[];
}

/**
 * This artist's live inventory: what is actually sellable right now, as
 * distinct from art_products, which is the submission queue.
 *
 * READ FROM OUR OWN BOOKS SINCE 0067 AND 0068, and it used to read
 * Square's mirror, which quietly stopped being true at the cutover in
 * two separate ways. A piece approved since then is created in our
 * catalogue and, with the Square push switched off, never reaches
 * Square at all, so the mirror does not have it and the artist's
 * inventory simply omitted their newest work. And every count moved
 * into our `stock` table, so the quantities the mirror does carry are
 * Square's last known numbers rather than ours.
 *
 * Falls back to the mirror when the shop is still on Square's
 * catalogue, the same way lib/inventoryAdmin.ts does, so the switch
 * stays a switch rather than a one-way door.
 */
export async function getArtInventory(code: string): Promise<ArtInventoryItem[]> {
  const { catalogueIsOurs } = await import("./catalog");
  if (await catalogueIsOurs()) return artInventoryFromOurs(code);
  return artInventoryFromMirror(code);
}

async function artInventoryFromOurs(code: string): Promise<ArtInventoryItem[]> {
  const { data, error } = await getSupabase()
    .from("products")
    .select("id, name, image_urls, sells_retail, product_variations(id, name, price_cents, sort)")
    .eq("owner_code", code.trim().toUpperCase());

  if (error) {
    console.error(`Couldn't read ${code}'s inventory:`, error.message);
    return [];
  }

  const rows = (data ?? []) as unknown as {
    id: string;
    name: string;
    image_urls: string[] | null;
    sells_retail: boolean | null;
    product_variations?: { id: string; name: string; price_cents: number; sort: number | null }[];
  }[];

  // One read for every count rather than one per product. getStock is
  // the same reader the inventory tab and the checkout use, so the
  // number here is the number that will be decremented by a sale.
  const { getStock } = await import("./stockStore");
  const ids = rows.flatMap((r) => (r.product_variations ?? []).map((v) => v.id));
  const counts = ids.length > 0 ? await getStock(ids, getSquareLocationId()) : new Map();

  return rows.map((row) => {
    const variations = (row.product_variations ?? [])
      // Not alphabetical: a size run reads S, M, L, XL, and sorting by
      // name gives L, M, S, XL. See the note on the column in 0067.
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
      .map((v) => ({
        id: v.id,
        name: v.name,
        priceCents: Number(v.price_cents),
        inStock: counts.get(v.id)?.quantity ?? 0,
      }));
    const prices = variations.map((v) => v.priceCents);
    return {
      id: row.id,
      name: row.name,
      imageUrl: Array.isArray(row.image_urls) ? (row.image_urls[0] ?? null) : null,
      minPriceCents: prices.length > 0 ? Math.min(...prices) : 0,
      totalStock: variations.reduce((sum, v) => sum + v.inStock, 0),
      sellsRetail: row.sells_retail ?? true,
      variations,
    };
  });
}

/** The pre-cutover reader, kept for as long as the switch can go back. */
async function artInventoryFromMirror(code: string): Promise<ArtInventoryItem[]> {
  const { data, error } = await getSupabase()
    .from("square_products")
    .select(
      "id, name, image_url, square_product_variations(id, name, price_cents, square_inventory_counts(quantity))",
    )
    .eq("owner_code", code.trim().toUpperCase());

  if (error || !data) return [];

  return (data as unknown as SyncedProductRow[]).map((row) => {
    const variations = (row.square_product_variations ?? []).map((v) => ({
      id: v.id,
      name: v.name,
      priceCents: Number(v.price_cents),
      inStock: (v.square_inventory_counts ?? []).reduce((sum, c) => sum + Number(c.quantity ?? 0), 0),
    }));
    const prices = variations.map((v) => v.priceCents);
    return {
      id: row.id,
      name: row.name,
      imageUrl: row.image_url,
      minPriceCents: prices.length > 0 ? Math.min(...prices) : 0,
      totalStock: variations.reduce((sum, v) => sum + v.inStock, 0),
      // The mirror has no such column. Retail is the cautious answer:
      // it sends the replenishment to staff to count in rather than
      // writing a shelf count on a guess.
      sellsRetail: true,
      variations,
    };
  });
}

// --- Change and removal requests on already-approved products ------------

/**
 * Records an artist's request against one of their own approved products.
 *
 * Scoped to the owner and to `approved` in the query itself, not just
 * checked beforehand: nothing else should be requestable — a pending
 * product can simply be left to the existing review, and a declined or
 * already-removed one has no listing to change.
 *
 * A second request replaces the first rather than queueing behind it. If
 * someone asks for $30 and then thinks better of it and asks for $25, the
 * later ask is the real one, and staff should only ever see one.
 */
export async function requestArtProductChange(
  code: string,
  productId: string,
  action: ArtProductAction,
  changes: ArtProductChanges,
  note: string,
): Promise<boolean> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .update({
      pending_action: action,
      pending_changes: action === "edit" ? changes : null,
      pending_note: note.trim() || null,
      pending_requested_at: new Date().toISOString(),
    })
    .eq("id", productId)
    .eq("ambassador_code", code.trim().toUpperCase())
    .eq("status", "approved")
    .select("id");

  if (error) throw new Error(`Failed to save that request: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Withdraws an artist's own open request, leaving the listing untouched. */
export async function cancelArtProductRequest(code: string, productId: string): Promise<boolean> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .update({ pending_action: null, pending_changes: null, pending_note: null, pending_requested_at: null })
    .eq("id", productId)
    .eq("ambassador_code", code.trim().toUpperCase())
    .not("pending_action", "is", null)
    .select("id");

  if (error) throw new Error(`Failed to cancel that request: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Every open request across all artists, oldest first — the staff queue. */
export async function getPendingArtProductRequests(): Promise<
  (ArtProduct & { artistName: string })[]
> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("*")
    .not("pending_action", "is", null)
    .order("pending_requested_at", { ascending: true });

  if (error) throw new Error(`Failed to load change requests: ${error.message}`);
  const products = (data ?? []).map((row) => mapProduct(row as ArtProductRow));
  if (products.length === 0) return [];

  // One lookup for every seller involved rather than one per product.
  const names = await getAllSellerNames();
  const byCode = new Map(names.map((n) => [n.code.toUpperCase(), n.artistName]));

  return products.map((product) => ({
    ...product,
    artistName: byCode.get(product.ambassadorCode.toUpperCase()) ?? product.ambassadorCode,
  }));
}

/**
 * Pushes an edited product's new details to its existing Square item.
 *
 * Square's upsert needs the object's current version, and rejects a stale
 * one — that's its optimistic locking, and it's why this reads the object
 * back first rather than keeping a version cached. Only the fields that can
 * be edited here are rewritten; categories, channels and images are read
 * from the live object and passed through untouched, so an edit can't
 * quietly strip an item's photos or drop it out of the online store.
 */
async function updateArtProductInSquare(product: ArtProduct, artistName: string): Promise<void> {
  if (!product.squareCatalogObjectId) return;

  const square = getSquare();
  const existing = await square.catalog.object.get({ objectId: product.squareCatalogObjectId });
  const item = existing.object;
  if (!item || item.type !== "ITEM") return;

  // Narrowed rather than asserted: `variations` is a union of catalog
  // object types, and only a real ITEM_VARIATION with an id can be sent
  // back as an update. Anything else falls through to leaving the existing
  // variations exactly as they are, price edit included — better a
  // no-op than a mangled item.
  const first = item.itemData?.variations?.[0];
  const variation =
    first && first.type === "ITEM_VARIATION" && first.id ? first : undefined;

  await square.catalog.object.upsert({
    idempotencyKey: `art-product-edit-${product.id}-${Date.now()}`,
    object: {
      type: "ITEM",
      id: item.id,
      version: item.version,
      presentAtAllLocations: item.presentAtAllLocations,
      itemData: {
        ...item.itemData,
        name: buildSquareItemName(product, artistName),
        descriptionPlaintext:
          [product.description, product.details].filter(Boolean).join("\n\n") || undefined,
        variations: variation
          ? [
              {
                ...variation,
                type: "ITEM_VARIATION" as const,
                id: variation.id,
                itemVariationData: {
                  ...variation.itemVariationData,
                  itemId: item.id,
                  name: product.size || "Default",
                  pricingType: "FIXED_PRICING" as const,
                  priceMoney: { amount: BigInt(product.priceCents), currency: "USD" },
                },
              },
            ]
          : item.itemData?.variations,
      },
    },
  });
}

/**
 * Approves or declines an open request.
 *
 * Approving an edit applies the proposed fields over the row and then
 * updates Square. Approving a removal deletes the Square item and marks the
 * product removed — the row stays, because its sales history is real and
 * deleting it would take that with it. Declining just clears the request.
 *
 * Square is touched before the row is updated in both cases: if Square
 * refuses, this throws and the request stays open to retry, rather than
 * leaving our records claiming something that never happened.
 */
export async function reviewArtProductRequest(
  productId: string,
  decision: "approved" | "declined",
  /**
   * What staff said. Only two outcomes here and no third: an artist
   * asking to change or pull a LIVE listing gets a yes or a no, because
   * there is nothing for them to go away and fix.
   */
  note?: string | null,
  reviewedBy?: string | null,
): Promise<void> {
  const product = await getArtProductById(productId);
  if (!product || !product.pendingAction) return;

  const cleared = {
    pending_action: null,
    pending_changes: null,
    pending_note: null,
    pending_requested_at: null,
    // Our answer, stored alongside clearing their ask so the artist can
    // read why on the listing itself and not only in the email.
    review_note: note?.trim() || null,
    reviewed_by: reviewedBy ?? null,
  };

  if (decision === "declined") {
    const { error } = await getSupabase().from("art_products").update(cleared).eq("id", productId);
    if (error) throw new Error(`Failed to decline that request: ${error.message}`);
    await notifySellerOfDecision(
      product,
      "declined",
      product.pendingAction,
      product.pendingNote,
      cleared.review_note,
    );
    return;
  }

  if (product.pendingAction === "removal") {
    if (product.squareCatalogObjectId) {
      try {
        await getSquare().catalog.object.delete({ objectId: product.squareCatalogObjectId });
      } catch (err) {
        // Already gone from Square (deleted by hand there, say) is the
        // outcome we wanted, so don't block the removal on it.
        console.error(`Failed to delete Square item for art product ${productId}:`, err);
      }
    }

    const { error } = await getSupabase()
      .from("art_products")
      .update({ ...cleared, status: "removed", reviewed_at: new Date().toISOString() })
      .eq("id", productId);
    if (error) throw new Error(`Failed to mark product removed: ${error.message}`);
    await notifySellerOfDecision(
      product,
      "approved",
      "removal",
      product.pendingNote,
      cleared.review_note,
    );
    return;
  }

  // An edit: fold the proposed fields over the current ones, so anything
  // the artist left alone keeps its existing value.
  const changes = product.pendingChanges ?? {};
  const updated: ArtProduct = {
    ...product,
    name: changes.name ?? product.name,
    description: changes.description ?? product.description,
    priceCents: changes.price_cents ?? product.priceCents,
    size: changes.size ?? product.size,
    details: changes.details ?? product.details,
  };

  await updateArtProductInSquare(updated, await getSellerName(product.ambassadorCode));

  const { error } = await getSupabase()
    .from("art_products")
    .update({
      ...cleared,
      name: updated.name,
      description: updated.description,
      price_cents: updated.priceCents,
      size: updated.size,
      details: updated.details,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", productId);
  if (error) throw new Error(`Failed to apply that edit: ${error.message}`);

  // The updated name, so the email names what the listing is called now.
  await notifySellerOfDecision(
    updated,
    "approved",
    "edit",
    product.pendingNote,
    cleared.review_note,
  );
}
