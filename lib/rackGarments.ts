/**
 * The garments on the rail, as hanger shots.
 *
 * WHAT THESE FILES ARE, because it matters and is not obvious.
 *
 * Each one started as a real photograph of a real WHOA garment on a
 * real person, supplied by the shop. Those are the only pictures
 * that exist of these four pieces and a person wearing a t-shirt
 * cannot be cut out into a t-shirt on a hanger, so each was
 * re-photographed by an image model with the original as its
 * reference, then had its background removed. The garment, the
 * wash, the colour and the print are the real ones. The drape, the
 * hanger and the lighting are not: they are a rendering.
 *
 * SO: good enough for a rail that is a showcase. NOT a substitute
 * for a product photograph on a page somebody buys from, because
 * the thing that arrives in the post has to match the picture. The
 * day there are real hanger shots, drop them in public/rack/ under
 * these names and delete this comment, not the file.
 *
 * Each has a front and a back, because the back is where WHOA puts
 * the big print and the rail's FRONT/BACK toggle exists for exactly
 * that.
 */

export interface RackGarmentStatic {
  id: string;
  name: string;
  /** One line, under the garment when it is taken down. */
  blurb: string;
  /** Where "see availability" and "take it" go. */
  href: string;
  front: string;
  back: string;
}

export const RACK_GARMENTS: RackGarmentStatic[] = [
  {
    id: "music-heals",
    name: "Music Heals The Soul",
    blurb: "Hand-painted on a black acid wash. One of one, like everything on this rail.",
    href: "/shop",
    front: "/rack/music-heals-front.webp",
    back: "/rack/music-heals-back.webp",
  },
  {
    id: "whoakemon-hoodie",
    name: "WHOAkémon Hoodie",
    blurb: "Heavyweight black pullover. Small ball on the chest, the whole logo across the back.",
    href: "/shop",
    front: "/rack/whoakemon-hoodie-front.webp",
    back: "/rack/whoakemon-hoodie-back.webp",
  },
  {
    id: "whoakemon-tee-black",
    name: "WHOAkémon Tee",
    blurb: "Black cotton. The one from the game.",
    href: "/shop",
    front: "/rack/whoakemon-tee-black-front.webp",
    back: "/rack/whoakemon-tee-black-back.webp",
  },
  {
    id: "whoakemon-tee-acid",
    name: "WHOAkémon Tee, Acid Wash",
    blurb: "Grey mineral wash, so no two of them come out the same.",
    href: "/shop",
    front: "/rack/whoakemon-tee-acid-front.webp",
    back: "/rack/whoakemon-tee-acid-back.webp",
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
    front: "/rack/support-local-art-front.webp",
    back: "/rack/support-local-art-back.webp",
  },
];
