import "server-only";

import { getSupabase } from "@/lib/supabase";

/**
 * Asking to leave work at the WHOADEGA.
 *
 * A REQUEST, NOT A STOCK MOVEMENT, and that distinction is the whole
 * reason this file exists rather than a boolean on the product. An
 * artist ticking "request consignment" in the wizard has not brought
 * anything to the shop: they have said they would like to. Nothing is
 * on a shelf until somebody has physically handed it over, so this
 * records the intent and tracks it to the handover, and stock still
 * only changes when staff change it.
 *
 * It is also a different lifecycle from the product it belongs to. A
 * product is approved once and then sells for a year; a drop-off is
 * arranged, happens, and is finished with. Folding the second into the
 * first would give one row a status that means two things at once.
 */

export type ConsignmentStatus = "requested" | "scheduled" | "received" | "declined";

export interface ConsignmentRequest {
  id: string;
  productId: string;
  ambassadorCode: string;
  status: ConsignmentStatus;
  units: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string;
  product_id: string;
  ambassador_code: string;
  status: ConsignmentStatus;
  units: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

function map(row: Row): ConsignmentRequest {
  return {
    id: row.id,
    productId: row.product_id,
    ambassadorCode: row.ambassador_code,
    status: row.status,
    units: row.units,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Open a drop-off request for a product.
 *
 * Quiet about a duplicate on purpose. The table has a unique index on
 * one open request per product, so asking twice is the same
 * conversation rather than a second handover — the second ask returns
 * the request that already exists instead of failing the submission
 * the artist just spent five minutes on.
 */
export async function requestConsignment(input: {
  productId: string;
  ambassadorCode: string;
  units?: number | null;
  note?: string | null;
}): Promise<ConsignmentRequest | undefined> {
  const { data, error } = await getSupabase()
    .from("art_consignment_requests")
    .insert({
      product_id: input.productId,
      ambassador_code: input.ambassadorCode.trim().toUpperCase(),
      units: input.units ?? null,
      note: input.note || null,
    })
    .select("*")
    .single();

  if (error) {
    // 23505 is the unique index: an open request is already there.
    if (error.code === "23505") return await getOpenRequestForProduct(input.productId);
    throw new Error(`Failed to request a drop-off: ${error.message}`);
  }
  return map(data as Row);
}

export async function getOpenRequestForProduct(productId: string): Promise<ConsignmentRequest | undefined> {
  const { data, error } = await getSupabase()
    .from("art_consignment_requests")
    .select("*")
    .eq("product_id", productId)
    .in("status", ["requested", "scheduled"])
    .maybeSingle();
  if (error) throw new Error(`Failed to read the drop-off request: ${error.message}`);
  return data ? map(data as Row) : undefined;
}

export async function getConsignmentRequestsForAccount(code: string): Promise<ConsignmentRequest[]> {
  const { data, error } = await getSupabase()
    .from("art_consignment_requests")
    .select("*")
    .eq("ambassador_code", code.trim().toUpperCase())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Failed to load your drop-off requests: ${error.message}`);
  return (data ?? []).map((r) => map(r as Row));
}

/** Everything staff have not finished with, oldest first. */
export async function getOpenConsignmentRequests(): Promise<ConsignmentRequest[]> {
  const { data, error } = await getSupabase()
    .from("art_consignment_requests")
    .select("*")
    .in("status", ["requested", "scheduled"])
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load drop-off requests: ${error.message}`);
  return (data ?? []).map((r) => map(r as Row));
}

export async function setConsignmentStatus(
  id: string,
  status: ConsignmentStatus,
  note?: string | null,
): Promise<void> {
  const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (note !== undefined) patch.note = note || null;
  const { error } = await getSupabase().from("art_consignment_requests").update(patch).eq("id", id);
  if (error) throw new Error(`Failed to update the drop-off request: ${error.message}`);
}
