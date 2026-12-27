import "server-only";

import { getSupabase } from "@/lib/supabase";
import { buildSku } from "@/lib/artCollective";
import { labelsFor } from "@/lib/artQr";
import {
  getCodesForProduct,
  mintCodeFor,
  type MintedLabel,
} from "@/lib/productCodes";
import { canMove, type RetailState } from "@/lib/artRetailFlow";

/**
 * Carrying a piece from "yes, bring it in" to a shelf.
 *
 * The rules about which state may follow which are in
 * lib/artRetailFlow.ts, which is pure and can be exercised without a
 * database. This is only the writing down. Every move goes through
 * `moveRetailState`, which checks the transition first, so a stray
 * button or a second tab cannot put a piece on a shelf that nobody has
 * received.
 *
 * WHY THE MOVES ARE NOT ONE SETTER. Receiving a piece records a count
 * and who counted it; tagging it mints the QR codes; shelving it
 * records where it went. Each is a different thing to write down, and
 * collapsing them into setState(x) would mean every caller remembering
 * the three fields that go with it.
 */

const COLUMNS =
  "id, name, ambassador_code, status, retail_state, retail_units_received, retail_received_at, " +
  "retail_received_by, retail_tagged_at, retail_shelved_at, shelf_location, retail_note, " +
  "variants, sku_seq, photo_urls, price_cents, sells_online, sells_retail, square_catalog_object_id, created_at";

export interface RetailPiece {
  id: string;
  name: string;
  ambassadorCode: string;
  status: string;
  state: RetailState;
  unitsReceived: number | null;
  receivedAt: string | null;
  receivedBy: string | null;
  taggedAt: string | null;
  shelvedAt: string | null;
  shelfLocation: string | null;
  note: string | null;
  variants: { label: string; priceCents: number; quantity: number; sku: string }[];
  skuSeq: number | null;
  photoUrls: string[];
  priceCents: number;
  sellsOnline: boolean;
  sellsRetail: boolean;
  squareCatalogObjectId: string | null;
  createdAt: string;
}

interface Row {
  id: string;
  name: string;
  ambassador_code: string;
  status: string;
  retail_state: RetailState | null;
  retail_units_received: number | null;
  retail_received_at: string | null;
  retail_received_by: string | null;
  retail_tagged_at: string | null;
  retail_shelved_at: string | null;
  shelf_location: string | null;
  retail_note: string | null;
  variants: { label: string; priceCents: number; quantity: number; sku: string }[] | null;
  sku_seq: number | null;
  photo_urls: string[] | null;
  price_cents: number;
  sells_online: boolean | null;
  sells_retail: boolean | null;
  square_catalog_object_id: string | null;
  created_at: string;
}

function map(row: Row): RetailPiece {
  return {
    id: row.id,
    name: row.name,
    ambassadorCode: row.ambassador_code,
    status: row.status,
    // A row written before 0064 has no state. It is read as NOT_RETAIL
    // rather than guessed at, because guessing SUBMITTED would put
    // every historical product into the intake queue at once.
    state: row.retail_state ?? "NOT_RETAIL",
    unitsReceived: row.retail_units_received,
    receivedAt: row.retail_received_at,
    receivedBy: row.retail_received_by,
    taggedAt: row.retail_tagged_at,
    shelvedAt: row.retail_shelved_at,
    shelfLocation: row.shelf_location,
    note: row.retail_note,
    variants: Array.isArray(row.variants) ? row.variants : [],
    skuSeq: row.sku_seq,
    photoUrls: Array.isArray(row.photo_urls) ? row.photo_urls : [],
    priceCents: row.price_cents,
    sellsOnline: row.sells_online ?? true,
    sellsRetail: row.sells_retail ?? false,
    squareCatalogObjectId: row.square_catalog_object_id,
    createdAt: row.created_at,
  };
}

/** Everything staff have not finished with, in the order to work it. */
export async function getIntakeQueue(): Promise<RetailPiece[]> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select(COLUMNS)
    .in("retail_state", ["SUBMITTED", "APPROVED", "RECEIVED", "TAGGED"])
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load the intake queue: ${error.message}`);
  return (data as unknown as Row[] | null ?? []).map(map);
}

export async function getRetailPiece(productId: string): Promise<RetailPiece | undefined> {
  const { data, error } = await getSupabase()
    .from("art_products")
    .select(COLUMNS)
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load the piece: ${error.message}`);
  return data ? map(data as unknown as Row) : undefined;
}

/**
 * The one way a state changes.
 *
 * Reads the current state and refuses a move the flow does not allow,
 * rather than writing and hoping. The alternative is a `where` clause
 * on the expected state, which would silently do nothing on a mismatch
 * and leave staff pressing a button that appears not to work.
 */
export async function moveRetailState(
  productId: string,
  to: RetailState,
  patch: Record<string, unknown> = {},
): Promise<RetailPiece> {
  const current = await getRetailPiece(productId);
  if (!current) throw new Error("That piece is not in the system.");
  if (current.state === to) return current;
  if (!canMove(current.state, to)) {
    throw new Error(`A piece that is ${current.state} cannot go to ${to}.`);
  }

  const { data, error } = await getSupabase()
    .from("art_products")
    .update({ ...patch, retail_state: to })
    .eq("id", productId)
    .select(COLUMNS)
    .single();
  if (error) throw new Error(`Failed to move the piece: ${error.message}`);
  return map(data as unknown as Row);
}

/** Yes, bring it in. Does not create stock: see the note in 0064. */
export async function approveForDropOff(productId: string, note?: string | null): Promise<RetailPiece> {
  return moveRetailState(productId, "APPROVED", note ? { retail_note: note } : {});
}

export async function declineForRetail(productId: string, note?: string | null): Promise<RetailPiece> {
  return moveRetailState(productId, "DECLINED", note ? { retail_note: note } : {});
}

/**
 * It is physically here, and this is how many of it.
 *
 * The count is what was handed over, which is regularly not what was
 * listed: four of the six prints turn up, or an extra one does. What is
 * on the shelf is what arrived, so that is the number recorded, and the
 * listed quantity is left as what was offered.
 */
export async function receivePiece(input: {
  productId: string;
  units: number;
  receivedBy: string;
  note?: string | null;
}): Promise<RetailPiece> {
  return moveRetailState(input.productId, "RECEIVED", {
    retail_units_received: Math.max(0, Math.trunc(input.units)),
    retail_received_at: new Date().toISOString(),
    retail_received_by: input.receivedBy.trim().toUpperCase(),
    ...(input.note ? { retail_note: input.note } : {}),
  });
}

/**
 * Mint the labels, then mark it tagged.
 *
 * ONE CODE PER VARIANT, because a variant is what gets rung up: the
 * medium and the large are two things on two shelves and cannot share a
 * sticker. A piece with one variant gets one code and no size on the
 * label.
 *
 * Minting is idempotent. Pressing Tag twice, or coming back to reprint,
 * returns the codes that already exist rather than covering the shelf
 * in second stickers for the same thing: the unique index in 0065 holds
 * one live code per variant and this reads before it writes.
 */
export async function tagPiece(productId: string): Promise<MintedLabel[]> {
  const piece = await getRetailPiece(productId);
  if (!piece) throw new Error("That piece is not in the system.");

  const wanted = labelsFor({ variants: piece.variants });
  const existing = await getCodesForProduct(productId);
  const labels: MintedLabel[] = [];

  for (const want of wanted) {
    const already = existing.find((c) => (c.variantLabel ?? null) === want.variantLabel);
    if (already) {
      labels.push(already);
      continue;
    }
    const sku =
      piece.variants.find((v) => v.label === want.variantLabel)?.sku ??
      (piece.skuSeq ? buildSku(piece.ambassadorCode, piece.skuSeq, want.variantLabel ?? "") : null);
    labels.push(
      await mintCodeFor({ artProductId: productId, variantLabel: want.variantLabel, sku }),
    );
  }

  // Already tagged is not an error: this is the reprint path.
  if (piece.state === "RECEIVED") {
    await moveRetailState(productId, "TAGGED", { retail_tagged_at: new Date().toISOString() });
  }
  return labels;
}

/** Out on the floor and sellable. */
export async function shelvePiece(productId: string, where: string): Promise<RetailPiece> {
  return moveRetailState(productId, "ON_SHELF", {
    shelf_location: where.trim() || null,
    retail_shelved_at: new Date().toISOString(),
  });
}

export async function withdrawPiece(productId: string, note?: string | null): Promise<RetailPiece> {
  return moveRetailState(productId, "WITHDRAWN", note ? { retail_note: note } : {});
}
