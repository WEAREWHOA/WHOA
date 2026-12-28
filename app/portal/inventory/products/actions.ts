"use server";

import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";

import { SQUARE_CATALOG_TAG } from "@/lib/catalog";
import { MediaError } from "@/lib/media";
import { requirePortalTab } from "@/lib/portalAccess";
import { deleteProductPhoto, uploadProductPhoto } from "@/lib/productPhotos";
import { readProductForm, str } from "@/lib/productForm";
import {
  createCategory,
  getProductForEditing,
  ProductSaveError,
  removeVariations,
  saveProduct,
} from "@/lib/productStore";
import { pushProductToSquare } from "@/lib/squareCatalogPush";
import { squareCatalogPushOn } from "@/lib/shopSettings";
import { getSquareLocationId } from "@/lib/square";

/**
 * Saving a product from the portal.
 *
 * ONE ACTION, AND IT REDIRECTS. Same shape as every other write in this
 * portal: the form posts, the action redirects back with a flag in the
 * query string, and the page renders the banner. That is what makes the
 * form work with no JavaScript at all, which matters more here than
 * elsewhere because this is the screen somebody will be using on a
 * phone in a stockroom.
 *
 * THE CACHE TAG IS NOT OPTIONAL. lib/catalog.ts caches the shop listing
 * for a minute, and without revalidating it a price changed here would
 * take up to a minute to appear, which reads as "it did not save" and
 * gets changed twice.
 */

/** Everything a photo upload can be told, on its way back. */
type Outcome = { ok: true } | { ok: false; error: string };

export async function saveProductAction(formData: FormData): Promise<void> {
  await requirePortalTab("inventory");

  const product = readProductForm(formData);
  const id = product.id;

  let target: string;
  try {
    const saved = await saveProduct(product, getSquareLocationId());
    revalidateTag(SQUARE_CATALOG_TAG, "max");

    // ── OUT TO SQUARE, SO THE TILL KNOWS IT EXISTS ───────────────
    //
    // One way, never read back, and only while a Square Terminal is
    // still on the shop floor: it cannot ring up something it has
    // never heard of, so a product made here would be invisible at
    // the counter without this. Switched off from the inventory tab
    // when the register is ours, after which nothing here runs.
    //
    // Deliberately after the save and deliberately unable to fail it.
    // The product is ours and is saved; Square hearing about it is a
    // convenience for the shop floor, and losing somebody's edit
    // because an API was having a bad minute would be the tail
    // wagging the dog. The next save pushes again.
    let pushNote = "";
    if (await squareCatalogPushOn()) {
      const stored = await getProductForEditing(saved.id, getSquareLocationId());
      const result = stored
        ? await pushProductToSquare(stored)
        : {
            pushed: false,
            skipped: false,
            problem: "Saved, but could not be read back to send to Square.",
          };
      // A skip is not a failure. See PushResult.
      if (!result.pushed && !result.skipped && result.problem) {
        console.error(`Product ${saved.id} saved but not pushed to Square:`, result.problem);
        pushNote = `&squareProblem=${encodeURIComponent(result.problem)}`;
      }
    }

    target = `/portal/inventory/products/${saved.id}?productSaved=1${saved.created ? "&created=1" : ""}${pushNote}`;
  } catch (err) {
    console.error("Couldn't save the product:", err);
    const message =
      err instanceof ProductSaveError
        ? [err.message, err.advice].filter(Boolean).join(" ")
        : "Something went wrong saving that. Nothing was changed.";
    // Back to where they were, with the reason. A new product has no id
    // to go back to, so it returns to the blank form.
    target = id
      ? `/portal/inventory/products/${id}?productError=${encodeURIComponent(message)}`
      : `/portal/inventory/products/new?productError=${encodeURIComponent(message)}`;
  }

  redirect(target);
}

/**
 * Take a variation off a product.
 *
 * Its own action, and its own button, because saving cannot tell "I
 * deleted this" from "the form did not send it", and a variation is
 * what every cart line, order line, label and stock row is keyed on.
 * See removeVariations.
 */
export async function removeVariationAction(formData: FormData): Promise<void> {
  await requirePortalTab("inventory");

  const productId = str(formData, "productId");
  const variationId = str(formData, "variationId");
  if (!productId || !variationId) redirect("/portal/inventory/products");

  try {
    await removeVariations(productId, [variationId]);
    revalidateTag(SQUARE_CATALOG_TAG, "max");
  } catch (err) {
    console.error("Couldn't remove that variation:", err);
    redirect(
      `/portal/inventory/products/${productId}?productError=${encodeURIComponent(
        "Couldn't remove that option. Nothing was changed.",
      )}`,
    );
  }

  redirect(`/portal/inventory/products/${productId}?variationRemoved=1`);
}

export async function createCategoryAction(formData: FormData): Promise<void> {
  await requirePortalTab("inventory");

  const back = str(formData, "back") || "/portal/inventory/products";
  try {
    await createCategory(str(formData, "categoryName"), str(formData, "parentId") || null);
  } catch (err) {
    console.error("Couldn't create that category:", err);
    const message =
      err instanceof ProductSaveError ? err.message : "Couldn't create that category.";
    redirect(`${back}?productError=${encodeURIComponent(message)}`);
  }
  redirect(`${back}?categoryCreated=1`);
}

/**
 * One photo, uploaded without leaving the page.
 *
 * Returns rather than redirects, because the form it belongs to is
 * half-filled in and a redirect would throw that away. The client
 * component calls this, gets a URL back and adds a hidden input.
 *
 * THE ID COMES FROM THE PAGE. A photo on a product that has never been
 * saved still has to be stored somewhere, so the page mints the id up
 * front and both the form's hidden field and these uploads use it. The
 * alternative, minting here on the first upload and reporting it back,
 * meant two places could disagree about a product's id, and the one
 * that lost would file photos against a product nobody would ever load.
 */
export async function uploadProductPhotoAction(
  formData: FormData,
): Promise<Outcome & { url?: string }> {
  await requirePortalTab("inventory");

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choose a photo first." };
  }

  const productId = str(formData, "productId");
  if (!productId) return { ok: false, error: "Reload the page and try that photo again." };

  try {
    const url = await uploadProductPhoto(productId, file);
    return { ok: true, url };
  } catch (err) {
    console.error("Couldn't upload that product photo:", err);
    return {
      ok: false,
      // MediaError messages are already written for the person reading
      // them ("that file is 7.8MB, the limit is 4MB"), so they pass
      // through rather than being flattened into "something went wrong".
      error: err instanceof MediaError ? err.message : "Couldn't upload that photo. Try again.",
    };
  }
}

/**
 * Drop a photo from a product.
 *
 * Deletes the file only when it is one of ours; a Square CDN photo is
 * unlinked and left alone. See deleteProductPhoto.
 */
export async function deleteProductPhotoAction(formData: FormData): Promise<Outcome> {
  await requirePortalTab("inventory");

  const url = str(formData, "url");
  if (!url) return { ok: false, error: "Nothing to remove." };

  try {
    await deleteProductPhoto(url);
    return { ok: true };
  } catch (err) {
    console.error("Couldn't delete that product photo:", err);
    return { ok: false, error: "Couldn't remove that photo. Try again." };
  }
}
