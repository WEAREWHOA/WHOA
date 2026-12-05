/**
 * Whether the WHOA card exists as far as the public is concerned.
 *
 * ─────────────────────────────────────────────────────────────────
 *  TO LAUNCH THE CARD, SET THIS TO true. THAT IS ALL.
 * ─────────────────────────────────────────────────────────────────
 *
 * Turned off 5 December 2026, to launch later in 2027.
 *
 * Off rather than deleted, and that distinction is the whole point of
 * this file. Everything behind the card is built and tested: the
 * wallet tables, the claim codes, the till flow, the redemption path
 * and its membership branch. Ripping that out to hide a page would
 * mean rebuilding and re-testing all of it in a year, against a
 * schema that has moved on. So nothing is removed. One boolean closes
 * every door at once, and opening it again opens every one of them.
 *
 * In ONE place because "not yet" has to be said the same way in all
 * of them, and because a visitor who finds one door still open has
 * effectively found the whole thing open. These read from here:
 *
 *   app/whoa-card/page.tsx      the landing page the QR points at
 *   app/whoa-card/actions.ts    the redeem action behind it
 *   app/portal/wallet/page.tsx  the WALLET tab, and direct URLs to it
 *   lib/portalNav.ts            whether WALLET is in the portal nav
 *   components/Footer.tsx       the footer link
 *   app/sitemap.ts              whether the page is offered to Google
 *   lib/whoaTown.ts             the homepage tile, and the money readout
 *   lib/gta.ts                  the /gta tile
 *   app/gta/page.tsx            the /gta cash corner
 *   app/gtagame/page.tsx        the /gtagame cash corner
 *   components/whoakemon/scenes.ts  what the professor shows you
 *   components/mystery/worlds.ts    the Card House on the mystery map
 *
 * NOT touched, on purpose:
 *
 *   lib/wallet.ts and the wallet tables. Server side, unreachable
 *   without one of the doors above, and the thing we are keeping.
 *
 *   app/api/admin/wallet-claims. Admin only and behind auth, so it
 *   is how codes get issued for a staff test before launch day.
 *
 *   Anything named Wallet under components/checkout or lib/squareWeb.
 *   Those are Apple Pay and Google Pay, which have nothing to do with
 *   this and must keep working.
 */
export const WHOA_CARD_IS_LIVE = false;

/** Heading on the holding page the card's QR code still lands on. */
export const WHOA_CARD_HOLDING_TITLE = "The WHOA card is coming";

/**
 * Why there is nothing here yet.
 *
 * No month named. A date given early and missed is worse than no
 * date, and the launch is far enough out that any month we pick now
 * is a guess.
 */
export const WHOA_CARD_HOLDING_BLURB =
  "A metal membership card, sold over the counter at the WHOADEGA, with store credit you " +
  "load yourself and spend in the shop and at the register. It is built and it is not " +
  "open yet. We are launching it in 2027.";

/**
 * What to say above the signup.
 *
 * The newsletter rather than a dead end, the same call the Sell For
 * Us closure makes: interest that turns up at a door before it opens
 * is the most valuable kind, and "we will tell you" is the only
 * honest answer when there is no date to give.
 */
export const WHOA_CARD_HOLDING_CTA =
  "Leave your email and we will tell you the day it goes on sale.";
