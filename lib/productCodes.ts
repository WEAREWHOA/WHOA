import "server-only";

import { mintCode } from "@/lib/artQr";
import { getSupabase } from "@/lib/supabase";

/**
 * The tags, and what they point at.
 *
 * NOT ART-SPECIFIC, and that is why this is its own file rather than
 * more of lib/artRetail.ts. The first codes were minted for
 * consignment pieces at the counter, so the storage grew up inside the
 * intake; but a tee on the rack wants a tag for exactly the same
 * reasons a painting does, and the INVENTORY tab prints them for
 * WHOA's own stock. One table, one minting rule, one lookup.
 *
 * WHAT A CODE POINTS AT. Either a Square variation, an art product and
 * one of its variants, or both: a consignment piece gets its art
 * product at tagging and its variation once it is live in Square.
 * Never neither, which 0066 makes the database enforce rather than
 * trusting every caller to remember.
 *
 * A VARIATION, NOT A PRODUCT. What gets rung up at a till is the
 * medium shirt, not the shirt. Four sizes are four shelves, four
 * stickers and four codes.
 */

export interface QrCode {
  code: string;
  artProductId: string | null;
  variantLabel: string | null;
  squareVariationId: string | null;
  squareItemId: string | null;
  sku: string | null;
  printedAt: string | null;
  voidedAt: string | null;
}

/** What a label needs to be printed, and nothing more. */
export interface MintedLabel {
  code: string;
  variantLabel: string | null;
  sku: string | null;
}

const COLUMNS =
  "code, art_product_id, variant_label, square_variation_id, square_item_id, sku, printed_at, voided_at";

interface CodeRow {
  code: string;
  art_product_id: string | null;
  variant_label: string | null;
  square_variation_id: string | null;
  square_item_id: string | null;
  sku: string | null;
  printed_at: string | null;
  voided_at: string | null;
}

function map(row: CodeRow): QrCode {
  return {
    code: row.code,
    artProductId: row.art_product_id,
    variantLabel: row.variant_label,
    squareVariationId: row.square_variation_id,
    squareItemId: row.square_item_id,
    sku: row.sku,
    printedAt: row.printed_at,
    voidedAt: row.voided_at,
  };
}

/** What a label is for. Exactly one of the two sides is required. */
export interface CodeTarget {
  artProductId?: string | null;
  variantLabel?: string | null;
  squareVariationId?: string | null;
  squareItemId?: string | null;
  sku?: string | null;
}

/**
 * A fresh code, retried on a collision.
 *
 * 32^8 is about a thousand billion, so a collision is not something to
 * design around, but it is also not something to lose a label over.
 * The unique index decides, not a prior read: two people tagging at
 * the same moment is exactly the case a read-then-write gets wrong, so
 * a unique violation is answered by going and finding the code the
 * other one just made rather than by failing.
 */
export async function mintCodeFor(target: CodeTarget): Promise<MintedLabel> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = mintCode();
    const { data, error } = await getSupabase()
      .from("product_qr_codes")
      .insert({
        code,
        art_product_id: target.artProductId ?? null,
        variant_label: target.variantLabel ?? null,
        square_variation_id: target.squareVariationId ?? null,
        square_item_id: target.squareItemId ?? null,
        sku: target.sku ?? null,
      })
      .select(COLUMNS)
      .single();

    if (!error) {
      const row = map(data as CodeRow);
      return { code: row.code, variantLabel: row.variantLabel, sku: row.sku };
    }
    if (error.code !== "23505") throw new Error(`Failed to mint a code: ${error.message}`);

    const existing = await findLiveCode(target);
    if (existing) return existing;
  }
  throw new Error("Could not mint a code. Try again.");
}

/** The live code already on this thing, if there is one. */
export async function findLiveCode(target: CodeTarget): Promise<MintedLabel | undefined> {
  if (target.squareVariationId) {
    const found = await codesForVariations([target.squareVariationId]);
    return found.get(target.squareVariationId);
  }
  if (target.artProductId) {
    const all = await getCodesForProduct(target.artProductId);
    return all.find((c) => (c.variantLabel ?? null) === (target.variantLabel ?? null));
  }
  return undefined;
}

export async function getCodesForProduct(productId: string): Promise<MintedLabel[]> {
  const { data, error } = await getSupabase()
    .from("product_qr_codes")
    .select(COLUMNS)
    .eq("art_product_id", productId)
    .is("voided_at", null);
  if (error) throw new Error(`Failed to load the codes: ${error.message}`);
  return (data as CodeRow[] | null ?? [])
    .map(map)
    .map((c) => ({ code: c.code, variantLabel: c.variantLabel, sku: c.sku }));
}

/**
 * Which of these variations already carry a label.
 *
 * One query for the whole screen rather than one per row: the
 * inventory tab lists up to two hundred lines and wants to mark every
 * one of them, and two hundred round trips to answer "is there a
 * sticker on this" is a page nobody waits for.
 *
 * Chunked, because PostgREST puts the `in` list in the URL and a few
 * hundred ids is a long one.
 */
export async function codesForVariations(
  variationIds: string[],
): Promise<Map<string, MintedLabel>> {
  const out = new Map<string, MintedLabel>();
  const unique = [...new Set(variationIds.filter(Boolean))];

  for (let i = 0; i < unique.length; i += 200) {
    const batch = unique.slice(i, i + 200);
    const { data, error } = await getSupabase()
      .from("product_qr_codes")
      .select(COLUMNS)
      .in("square_variation_id", batch)
      .is("voided_at", null);
    if (error) throw new Error(`Failed to load the codes: ${error.message}`);
    for (const row of (data as CodeRow[] | null) ?? []) {
      const code = map(row);
      if (!code.squareVariationId) continue;
      out.set(code.squareVariationId, {
        code: code.code,
        variantLabel: code.variantLabel,
        sku: code.sku,
      });
    }
  }
  return out;
}

/**
 * Codes for a set of variations, minting only what is missing.
 *
 * THE REPRINT PATH AND THE FIRST PRINT ARE THE SAME CALL, on purpose.
 * Somebody selecting six lines and pressing Print does not know or
 * care which of them have been labelled before, and a screen that
 * makes them sort that out first is a screen that produces duplicate
 * stickers. Asking twice returns the same codes.
 */
export async function ensureCodesForVariations(
  targets: { squareVariationId: string; squareItemId?: string | null; sku?: string | null }[],
): Promise<MintedLabel[]> {
  const existing = await codesForVariations(targets.map((t) => t.squareVariationId));
  const out: MintedLabel[] = [];

  for (const target of targets) {
    const already = existing.get(target.squareVariationId);
    if (already) {
      out.push(already);
      continue;
    }
    out.push(
      await mintCodeFor({
        squareVariationId: target.squareVariationId,
        squareItemId: target.squareItemId ?? null,
        sku: target.sku ?? null,
      }),
    );
  }
  return out;
}

/** What a scanned code points at. Undefined when it is not one of ours. */
export async function lookUpCode(code: string): Promise<QrCode | undefined> {
  const { data, error } = await getSupabase()
    .from("product_qr_codes")
    .select(COLUMNS)
    .eq("code", code)
    .maybeSingle();
  if (error) throw new Error(`Failed to look up the code: ${error.message}`);
  return data ? map(data as CodeRow) : undefined;
}

export async function lookUpCodes(codes: string[]): Promise<QrCode[]> {
  if (codes.length === 0) return [];
  const { data, error } = await getSupabase()
    .from("product_qr_codes")
    .select(COLUMNS)
    .in("code", codes);
  if (error) throw new Error(`Failed to look up the codes: ${error.message}`);
  return ((data as CodeRow[] | null) ?? []).map(map);
}

/**
 * Note that labels were run off.
 *
 * Never fatal. The sheet is already on screen and the paper is already
 * in the printer; losing a timestamp is not worth failing a print for.
 */
export async function markPrinted(codes: string[]): Promise<void> {
  if (codes.length === 0) return;
  const { error } = await getSupabase()
    .from("product_qr_codes")
    .update({ printed_at: new Date().toISOString() })
    .in("code", codes);
  if (error) console.error("Failed to record a label print:", error.message);
}

/**
 * Retire a code without deleting it.
 *
 * Deleting would make a sticker that is still on a shelf read as "not
 * one of ours", which is the wrong thing to tell somebody holding a
 * real WHOA tag. Retired says what actually happened.
 */
export async function voidCode(code: string, note?: string | null): Promise<void> {
  const { error } = await getSupabase()
    .from("product_qr_codes")
    .update({ voided_at: new Date().toISOString(), ...(note ? { note } : {}) })
    .eq("code", code)
    .is("voided_at", null);
  if (error) throw new Error(`Failed to retire that code: ${error.message}`);
}
