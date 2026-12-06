/**
 * The garments on the rail, as hanger shots.
 *
 * WHAT THESE FILES ARE, because it matters and is not obvious.
 *
 * Each one started as a real photograph of a real WHOA garment on a
 * real person, supplied by the shop. Those are the only pictures
 * that exist of these pieces and a person wearing a t-shirt cannot be
 * cut out into a t-shirt on a hanger, so each was re-photographed by
 * an image model with the original as its reference, then had its
 * background removed. The garment, the wash, the colour and the print
 * are the real ones. The drape, the hanger and the lighting are not:
 * they are a rendering.
 *
 * SO: good enough for a rail that is a showcase. NOT a substitute
 * for a product photograph on a page somebody buys from, because
 * the thing that arrives in the post has to match the picture. The
 * day there are real hanger shots, drop them in public/rack/ under
 * these names and delete this comment, not the file.
 *
 * GARMENTS AND COLOURWAYS
 *
 * A garment is one hanger on the rail. A colourway is one colour that
 * garment comes in, and the first one listed is what hangs there
 * until somebody picks another. Choosing a different one dyes the
 * garment on its hanger rather than swapping it for a second hanger,
 * which is why the black and the acid wash WHOAkémon tees are one
 * garment with two colourways here and not two garments.
 *
 * A colourway listed in this file has its own photographs, so the
 * dye lands on a picture of the real thing. Colours that exist in
 * Square but have no photograph are added on top by
 * components/rack/rackData.ts, and those are a tint of the first
 * photograph: a preview, not a picture.
 *
 * Every colourway has a front and a back, because the back is where
 * WHOA puts the big print and the rail's FRONT/BACK turn exists for
 * exactly that.
 */

export interface RackColorwayStatic {
  id: string;
  /** What the swing tag says. Also matched against Square's colour names. */
  name: string;
  /** The colour of the swing tag. */
  swatch: string;
  front: string;
  back: string;
  /**
   * Which Square product this colourway is sold as.
   *
   * Every token must appear in the product's name and no excluded
   * token may. The excludes are load-bearing: "whoakemon" on its own
   * matches the acid wash tee and the hoodie just as well as the
   * black tee, and whichever Square returned first would win. A fuzzy
   * match that silently puts the hoodie's price under a tee is worse
   * than no price at all.
   */
  match: { all: string[]; none?: string[] };
}

export interface RackGarmentStatic {
  id: string;
  name: string;
  /** One line, under the garment when it is taken down. */
  blurb: string;
  /** Where the links go when Square has no match for it. */
  href: string;
  colorways: RackColorwayStatic[];
  /**
   * Read a colour out of a variation name even when it is a colour
   * we hold no swatch for. Off everywhere but one garment, and the
   * default is the safe one.
   *
   * Normally a token in "Maroon / L" only counts as a colour if it
   * is a name in rackData's COLOR_HEX, and the whole product falls
   * back to plain size chips if even one variation names a colour
   * that is not in there. That is the right default: it is how a
   * product whose variations are "Regular / L" avoids sprouting a
   * swing tag that says "Regular".
   *
   * With this on, the rule inverts for this garment: whatever is
   * not a size is the colour. It finds colours the swatch table has
   * never heard of, at the cost of trusting that the shop's
   * variation names really are "<colour> / <size>". Turn it on for
   * a garment whose names you have actually looked at.
   */
  inferColorways?: boolean;
}

export const RACK_GARMENTS: RackGarmentStatic[] = [
  {
    id: "music-heals",
    name: "Music Heals The Soul",
    blurb: "Hand-painted on a black acid wash. One of one, like everything on this rail.",
    href: "/shop",
    colorways: [
      {
        id: "black-acid",
        name: "Black Acid Wash",
        swatch: "#2b2b2e",
        front: "/rack/music-heals-front.webp",
        back: "/rack/music-heals-back.webp",
        match: { all: ["music", "heals"] },
      },
    ],
  },
  {
    id: "whoakemon-hoodie",
    name: "WHOAkémon Hoodie",
    blurb: "Heavyweight black pullover. Small ball on the chest, the whole logo across the back.",
    href: "/shop",
    colorways: [
      {
        id: "black",
        name: "Black",
        swatch: "#17171a",
        front: "/rack/whoakemon-hoodie-front.webp",
        back: "/rack/whoakemon-hoodie-back.webp",
        match: { all: ["whoakemon", "hoodie"] },
      },
    ],
  },
  {
    id: "whoakemon-tee",
    name: "WHOAkémon Tee",
    blurb: "The one from the game. Black cotton, or a grey mineral wash that never comes out the same twice.",
    href: "/shop",
    colorways: [
      {
        id: "black",
        name: "Black",
        swatch: "#17171a",
        front: "/rack/whoakemon-tee-black-front.webp",
        back: "/rack/whoakemon-tee-black-back.webp",
        match: { all: ["whoakemon"], none: ["acid", "hoodie"] },
      },
      {
        id: "acid-wash",
        name: "Acid Wash",
        swatch: "#8b8f98",
        front: "/rack/whoakemon-tee-acid-front.webp",
        back: "/rack/whoakemon-tee-acid-back.webp",
        match: { all: ["whoakemon", "acid"] },
      },
    ],
  },
  {
    id: "support-local-art",
    name: "$UPPORT LOCAL ART Tee",
    blurb: "Hand-painted on burgundy. The back is bleached end to end under the WHOA repeat.",
    // The real product page, not /shop. The others fall back to the
    // shop index because their slugs were never confirmed; this one
    // came with its URL, so a Square outage costs the price and not
    // the destination.
    href: "/shop/upport-local-art-tee",
    // The shop sells this one in colours as well as sizes, and the
    // colour names are not all in the swatch table. See the note on
    // the field: this is the garment it was added for.
    inferColorways: true,
    colorways: [
      {
        id: "burgundy",
        name: "Burgundy",
        swatch: "#7c1f3d",
        front: "/rack/support-local-art-front.webp",
        back: "/rack/support-local-art-back.webp",
        // "upport", not "support". The print reads $UPPORT, the
        // normaliser drops the dollar sign, and the shop's own slug
        // is upport-local-art-tee. As a substring it still matches a
        // product named "Support Local Art", so this works whichever
        // way the register spells it.
        match: { all: ["upport", "local", "art"] },
      },
    ],
  },
];
