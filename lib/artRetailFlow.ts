/**
 * Getting a piece from "submitted" onto a shelf.
 *
 * ONLINE AND RETAIL ARE THE SAME SUBMISSION, and that is the point.
 * The artist fills in the product once: title, story, materials,
 * photos, price. What differs is only what happens afterwards.
 *
 *   Online      approved and it is live. Nothing physical happens.
 *
 *   Retail      approved means "yes, bring it in". The piece does not
 *               exist in the shop until somebody carries it through the
 *               door, so approval is a decision, not an arrival. Then
 *               it is received, counted, labelled, and put out.
 *
 * Conflating those two is the mistake this avoids. An approved
 * consignment piece is not stock: marking it live when staff have
 * agreed to take it would put a thing on the shop floor that is still
 * in the artist's car.
 *
 * THE STATES, IN ORDER:
 *
 *   NOT_RETAIL   online only; this track does not apply
 *   SUBMITTED    waiting on a yes or a no
 *   APPROVED     yes: bring it in. Still not stock.
 *   RECEIVED     physically at the shop and counted
 *   TAGGED       labelled with its QR, ready to go out
 *   ON_SHELF     out and sellable
 *   DECLINED     not taking it
 *   WITHDRAWN    the artist took it back
 *
 * Pure: no database, no clock. The functions below say what may happen
 * next and what a state means; lib/artRetail.ts does the writing.
 */

export type RetailState =
  | "NOT_RETAIL"
  | "SUBMITTED"
  | "APPROVED"
  | "RECEIVED"
  | "TAGGED"
  | "ON_SHELF"
  | "DECLINED"
  | "WITHDRAWN";

/**
 * What may follow what.
 *
 * Deliberately not a free-for-all. The two that matter: nothing jumps
 * from APPROVED straight to ON_SHELF, because that would skip somebody
 * actually receiving the thing; and a DECLINED or WITHDRAWN piece goes
 * nowhere without being resubmitted, so a no cannot be quietly undone
 * by a stray click.
 */
const NEXT: Record<RetailState, readonly RetailState[]> = {
  NOT_RETAIL: ["SUBMITTED"],
  SUBMITTED: ["APPROVED", "DECLINED", "WITHDRAWN"],
  APPROVED: ["RECEIVED", "WITHDRAWN", "DECLINED"],
  RECEIVED: ["TAGGED", "WITHDRAWN"],
  TAGGED: ["ON_SHELF", "RECEIVED", "WITHDRAWN"],
  ON_SHELF: ["WITHDRAWN"],
  DECLINED: [],
  WITHDRAWN: [],
};

export function canMove(from: RetailState, to: RetailState): boolean {
  return NEXT[from].includes(to);
}

export function nextStates(from: RetailState): readonly RetailState[] {
  return NEXT[from];
}

/** Said to the artist, in their words, about their own piece. */
export const ARTIST_LABEL: Record<RetailState, string> = {
  NOT_RETAIL: "Online only",
  SUBMITTED: "Waiting on us",
  APPROVED: "Approved — bring it in",
  RECEIVED: "We have it",
  TAGGED: "Tagged and ready",
  ON_SHELF: "On the shelf",
  DECLINED: "Not this time",
  WITHDRAWN: "Taken back",
};

/** The same state, said to whoever is working the intake. */
export const STAFF_LABEL: Record<RetailState, string> = {
  NOT_RETAIL: "Online only",
  SUBMITTED: "Needs a decision",
  APPROVED: "Waiting for drop-off",
  RECEIVED: "In, needs tagging",
  TAGGED: "Tagged, needs putting out",
  ON_SHELF: "On the shelf",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
};

/** What the artist should do next, or null when the ball is with us. */
export function artistNextStep(state: RetailState): string | null {
  switch (state) {
    case "SUBMITTED":
      return null;
    case "APPROVED":
      return "Bring it to the WHOADEGA whenever suits. We will count it in and tag it.";
    case "RECEIVED":
      return null;
    case "TAGGED":
      return null;
    default:
      return null;
  }
}

/** Whether the piece is countable stock the shop can sell. */
export function isSellableInStore(state: RetailState): boolean {
  return state === "ON_SHELF";
}

/**
 * Whether it is physically in the building.
 *
 * TAGGED and ON_SHELF both are; APPROVED is not, however much it feels
 * like a commitment. Used by the intake screens and by anything that
 * wants to know what is actually on the premises.
 */
export function isOnPremises(state: RetailState): boolean {
  return state === "RECEIVED" || state === "TAGGED" || state === "ON_SHELF";
}

/** Still being worked on, as opposed to finished with one way or another. */
export function isOpen(state: RetailState): boolean {
  return state !== "NOT_RETAIL" && state !== "DECLINED" && state !== "WITHDRAWN" && state !== "ON_SHELF";
}

/**
 * Where a piece starts, given what the artist chose.
 *
 * A piece that is not going to the shop never enters this track at all,
 * which is why NOT_RETAIL exists rather than being modelled as null:
 * "no retail step" and "retail step not started" are different things
 * and the intake queue has to tell them apart.
 */
export function initialState(sellsRetail: boolean): RetailState {
  return sellsRetail ? "SUBMITTED" : "NOT_RETAIL";
}

/** The intake queue's order: oldest decision first, then oldest arrival. */
export const STAFF_QUEUE_ORDER: readonly RetailState[] = [
  "SUBMITTED",
  "RECEIVED",
  "TAGGED",
  "APPROVED",
];

export function queueRank(state: RetailState): number {
  const i = STAFF_QUEUE_ORDER.indexOf(state);
  return i === -1 ? STAFF_QUEUE_ORDER.length : i;
}
