"use server";

import { redirect } from "next/navigation";
import { getSessionAmbassadorCode } from "@/lib/auth";
import { getByCode } from "@/lib/store";
import { receiveReplenishment, ReplenishError } from "@/lib/artReplenish";
import {
  isArtReviewDecision,
  reviewArtBatch,
  reviewArtProduct,
  reviewArtProductRequest,
} from "@/lib/artCollective";

// Shared guard for the ART ADMIN tab's own actions — Super Admin or the
// artAdmin permission, same check the tab's data fetch already requires.
async function requireArtAdmin() {
  const code = await getSessionAmbassadorCode();
  if (!code) redirect("/login");

  const account = await getByCode(code);
  if (!account || !(account.isSuperAdmin || account.permissions.artAdmin)) {
    redirect("/portal");
  }

  return account;
}

/**
 * The longest a reply can be.
 *
 * Not a style rule: review_note is read inside a listing card and in an
 * email, and neither has anywhere to put an essay. Long enough for the
 * actual job, which is a sentence or three saying what to fix.
 */
const MAX_NOTE = 2000;

/**
 * What staff typed, or nothing.
 *
 * Trimmed to empty rather than kept as whitespace, so "   " counts as
 * no reply and is refused where a reply is required instead of being
 * stored and shown to the artist as a blank quote.
 */
function readNote(formData: FormData): string {
  return String(formData.get("note") || "")
    .trim()
    .slice(0, MAX_NOTE);
}

/**
 * Whether this outcome has to come with a reason.
 *
 * A YES NEEDS NO EXPLANATION AND THE OTHER TWO DO. Approving is its own
 * message: the listing appears in the shop and the artist can see it.
 * Declining or sending something back leaves them with a changed status
 * and no idea what to do about it, which is exactly the hole this whole
 * change exists to fill, so the server refuses those without one rather
 * than trusting the form's `required` attribute, which a reload or a
 * submit with JS off can walk straight past.
 */
function noteRequiredFor(decision: string): boolean {
  return decision === "declined" || decision === "needs_changes";
}

export async function reviewArtProductAction(formData: FormData) {
  // Gate only — it redirects if this account can't review.
  const account = await requireArtAdmin();

  const productId = String(formData.get("productId") || "").trim();
  const decision = String(formData.get("decision") || "").trim();
  const note = readNote(formData);

  if (!productId || !isArtReviewDecision(decision)) redirect("/portal/art-admin");
  if (noteRequiredFor(decision) && !note) {
    redirect(`/portal/art-admin?artReviewError=note&productId=${encodeURIComponent(productId)}`);
  }

  await reviewArtProduct(productId, decision, note, account.code);

  redirect("/portal/art-admin?artReviewed=1");
}

export async function reviewArtBatchAction(formData: FormData) {
  // Gate only — it redirects if this account can't review.
  const account = await requireArtAdmin();

  const batchId = String(formData.get("batchId") || "").trim();
  const decision = String(formData.get("decision") || "").trim();
  const note = readNote(formData);

  if (!batchId || !isArtReviewDecision(decision)) redirect("/portal/art-admin");
  if (noteRequiredFor(decision) && !note) {
    redirect(`/portal/art-admin?artReviewError=note&batchId=${encodeURIComponent(batchId)}`);
  }

  await reviewArtBatch(batchId, decision, note, account.code);

  redirect("/portal/art-admin?artReviewed=1");
}

/**
 * Approves or declines an artist's request to change or pull an approved
 * product. Same guard as every other action here — this reaches Square, so
 * it can't be reachable by anyone who isn't staff.
 *
 * TWO OUTCOMES, NOT THREE. "Needs review" means "go and fix this and
 * send it again", and there is nothing to fix here: the listing is
 * already live and the artist has asked for one specific change to it.
 * The answer is yes or no.
 */
export async function reviewArtProductRequestAction(formData: FormData) {
  // Gate only — it redirects if this account can't review.
  const account = await requireArtAdmin();

  const productId = String(formData.get("productId") || "").trim();
  const decision = String(formData.get("decision") || "").trim();
  const note = readNote(formData);

  if (!productId || (decision !== "approved" && decision !== "declined")) {
    redirect("/portal/art-admin");
  }
  if (noteRequiredFor(decision) && !note) {
    redirect(`/portal/art-admin?artReviewError=note&productId=${encodeURIComponent(productId)}`);
  }

  await reviewArtProductRequest(productId, decision, note, account.code);

  redirect("/portal/art-admin?artRequestReviewed=1");
}

/**
 * A replenishment turned up, and this is how many of it.
 *
 * THE NUMBER TYPED HERE IS THE ONE THAT MOVES THE SHELF, not the one
 * the artist declared. Four of the six prints arrive, or an extra one
 * does, and what is on the shelf is what somebody counted. Exactly the
 * posture receivePiece takes for a first drop-off, and the reason a
 * retail replenishment is a declaration rather than a write at all.
 *
 * Zero is a real answer and not a no-op: it closes the declaration
 * without moving the count, which is what happened if they never came.
 */
export async function receiveReplenishmentAction(formData: FormData) {
  const account = await requireArtAdmin();

  const id = String(formData.get("replenishmentId") || "").trim();
  if (!id) redirect("/portal/art-admin");

  // An empty box means "all of what they said", which is the common
  // case and saves retyping a number that is already on the screen.
  const typed = String(formData.get("units") || "").trim();
  const declared = Number(formData.get("unitsDeclared") || 0);
  const units = typed === "" ? declared : Number(typed);

  try {
    await receiveReplenishment({ id, units, receivedBy: account.code });
  } catch (err) {
    if (err instanceof ReplenishError) {
      redirect(`/portal/art-admin?artReplenishError=${encodeURIComponent(err.message)}`);
    }
    throw err;
  }

  redirect("/portal/art-admin?artReplenishReceived=1");
}
