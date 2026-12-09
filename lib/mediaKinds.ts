import type { AccountPermissions } from "./types";

/**
 * The half of lib/media.ts that a browser is allowed to see.
 *
 * Split out because the other half cannot cross that line: media.ts
 * opens with `import { randomUUID } from "crypto"` and pulls in
 * heic-convert, both of which are Node. A client component asking it
 * for nothing more than a label and an accept string was dragging an
 * image codec along behind the import.
 *
 * Next's tree-shaking was dropping the codec, so nothing shipped that
 * should not have; this is about the dependency being wrong rather
 * than about bytes. lib/media.ts re-exports everything here, so every
 * existing import of it keeps working and only client components need
 * to know this file exists.
 */

/**
 * The backstop, not the rule.
 *
 * Sized from the platform rather than picked: Vercel caps a serverless
 * function's request body at 4.5MB and next.config.ts asks for exactly
 * that, so 4MB leaves room for the multipart overhead. Raising it would
 * only move the rejection from our code to the platform's, where it
 * arrives as an unexplained failure.
 *
 * NOBODY SHOULD EVER SEE THIS. It used to be the limit people were told
 * about and asked to work around, which was the platform's problem
 * handed to whoever was holding the flyer. Images are now shrunk in the
 * browser before they are sent (lib/imageShrink.ts), so anything
 * reaching here is already small. What still lands on this are the two
 * cases the browser cannot shrink: a HEIC, which heifToJpeg below
 * compresses on the way past, and an upload from something that is not
 * our own form.
 */
export const MAX_MEDIA_BYTES = 4 * 1024 * 1024;

/** A batch is one request, so the same ceiling applies to all of it. */
export const MAX_MEDIA_BATCH_BYTES = MAX_MEDIA_BYTES;

export const ALLOWED_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/**
 * What a HEIC arrives declared as. Separate from ALLOWED_MEDIA_TYPES
 * because these are accepted at the door and converted, never stored:
 * the bucket, and anything that draws one of these files, still only
 * deals in the four web formats above.
 */
export const HEIC_MEDIA_TYPES = ["image/heic", "image/heif", "image/heic-sequence"];

/**
 * What the file picker offers. The extensions are listed as well as the
 * types because iOS hands HEIC over with an empty type often enough
 * that a types-only accept list greys out the camera roll.
 */
export const UPLOAD_ACCEPT = [...ALLOWED_MEDIA_TYPES, ...HEIC_MEDIA_TYPES, ".heic", ".heif"].join(",");

/**
 * What a piece of media is for. The key is both the folder inside the
 * account's own space and the thing that decides who may add one: `permission`
 * names the tab it belongs to, and an account can only upload for a tab it
 * actually has unlocked. `null` means every logged-in account — everyone has
 * a profile and a Settings tab, whatever else they are.
 *
 * Every kind here also needs a case in tabForMediaKind, which is where
 * a redirect goes afterwards. Two did not have one and sent people to
 * Settings.
 */
export const MEDIA_KINDS = {
  profile: {
    label: "Profile photo",
    blurb: "Shown wherever you're featured on the site.",
    permission: null,
  },
  art: {
    label: "Art Collective media",
    blurb: "Work in progress, product shots, anything for your Art Collective profile.",
    permission: "art",
  },
  music: {
    label: "Music Collective media",
    blurb: "Press photos, cover art, flyers for your Music Collective profile.",
    permission: "music",
  },
  vendor: {
    label: "Vendor media",
    blurb: "Product and stall photos for your Artist/Vendor listings.",
    permission: "vendor",
  },
  ambassador: {
    label: "Ambassador media",
    blurb: "Photos and creative for promoting your link.",
    permission: "ambassador",
  },
  eventSales: {
    label: "Event sales media",
    blurb: "Shots from events you've worked — setups, booths, crowds.",
    permission: "eventSales",
  },
  event: {
    label: "Event flyers",
    blurb: "Flyers for events you create. Upload one and it appears in the picker above straight away.",
    permission: "eventsAdmin",
  },
  blog: {
    label: "Blog images",
    blurb: "Cover photos and anything used inside a post. Upload here, then paste the URL into the editor.",
    permission: "blog",
  },
} as const satisfies Record<
  string,
  { label: string; blurb: string; permission: keyof AccountPermissions | null }
>;

export type MediaKind = keyof typeof MEDIA_KINDS;

export const MEDIA_KIND_LIST = Object.keys(MEDIA_KINDS) as MediaKind[];

export function isMediaKind(value: string): value is MediaKind {
  return (MEDIA_KIND_LIST as string[]).includes(value);
}

/** Whether this account is allowed to upload media of this kind. */
export function canUploadKind(kind: MediaKind, permissions: AccountPermissions): boolean {
  const permission = MEDIA_KINDS[kind].permission;
  return permission === null || permissions[permission];
}

/** Every kind this account can actually use, in a stable order. */
export function allowedKinds(permissions: AccountPermissions): MediaKind[] {
  return MEDIA_KIND_LIST.filter((kind) => canUploadKind(kind, permissions));
}

export interface MediaItem {
  id: string;
  ambassadorCode: string;
  kind: MediaKind;
  storagePath: string;
  publicUrl: string;
  fileName: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  createdAt: string;
}
