/**
 * What a map pin can be, on its own so the public form can read it.
 *
 * Same split as lib/mediaKinds.ts and lib/artSizes.ts. The submission
 * form on /whoa-map wanted two labels out of lib/whoaMap.ts, which
 * reaches through lib/media.ts to a HEIC decoder, so a public page was
 * shipping libheif-js to every visitor who loaded it.
 *
 * lib/whoaMap.ts re-exports these, so existing imports are unaffected.
 */

export const PIN_KINDS = ["sticker", "apparel"] as const;

export type PinKind = (typeof PIN_KINDS)[number];

export const PIN_KIND_LABELS: Record<PinKind, string> = {
  sticker: "STICKER",
  apparel: "APPAREL",
};

export type PinStatus = "pending" | "approved" | "rejected";

/** How a pin got its position, for the screen that reviews it. */
export type LocatedBy = "pin" | "device" | "geocode";

export interface MapPin {
  id: string;
  kind: PinKind;
  city: string;
  region: string | null;
  country: string;
  latitude: number | null;
  longitude: number | null;
  uploadedBy: string;
  photoUrl: string;
  status: PinStatus;
  submittedAt: string;
  /** How it got its position, for the screen that reviews it. */
  locatedBy: LocatedBy | null;
}

/** What the pin's label reads, with the parts we actually have. */
export function placeLabel(pin: Pick<MapPin, "city" | "region" | "country">): string {
  return [pin.city, pin.region, pin.country].filter(Boolean).join(", ");
}

export function isPinKind(value: string): value is PinKind {
  return (PIN_KINDS as readonly string[]).includes(value);
}
