/**
 * WHOA TOWN. The homepage, as the front of a handheld RPG.
 *
 * Same shape as lib/gta.ts and deliberately so: a cover of linked
 * panels, a map in the corner, a status readout, a counter you can
 * actually buy from. That page worked, so this is that format with
 * the other game's furniture on it.
 *
 * It differs from /gta in one way that matters. /gta is hidden and
 * noindexed because every link on it duplicates navigation that is
 * indexed elsewhere. This IS the navigation: it is "/", it is the
 * most linked page on the site, and it has to be indexable and has
 * to carry real text. So the panels are the site's actual top-level
 * destinations rather than a joke selection of them, and the prose
 * below says what WHOA is in words a crawler can read.
 *
 * Nothing here borrows a name, a logo, a typeface, a creature or a
 * character from any game. It is the shape of a thing everybody can
 * picture, filled with WHOA's own places.
 */

import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";

export interface TownPanel {
  /** Where it actually goes. Every one of these is a real page. */
  href: string;
  /** The big word. */
  title: string;
  /** The small one under it. */
  kicker: string;
  /** Which cell of the cover grid, by area name. */
  area: string;
  /**
   * Which colour the entry is filed under.
   *
   * Named after elemental types rather than after the thing each
   * panel points at, because the point of the colour is that the
   * eight are told apart at a glance, not that a shop is "roof
   * coloured". Every one of the eight is distinct on purpose.
   */
  tone: "grass" | "water" | "flame" | "electric" | "psychic" | "ice" | "ground" | "shadow";
  /**
   * A real photograph, where there is one for this destination.
   *
   * Shared with /gta, which is why they live in public/storefront/
   * rather than under either page: they are photographs of the shop,
   * and the day somebody deletes /gta the homepage should not go
   * with it.
   */
  image?: string;
  /** Where to crop the photo towards. CSS object-position. */
  focus?: string;
}

/**
 * Eight destinations, in a grid that is deliberately not square.
 *
 * The asymmetry is doing the same job it does on /gta: a tidy four
 * by two reads as a card deck, this reads as a poster. The two big
 * cells are the two things we most want somebody to do, which is buy
 * something and play the game that used to be sitting on this URL.
 */
export const TOWN_PANELS: TownPanel[] = [
  { href: "/shop", title: "WHOA SHOP", kicker: "Everything in stock", area: "a", tone: "flame",
    image: "/storefront/score.webp", focus: "50% 55%" },
  { href: "/whoadega", title: "WHOADEGA", kicker: "4847 Newport Ave", area: "b", tone: "water",
    image: "/storefront/shop.webp", focus: "55% 40%" },
  { href: "/events", title: "THE EVENTS", kicker: "Where to find us", area: "c", tone: "psychic",
    image: "/storefront/nights.webp", focus: "45% 45%" },
  { href: "/whoakemon", title: "PLAY WHOAkémon", kicker: "Walk around WHOA Town", area: "d", tone: "grass",
    image: "/storefront/other.webp", focus: "45% 50%" },
  { href: "/art-collective", title: "ART COLLECTIVE", kicker: "The people who make it", area: "e", tone: "electric" },
  { href: "/music-collective", title: "MUSIC COLLECTIVE", kicker: "The people who play it", area: "f", tone: "shadow" },
  { href: "/join", title: "THE CREW", kicker: "Join the roster", area: "g", tone: "ground",
    image: "/storefront/crew.webp", focus: "55% 45%" },
  /**
   * The eighth cell swaps rather than empties.
   *
   * The card is not on sale until 2027, and an empty cell is not an
   * option: the grid areas are named in CSS, so dropping one leaves a
   * visible hole in the cover. The map takes the slot in the meantime
   * and goes back to being a directory link when the card launches.
   * See lib/whoaCardLaunch.ts.
   */
  WHOA_CARD_IS_LIVE
    ? { href: "/whoa-card", title: "THE CARD", kicker: "Store credit, in metal", area: "h",
        tone: "ice", image: "/storefront/card.webp", focus: "60% 45%" }
    : { href: "/whoa-map", title: "THE MAP", kicker: "Every pin, every city", area: "h",
        tone: "ice", image: "/storefront/map.webp", focus: "60% 35%" },
];

/**
 * The badge case.
 *
 * Toys, like the wanted stars on /gta, and the one thing on the page
 * that invites a second click. Each is something you can genuinely
 * have done in the shop, which is what makes it funnier than a list
 * of invented gyms.
 */
export const TOWN_BADGES = [
  { name: "NEWPORT BADGE", earned: "Walked into the WHOADEGA" },
  { name: "ONE OF ONE BADGE", earned: "Bought something nobody else owns" },
  { name: "FRONT ROW BADGE", earned: "Turned up to a WHOA night" },
  { name: "ROSTER BADGE", earned: "Got on the roster" },
  { name: "PIN BADGE", earned: "Put your city on the map" },
  { name: "METAL BADGE", earned: "Carry the WHOA card" },
] as const;

/**
 * The dialogue box. Three lines, because a fourth is a wall of text
 * in a box designed for a screen the size of a playing card.
 */
export const TOWN_BRIEF = [
  "Welcome to WHOA TOWN. A shop in Ocean Beach, and everything around it.",
  "The hats are one of one. The nights are free. The crew is open.",
  "Pick a building. They all go somewhere real.",
];

/** Where the corner map says you are. The real shop, on the real street. */
export const TOWN_WAYPOINT = {
  label: "WHOADEGA",
  street: "4847 Newport Ave",
  city: "Ocean Beach, San Diego",
} as const;

/**
 * The rest of the site, under the cover.
 *
 * "/" is an immersive route, so SiteChrome renders no navbar and no
 * footer around it: anything not linked from this page is not
 * reachable from the homepage at all. The cover carries the eight
 * big destinations and this carries the others, which is the only
 * reason it exists.
 */
export const TOWN_DIRECTORY = [
  { href: "/about", label: "About" },
  { href: "/whoa-map", label: "WHOA map" },
  { href: "/blog", label: "Blog" },
  { href: "/podcast", label: "Podcast" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
  { href: "/stores", label: "Stockists" },
  { href: "/account", label: "Account" },
  { href: "/cart", label: "Cart" },
];
