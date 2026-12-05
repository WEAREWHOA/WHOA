/**
 * WHOADEGA: OCEAN BEACH. The shop, as a crime game.
 *
 * A hidden page, like /mystery and /whoakemon: reachable by typing the
 * URL and by nothing else. Not in the nav, not in the footer, not in
 * the sitemap, noindexed. The links on it all point at pages that are
 * indexed properly, so a crawler that found this would be indexing a
 * duplicate of the site's own navigation.
 *
 * The parody is of a loading screen and a shop interior, which is the
 * part of that game everybody can picture: hard black gutters between
 * panels of flat colour, a cash counter in the corner, a radar in the
 * other corner, and a clothing store you walk into and buy from. The
 * shop here is the real Square catalogue, so it sells actual things.
 *
 * Nothing in this file borrows a name, a logo, a typeface or a
 * character from that game. It is the shape of the thing, filled with
 * WHOA's own places, which is what makes it a joke about WHOA rather
 * than somebody else's artwork reposted.
 */

import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";

export interface GtaPanel {
  /** Where it actually goes. Every one of these is a real page. */
  href: string;
  /** The big word. */
  title: string;
  /** The small one under it. */
  kicker: string;
  /** Which cell of the cover grid, by area name. */
  area: string;
  /** Flat colour behind the art, in the game's poster palette. */
  tone: "pink" | "cyan" | "orange" | "lime" | "violet" | "sand";
  /**
   * A real photograph for this panel, once there is one.
   *
   * Left undefined and the panel is the flat colour field below,
   * which is a stand-in and looks like one. The whole likeness of
   * this kind of poster is PHOTOGRAPHY cut out and graded hard, so
   * the moment there are real shots of the shop, the hats and the
   * nights, they go here and the page stops looking illustrated.
   * Drop files in public/gta/ and put the path here.
   */
  image?: string;
  /** Where to crop the photo towards. CSS object-position. */
  focus?: string;
}

/**
 * Seven panels, because the cover being parodied is seven panels and
 * an odd grid is most of why it reads as that cover rather than as a
 * tidy set of cards.
 */
export const GTA_PANELS: GtaPanel[] = [
  { href: "/shop", title: "The Score", kicker: "Everything we sell", area: "a", tone: "pink",
    image: "/storefront/score.webp", focus: "50% 55%" },
  { href: "/whoadega", title: "The Shop", kicker: "4847 Newport Ave", area: "b", tone: "cyan",
    image: "/storefront/shop.webp", focus: "55% 40%" },
  { href: "/events", title: "The Nights", kicker: "Where to find us", area: "c", tone: "orange",
    image: "/storefront/nights.webp", focus: "45% 45%" },
  { href: "/join", title: "The Crew", kicker: "Get on the payroll", area: "d", tone: "lime",
    image: "/storefront/crew.webp", focus: "55% 45%" },
  // The card is not on sale until 2027, and an empty cell leaves a
  // hole in a grid whose areas are named in CSS, so the slot swaps
  // rather than empties. See lib/whoaCardLaunch.ts.
  WHOA_CARD_IS_LIVE
    ? { href: "/whoa-card", title: "The Card", kicker: "Store credit, metal", area: "e",
        tone: "violet" as const, image: "/storefront/card.webp", focus: "60% 45%" }
    : { href: "/gtagame", title: "The Getaway", kicker: "Drive it yourself", area: "e",
        tone: "violet" as const, image: "/storefront/card.webp", focus: "60% 45%" },
  { href: "/whoa-map", title: "The Map", kicker: "Every pin, every city", area: "f", tone: "sand",
    image: "/storefront/map.webp", focus: "60% 35%" },
  { href: "/whoakemon", title: "The Other One", kicker: "A different console", area: "g", tone: "pink",
    image: "/storefront/other.webp", focus: "45% 50%" },
];

/** The five stars, and what each one is worth having done. */
export const WANTED_LEVELS = [
  "Loitering outside the WHOADEGA",
  "Tried on four hats, bought none",
  "Asked the DJ for a request",
  "Took the last free sticker",
  "Wore someone else's hand-painted jacket",
];

export const GTA_BRIEF = [
  "You have one afternoon in Ocean Beach and no plan.",
  "The shop is on Newport. The hats are one of one.",
  "Nobody is chasing you. Take your time.",
];

/** Where the radar says you are. The real shop, on the real street. */
export const GTA_WAYPOINT = {
  label: "WHOADEGA",
  street: "4847 Newport Ave",
  city: "Ocean Beach, San Diego",
} as const;
