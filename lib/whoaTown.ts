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

/**
 * The eight cover scenes, each a file in public/town/.
 *
 * They are 16-bit pixel art: a real pixel grid, a tight palette,
 * dithered shading and a hard outline, in the Game Boy Advance
 * overworld idiom the whole front page is a joke about.
 *
 * THEY WERE DRAWN AS VECTORS FIRST AND THAT WAS THE MISTAKE. SVG
 * gives you clean curves, flat fills and smooth edges, which is
 * exactly what pixel art is not: the result read as clip art, and
 * no amount of fiddling with the shapes was going to fix it,
 * because the medium was wrong rather than the drawing.
 *
 * So they are raster now, and deliberately small: each is stored at
 * the art's TRUE resolution (320x160, or 512x128 for the wide one)
 * and scaled up by the browser with image-rendering: pixelated. A
 * 1344px-wide original is a megabyte of repeated colour for art
 * that only has 320 real pixels across; resampling to the true grid
 * throws none of the picture away and takes all eight from about
 * 8MB to 156KB.
 *
 * Which means: never "improve" these by exporting them larger. The
 * small file IS the artwork, and a bigger one would be the same
 * picture with the pixels blurred.
 */
export type SceneName =
  | "shop"
  | "whoadega"
  | "events"
  | "game"
  | "art"
  | "music"
  | "crew"
  | "map";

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
   * Which scene fills the panel, as a file in public/town/.
   *
   * Every entry has one, which is the point. These were seven
   * photographs of the shop and one empty cell, and at the size a
   * cover panel actually renders, six shelves of stock in the same
   * light are one texture rather than six places. A scene per entry
   * means each is a different object, told apart by shape before
   * anybody reads the type.
   */
  scene: SceneName;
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
    scene: "shop" },
  { href: "/whoadega", title: "WHOADEGA", kicker: "4847 Newport Ave", area: "b", tone: "water",
    scene: "whoadega" },
  { href: "/events", title: "THE EVENTS", kicker: "Where to find us", area: "c", tone: "psychic",
    scene: "events" },
  { href: "/whoakemon", title: "PLAY WHOAkémon", kicker: "Walk around WHOA Town", area: "d", tone: "grass",
    scene: "game" },
  { href: "/art-collective", title: "ART COLLECTIVE", kicker: "The people who make it", area: "e", tone: "electric",
    scene: "art" },
  { href: "/music-collective", title: "MUSIC COLLECTIVE", kicker: "The people who play it", area: "f", tone: "shadow",
    scene: "music" },
  { href: "/join", title: "THE CREW", kicker: "Join the roster", area: "g", tone: "ground",
    scene: "crew" },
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
        tone: "ice", scene: "map" }
    : { href: "/whoa-map", title: "THE MAP", kicker: "Every pin, every city", area: "h",
        tone: "ice", scene: "map" },
];

/**
 * The dialogue box. Three lines, because a fourth is a wall of text
 * in a box designed for a screen the size of a playing card.
 */
export const TOWN_BRIEF = [
  "Welcome to WHOA TOWN. You have arrived at the WHOADEGA.",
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
 * How many pieces the counter puts out.
 *
 * Twenty, because the grid is auto-fill at 190px: that is five across
 * on a desktop and four full rows, two on a phone and ten. Both end
 * on a complete row, which a number like 18 or 24 does not.
 */
export const TOWN_STOCK_LIMIT = 20;

/**
 * Kept out of the window, by name.
 *
 * Not a judgement on the stock: every one of these is still on sale
 * and still in the shop at /shop. This list is only about what the
 * front page puts in its window, which is twenty tiles and should
 * read as a rail of WHOA pieces rather than a shelf.
 *
 * Why these two. The socks are nine variants of one product and
 * they were taking nearly half the wall between them, which is what
 * a count-limited grid does when a line comes in nine colours. The
 * detergent is a WHOADEGA shelf item, so it matches on category and
 * is correctly "ours", but a bottle of laundry soap is not the thing
 * to lead the homepage with.
 *
 * Matched as normalised substrings of the product NAME, so "WHOA
 * Socks", "Whoa socks - black" and "WHOAkémon Sock Pack" all go
 * together without nine entries here. Keep the terms specific: a
 * term like "tee" would quietly empty the wall.
 */
export const TOWN_STOCK_EXCLUDE = ["sock", "laundrydetergent", "ecocleansheets"];

/** Lowercase, letters and digits only. "WHOAkémon" -> "whoakemon". */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * The counter, narrowed to WHOA's own pieces.
 *
 * The shop sells its own work alongside other people's, and the front
 * page is the window: it should be the house's own stock, not a
 * cross-section of everything on the shelves.
 *
 * MATCHED ON THE NAME AND THE CATEGORY, because there is nothing
 * better to match on. Square has no brand or vendor field on an item,
 * so "ours" is not something the catalogue can be asked directly.
 * What it does have is that WHOA's own pieces say so: WHOA Hoodie,
 * WHOAkémon Tee, the WHOADEGA category. Normalised before comparing,
 * so the accent in WHOAkémon and the spacing in "WHOA - dega" do not
 * decide whether a product makes the front page.
 *
 * PHOTOGRAPHED FIRST. A tile with no picture draws a "?" and that is
 * fine in a long shop listing and not fine on a wall of twenty. Items
 * with a photo sort ahead of items without, and Square's own ordering
 * is kept inside each group: the shop has an opinion about what comes
 * first and this is not the place to overrule it.
 *
 * MINUS WHAT THE WINDOW DOES NOT WANT. See TOWN_STOCK_EXCLUDE: a
 * short list of things that are ours, are on sale, and still should
 * not be the first twenty pieces anybody sees.
 *
 * FALLS BACK RATHER THAN EMPTIES. If nothing matches at all, which is
 * what a renamed category looks like from here, the counter shows the
 * head of the catalogue instead. An unexplained empty shop on the
 * front page is a worse failure than a slightly wrong selection.
 */
export function pickHouseStock<
  T extends { name: string; categories: string[]; imageUrl: string | null },
>(items: T[], limit: number = TOWN_STOCK_LIMIT): T[] {
  const ours = items.filter(
    (i) => norm(i.name).includes("whoa") || i.categories.some((c) => norm(c).includes("whoa")),
  );
  // Applied to the fallback too, on purpose: if the WHOA match ever
  // stops matching, the head of the catalogue is what fills the wall,
  // and nine socks should not come back in through that door.
  const shown = (ours.length > 0 ? ours : items).filter(
    (i) => !TOWN_STOCK_EXCLUDE.some((t) => norm(i.name).includes(t)),
  );
  const pool = shown.length > 0 ? shown : items;

  // Stable: a plain sort on a boolean key keeps Square's order inside
  // each group, which Array.prototype.sort guarantees.
  return [...pool]
    .sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)))
    .slice(0, limit);
}
