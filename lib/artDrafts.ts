import "server-only";

import { randomUUID } from "crypto";

import { getSupabase } from "@/lib/supabase";
import { schemaProblem, schemaProblemAdvice } from "@/lib/schemaCache";
import { EDITABLE_STATUSES } from "@/lib/artCollective";
import type { ArtProduct } from "@/lib/artCollective";

/**
 * Listings an artist is still working on.
 *
 * WHAT THIS REPLACES. The wizard kept unfinished work in the
 * browser's own storage: one piece of it, in one browser, as a crash
 * net. Start a second listing and the first was gone, and something
 * begun on a phone could not be finished on a laptop. That is the
 * wrong shape for how people actually list work: six pieces
 * photographed in an afternoon and written up over a week.
 *
 * A DRAFT IS THE SAME ROW AS A SUBMISSION, EARLIER. Same table, same
 * columns, same photos, same owner, with status 'draft'. Submitting
 * is one status change rather than a copy from one table to another,
 * which is the half of a copy that can fail and leave two of
 * something.
 *
 * THE RULE THAT MATTERS: a draft is not a product. It must never
 * reach the staff queue, the retail intake, the shop, or anybody's
 * figures. Those all filter already (the queue on 'pending', the
 * intake on retail_state), and this file keeps drafts out of the one
 * place that did not: the SKU numbering, which counted every row an
 * artist had and would otherwise burn a number on a listing that is
 * never sent.
 *
 * The browser's autosave stays, because it answers a different
 * question: a draft is work somebody chose to keep, and the autosave
 * is work nobody has chosen anything about yet because the tab died.
 */

/** Enough to list a draft without loading its photos and variants. */
export interface DraftSummary {
  id: string;
  name: string;
  productType: string | null;
  photoCount: number;
  variantCount: number;
  /** Lowest variant price, or zero where there are none yet. */
  fromCents: number;
  updatedAt: string;
  createdAt: string;
}

/** What a draft needs to be saved. Everything is optional but the owner. */
export interface DraftInput {
  ambassadorCode: string;
  /** Absent creates one; present updates that one. */
  id?: string;
  name?: string;
  productType?: string | null;
  story?: string | null;
  materials?: string | null;
  care?: string | null;
  oneOfOne?: boolean;
  variants?: { label: string; priceCents: number; quantity: number }[];
  typeFields?: Record<string, string>;
  photoUrls?: string[];
  weightGrams?: number | null;
  packageCm?: { l: number; w: number; h: number } | null;
  processingDays?: number | null;
  fragile?: boolean;
  sellsOnline?: boolean;
  sellsRetail?: boolean;
  promosOptIn?: boolean;
}

export class DraftError extends Error {
  readonly advice?: string;
  constructor(message: string, advice?: string) {
    super(message);
    this.name = "DraftError";
    this.advice = advice;
  }
}

/**
 * How many drafts one artist may keep.
 *
 * A limit rather than none, because these hold uploaded photographs
 * and a runaway client could fill the bucket. High enough that nobody
 * doing real work meets it.
 */
export const MAX_DRAFTS = 50;

/**
 * Save a draft, creating it or replacing it.
 *
 * NOTHING IS VALIDATED EXCEPT THE OWNER, which is the point of a
 * draft: it is allowed to be half finished, contradictory, and
 * missing the things a submission must have. The checks run when it
 * is submitted, where they can still be acted on. A draft that
 * refused to save until it was correct would be a submission with a
 * longer name.
 */
export async function saveDraft(input: DraftInput): Promise<string> {
  const code = input.ambassadorCode.trim().toUpperCase();
  if (!code) throw new DraftError("Sign in before saving a draft.");

  const supabase = getSupabase();
  const now = new Date().toISOString();

  const variants = (input.variants ?? []).map((v) => ({
    label: String(v.label ?? "").slice(0, 40),
    priceCents: Math.max(0, Math.round(Number(v.priceCents) || 0)),
    quantity: Math.max(0, Math.trunc(Number(v.quantity) || 0)),
    // No SKU yet. SKUs are numbered per artist at submission, and
    // handing one to a draft would use up a number that may never be
    // sent. See nextSkuSeq.
    sku: null,
  }));

  const fields = {
    ambassador_code: code,
    status: "draft" as const,
    name: (input.name ?? "").trim().slice(0, 200) || "Untitled",
    description: input.story ?? null,
    price_cents: variants.length > 0 ? Math.min(...variants.map((v) => v.priceCents)) : 0,
    size: null,
    // Not written, for the reason given on the same row in
    // submitWizardProduct: it only ever sent the column's own default,
    // and sending it made a draft depend on 0023.
    details: null,
    photo_urls: input.photoUrls ?? [],
    also_retail_events: input.sellsRetail ?? false,
    product_type: input.productType ?? null,
    story: input.story ?? null,
    materials: input.materials ?? null,
    care: input.care ?? null,
    one_of_one: input.oneOfOne ?? false,
    variants,
    type_fields: input.typeFields ?? {},
    weight_grams: input.weightGrams ?? null,
    package_cm: input.packageCm ?? null,
    processing_days: input.processingDays ?? null,
    fragile: input.fragile ?? false,
    sells_online: input.sellsOnline ?? true,
    sells_retail: input.sellsRetail ?? false,
    promos_opt_in: input.promosOptIn ?? false,
    sku_seq: null,
    // NEVER IN THE INTAKE TRACK. The queue staff work from filters on
    // retail_state, so a draft marked SUBMITTED would appear there as
    // a piece to expect through the door. It enters the track when it
    // is submitted and not before.
    retail_state: "NOT_RETAIL" as const,
    updated_at: now,
  };

  if (input.id) {
    // Scoped to the owner as well as the id, so one artist cannot
    // overwrite another's draft by sending its id.
    const { data, error } = await supabase
      .from("art_products")
      .update(fields)
      .eq("id", input.id)
      .eq("ambassador_code", code)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (error) throw draftFailure(error);
    if (data) return (data as { id: string }).id;
    // Gone, or never theirs, or already submitted. Falling through to
    // create one is wrong: it would quietly make a second copy of a
    // listing somebody is looking at.
    throw new DraftError("That draft is not there any more. It may already have been submitted.");
  }

  const { count, error: countError } = await supabase
    .from("art_products")
    .select("id", { count: "exact", head: true })
    .eq("ambassador_code", code)
    .eq("status", "draft");
  if (countError) throw draftFailure(countError);
  if ((count ?? 0) >= MAX_DRAFTS) {
    throw new DraftError(
      `That is ${MAX_DRAFTS} drafts, which is as many as we keep. Finish or delete one first.`,
    );
  }

  const { data, error } = await supabase
    .from("art_products")
    .insert({ ...fields, batch_id: randomUUID(), created_at: now })
    .select("id")
    .single();
  if (error) throw draftFailure(error);
  return (data as { id: string }).id;
}

/** An artist's drafts, most recently worked on first. */
export async function listDrafts(code: string): Promise<DraftSummary[]> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("id, name, product_type, photo_urls, variants, price_cents, created_at, updated_at")
    .eq("ambassador_code", code.trim().toUpperCase())
    .eq("status", "draft")
    .order("updated_at", { ascending: false, nullsFirst: false })
    .limit(MAX_DRAFTS);
  if (error) throw draftFailure(error);

  return ((data ?? []) as unknown as {
    id: string;
    name: string | null;
    product_type: string | null;
    photo_urls: string[] | null;
    variants: { priceCents?: number }[] | null;
    price_cents: number | null;
    created_at: string;
    updated_at: string | null;
  }[]).map((row) => {
    const variants = Array.isArray(row.variants) ? row.variants : [];
    const prices = variants.map((v) => Number(v.priceCents) || 0).filter((n) => n > 0);
    return {
      id: row.id,
      name: row.name?.trim() || "Untitled",
      productType: row.product_type,
      photoCount: Array.isArray(row.photo_urls) ? row.photo_urls.length : 0,
      variantCount: variants.length,
      fromCents: prices.length > 0 ? Math.min(...prices) : (row.price_cents ?? 0),
      // Falls back to created_at for a draft written before the column
      // existed, so the list never shows a blank date.
      updatedAt: row.updated_at ?? row.created_at,
      createdAt: row.created_at,
    };
  });
}

/**
 * One draft, in full, to reopen in the wizard.
 *
 * Scoped to the owner. A draft id is a UUID and not guessable, but
 * "not guessable" is not a permission check.
 */
export async function getDraft(code: string, id: string): Promise<ArtProduct | undefined> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select("*")
    .eq("id", id)
    .eq("ambassador_code", code.trim().toUpperCase())
    .in("status", EDITABLE_STATUSES)
    .maybeSingle();
  if (error) throw draftFailure(error);
  if (!data) return undefined;

  const { mapProductRow } = await import("@/lib/artCollective");
  return mapProductRow(data);
}

/** Throw a draft away. Its photos stay in the bucket; see the note. */
export async function deleteDraft(code: string, id: string): Promise<boolean> {
  // The photos are not deleted with it, deliberately. They are in the
  // artist's own media library, where they can see them and remove
  // them themselves, and a draft discarded by accident is a draft
  // whose photographs should still exist.
  const { data, error } = await getSupabase()
    .from("art_products")
    .delete()
    .eq("id", id)
    .eq("ambassador_code", code.trim().toUpperCase())
    .eq("status", "draft")
    .select("id");
  if (error) throw draftFailure(error);
  return ((data ?? []) as { id: string }[]).length > 0;
}

/** How many an artist has, for the button that says so. */
export async function countDrafts(code: string): Promise<number> {
  const { count, error } = await getSupabase()
    .from("art_products")
    .select("id", { count: "exact", head: true })
    .eq("ambassador_code", code.trim().toUpperCase())
    .eq("status", "draft");
  if (error) throw draftFailure(error);
  return count ?? 0;
}

function draftFailure(error: { code?: string; message?: string }): DraftError {
  const problem = schemaProblem(error);
  return new DraftError(
    `Couldn't save that draft: ${error.message ?? "the database refused it"}`,
    problem
      ? schemaProblemAdvice(problem, "supabase/migrations/0072_art_product_drafts.sql")
      : undefined,
  );
}
