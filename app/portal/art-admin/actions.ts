"use server";

import { revalidatePath } from "next/cache";

import {
  approveForDropOff,
  declineForRetail,
  markPrinted,
  receivePiece,
  shelvePiece,
  tagPiece,
  withdrawPiece,
  type MintedLabel,
} from "@/lib/artRetail";
import { requirePortalTab } from "@/lib/portalAccess";

/**
 * The intake, as the counter works it.
 *
 * ONE RESULT SHAPE AND NO REDIRECTS. These are called from a panel that
 * staff keep open while people come and go with armfuls of work, and
 * bouncing them to the top of a reloaded page after every count is how
 * the events tab used to behave: see components/portal/MediaManager.tsx
 * for the same decision and the same reason. The panel stays where it
 * is and updates in place.
 *
 * Every one of these re-checks the permission. A Server Action is a
 * public endpoint, and "the button was only rendered for staff" is not
 * a check.
 */

export interface IntakeResult {
  ok: boolean;
  message: string;
  /** Labels to print, when the action was a tagging. */
  labels?: MintedLabel[];
}

async function staffOnly(): Promise<string> {
  const access = await requirePortalTab("art-admin");
  return access.account.code;
}

function failed(err: unknown, fallback: string): IntakeResult {
  console.error(fallback, err);
  return {
    ok: false,
    // The flow's own refusals say exactly what is wrong ("a piece that
    // is APPROVED cannot go to ON_SHELF"), which is worth passing on:
    // it tells whoever pressed the button what step they skipped.
    message: err instanceof Error ? err.message : fallback,
  };
}

export async function approveDropOffAction(productId: string, note: string): Promise<IntakeResult> {
  await staffOnly();
  try {
    const piece = await approveForDropOff(productId, note.trim() || null);
    revalidatePath("/portal/art-admin/intake");
    return { ok: true, message: `${piece.name}: approved. Waiting for the drop-off.` };
  } catch (err) {
    return failed(err, "Could not approve that for drop-off.");
  }
}

export async function declineRetailAction(productId: string, note: string): Promise<IntakeResult> {
  await staffOnly();
  try {
    const piece = await declineForRetail(productId, note.trim() || null);
    revalidatePath("/portal/art-admin/intake");
    return { ok: true, message: `${piece.name}: declined.` };
  } catch (err) {
    return failed(err, "Could not decline that.");
  }
}

export async function receiveAction(
  productId: string,
  units: number,
  note: string,
): Promise<IntakeResult> {
  const code = await staffOnly();
  try {
    const piece = await receivePiece({
      productId,
      units,
      receivedBy: code,
      note: note.trim() || null,
    });
    revalidatePath("/portal/art-admin/intake");
    return {
      ok: true,
      message: `${piece.name}: ${piece.unitsReceived} counted in. Tag it next.`,
    };
  } catch (err) {
    return failed(err, "Could not take that in.");
  }
}

/**
 * Mint the labels and mark it tagged.
 *
 * Idempotent, deliberately: pressing it twice, or coming back to
 * reprint a sticker that got wet, returns the codes that already exist
 * rather than putting a second code on the same shelf. See tagPiece.
 */
export async function tagAction(productId: string): Promise<IntakeResult> {
  await staffOnly();
  try {
    const labels = await tagPiece(productId);
    revalidatePath("/portal/art-admin/intake");
    return {
      ok: true,
      message: labels.length === 1 ? "Tagged. One label to print." : `Tagged. ${labels.length} labels to print.`,
      labels,
    };
  } catch (err) {
    return failed(err, "Could not tag that.");
  }
}

export async function shelveAction(productId: string, where: string): Promise<IntakeResult> {
  await staffOnly();
  try {
    const piece = await shelvePiece(productId, where);
    // It is sellable now, so anything showing what is in the shop is
    // stale.
    revalidatePath("/portal/art-admin/intake");
    revalidatePath("/portal/art");
    return {
      ok: true,
      message: `${piece.name}: out on the floor${piece.shelfLocation ? ` (${piece.shelfLocation})` : ""}.`,
    };
  } catch (err) {
    return failed(err, "Could not shelve that.");
  }
}

export async function withdrawAction(productId: string, note: string): Promise<IntakeResult> {
  await staffOnly();
  try {
    const piece = await withdrawPiece(productId, note.trim() || null);
    revalidatePath("/portal/art-admin/intake");
    return { ok: true, message: `${piece.name}: withdrawn.` };
  } catch (err) {
    return failed(err, "Could not withdraw that.");
  }
}

export async function markPrintedAction(codes: string[]): Promise<void> {
  await staffOnly();
  await markPrinted(codes);
}
