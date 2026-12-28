import "server-only";

import { randomUUID } from "crypto";

import { ensureMediaBucket, MEDIA_BUCKET, MediaError, prepareImage } from "@/lib/media";
import { getSupabase } from "@/lib/supabase";

/**
 * Photos for a product in our own catalogue.
 *
 * WHY NOT uploadMedia. That function files everything under an
 * account's own folder and indexes it in `account_media`, which is
 * right for an artist's work in progress and wrong for a shop product:
 * a staff member's personal media library would fill up with product
 * shots belonging to the shop, and a photo would disappear from the
 * catalogue if that person's media were ever tidied up. A product's
 * photos belong to the product.
 *
 * Same bucket, same validation, same HEIC conversion: prepareImage is
 * shared, so an upload here goes through exactly the checks every other
 * upload does rather than a second, laxer copy of them.
 *
 * Photos imported from Square keep their Square CDN URLs and are not
 * touched. Those keep working while the account is open, and replacing
 * them is a job for the editor one product at a time rather than a
 * migration.
 */

/** Everything the editor stores lives under this prefix. */
const PRODUCT_PREFIX = "products";

export async function uploadProductPhoto(productId: string, file: File): Promise<string> {
  const { buffer, contentType, extension } = await prepareImage(file);
  await ensureMediaBucket();

  const supabase = getSupabase();
  // The product id is minted by us and matches /^[A-Z0-9]{20,32}$/, so
  // it cannot contain a slash or a dot segment. Checked anyway: this
  // string becomes a storage path, and a path built from an id that
  // turned out to be user-supplied is how a bucket gets written
  // somewhere it should not be.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(productId)) {
    throw new MediaError("That product id cannot have photos stored against it.");
  }

  const path = `${PRODUCT_PREFIX}/${productId}/${randomUUID()}.${extension}`;
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, buffer, { contentType, upsert: false });
  if (error) throw new MediaError(`Upload failed: ${error.message}`);

  return supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Remove a photo this editor stored.
 *
 * DELIBERATELY NARROW. It deletes only files under the products prefix
 * of our own bucket, and silently does nothing for anything else. A
 * photo that came from Square's CDN is dropped from the product's list
 * and left where it is: it is not ours to delete, the same URL may be
 * on a Square item somebody is still selling from, and a delete that
 * reaches outside what it was built for is the kind that takes a
 * profile picture with it.
 *
 * Returns whether a file was actually removed, so a caller can tell
 * "unlinked" from "deleted" without guessing.
 */
export async function deleteProductPhoto(url: string): Promise<boolean> {
  const path = storagePathOf(url);
  if (!path) return false;

  const { error } = await getSupabase().storage.from(MEDIA_BUCKET).remove([path]);
  if (error) {
    // Not fatal: the photo is already off the product, which is what
    // the person asked for. A file left in the bucket is wasted space,
    // not a broken shop.
    console.error(`Couldn't delete ${path} from storage:`, error.message);
    return false;
  }
  return true;
}

/**
 * The path inside our bucket that a public URL points at, if it points
 * at one of ours at all.
 *
 * Supabase public URLs look like
 * https://<ref>.supabase.co/storage/v1/object/public/<bucket>/<path>.
 * Parsed rather than pattern-matched so that a URL for a different
 * bucket, a different project or a different host cannot be mistaken
 * for one of ours.
 */
export function storagePathOf(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const marker = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
  const at = parsed.pathname.indexOf(marker);
  if (at === -1) return null;

  const path = decodeURIComponent(parsed.pathname.slice(at + marker.length));
  // Only the editor's own folder, and nothing climbing out of it.
  if (!path.startsWith(`${PRODUCT_PREFIX}/`) || path.includes("..")) return null;
  return path;
}
