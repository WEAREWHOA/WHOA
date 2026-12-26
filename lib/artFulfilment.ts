/**
 * Who posts it, and who is paid for posting it.
 *
 * ONE RULE, AND IT FOLLOWS FROM WHERE THE STOCK PHYSICALLY IS:
 *
 *   Online only          the artist keeps the stock, so the artist packs
 *                        and posts it, and the shipping the buyer paid
 *                        goes to the artist. It is their cost.
 *
 *   Retail, or retail    the stock is in the WHOADEGA, so WHOA packs and
 *   and online           posts it. WHOA keeps the shipping, because WHOA
 *                        is the one buying the box and the postage.
 *
 * The second case is the one worth stating plainly, because it looks
 * like a deduction and is not: the artist is not losing shipping
 * income, they were never going to the post office. Paying them the
 * shipping on a parcel somebody else packed would be paying twice for
 * one delivery.
 *
 * WHAT THIS DECIDES ELSEWHERE. A consignment piece needs no weight, no
 * box size and no processing time from the artist, so the wizard stops
 * asking for them; and a payout for one carries no shipping line. Both
 * read this, rather than each re-deriving it from the two booleans and
 * eventually disagreeing.
 */

export type Fulfiller = "ARTIST" | "WHOA";

export interface Channels {
  sellsOnline: boolean;
  sellsRetail: boolean;
}

/**
 * Who physically sends it.
 *
 * Retail wins whenever it is involved, including "both": once a piece
 * is on the shelf it is the shop's to hand over or to post, and
 * splitting fulfilment by which channel the order came through would
 * mean the same item shipping from two places depending on the day.
 */
export function fulfilledBy(channels: Channels): Fulfiller {
  return channels.sellsRetail ? "WHOA" : "ARTIST";
}

/** Whether the artist is paid the shipping the buyer was charged. */
export function artistKeepsShipping(channels: Channels): boolean {
  return fulfilledBy(channels) === "ARTIST";
}

/**
 * Whether the artist has to tell us the weight and the box.
 *
 * Only when they are the one posting it. Asking a painter for the
 * packed dimensions of a canvas that is going to sit in the shop is a
 * question with no useful answer, and it was blocking the wizard's
 * shipping step for every consignment piece.
 */
export function needsParcelDetails(channels: Channels): boolean {
  return channels.sellsOnline && fulfilledBy(channels) === "ARTIST";
}

/** One line for the wizard and the payout screen to agree on. */
export function fulfilmentSummary(channels: Channels): string {
  if (!channels.sellsOnline && !channels.sellsRetail) {
    return "Pick at least one place for it to sell.";
  }
  if (fulfilledBy(channels) === "ARTIST") {
    return "You post it, and the shipping the buyer pays goes to you.";
  }
  if (channels.sellsOnline) {
    return "It lives in the WHOADEGA. We pack and post the online orders, and we keep the shipping.";
  }
  return "It lives in the WHOADEGA and is sold over the counter. Nothing to post.";
}

/**
 * What a sale owes the artist, shipping-wise.
 *
 * Kept here rather than in the payout code so there is one answer to
 * "does this line get shipping" and it is the same one the artist was
 * shown when they listed the piece.
 */
export function shippingPayoutCents(channels: Channels, shippingChargedCents: number): number {
  return artistKeepsShipping(channels) ? Math.max(0, Math.round(shippingChargedCents)) : 0;
}
