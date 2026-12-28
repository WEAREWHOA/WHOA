"use client";

import { useRef, useState, useTransition } from "react";

import {
  deleteProductPhotoAction,
  uploadProductPhotoAction,
} from "@/app/portal/inventory/products/actions";
import { preparePhoto } from "@/lib/imageCrop";
import { UPLOAD_ACCEPT } from "@/lib/mediaKinds";

/**
 * A product's photos, added and removed without leaving the form.
 *
 * WHY NOT A PLAIN FILE INPUT ON THE FORM. Because the form is long, and
 * a photo posted with it means every failed save loses the photos too,
 * and a save that carries four photographs is four megabytes through a
 * Server Action whose body limit is 4.5MB. Uploading each one as it is
 * chosen keeps the save small and fast and means a photo survives a
 * validation error elsewhere in the form.
 *
 * SHRUNK IN THE BROWSER FIRST, through the same pipeline the Art
 * Collective wizard uses (lib/imageCrop.ts). That pipeline exists
 * because a modern phone camera produces 8MB files and the platform
 * refuses them; it probes what the browser can actually encode rather
 * than assuming WebP, which is the bug that made every "compressed"
 * photo arrive as a multi-megabyte PNG.
 *
 * The order on screen is the order stored, and the first is the
 * thumbnail the shop, the feed and the social cards all use. So the
 * arrows are not a nicety: they are how somebody chooses the main
 * photo.
 */

interface Props {
  /**
   * The product's id, or the one the page minted for a product that
   * has not been saved yet.
   *
   * MINTED BY THE PAGE, not here and not by the upload action. Photos
   * are stored under the product's own folder before the product
   * exists, so something has to decide the id first; doing it on the
   * page means the form's hidden id field and these uploads cannot
   * disagree about what it is.
   */
  productId: string;
  initial: string[];
}

export default function ProductPhotos({ productId, initial }: Props) {
  const [urls, setUrls] = useState<string[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);
  const [, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  async function add(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);

    const chosen = [...files];
    setBusy((n) => n + chosen.length);

    // Each one on its own, rather than all at once: the Server Action
    // body limit applies per request, and one photo failing should not
    // take the others with it.
    //
    // No shared budget, for the same reason. The wizard divides one
    // submission's allowance between its photos because they travel
    // together; here each photo is its own request, so each gets the
    // full per-photo allowance and nobody's fourth photograph comes out
    // blurrier than their first.
    for (const file of chosen) {
      try {
        const prepared = await preparePhoto(file);
        const body = new FormData();
        body.set("photo", prepared.file);
        body.set("productId", productId);

        const result = await uploadProductPhotoAction(body);
        if (result.ok && result.url) {
          setUrls((held) => [...held, result.url!]);
        } else {
          setError(result.ok ? "That photo did not upload." : result.error);
        }
      } catch (err) {
        console.error("Couldn't prepare that photo:", err);
        setError("Couldn't read that photo. Try a JPG or a PNG.");
      } finally {
        setBusy((n) => n - 1);
      }
    }

    // So the same file can be chosen again after a failure.
    if (fileInput.current) fileInput.current.value = "";
  }

  function remove(url: string) {
    setUrls((held) => held.filter((u) => u !== url));
    // Fired and not waited on, deliberately: the photo is already off
    // the product as far as the person is concerned, and a file left
    // in the bucket is wasted space rather than a broken shop.
    startTransition(() => {
      const body = new FormData();
      body.set("url", url);
      void deleteProductPhotoAction(body);
    });
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= urls.length) return;
    setUrls((held) => {
      const next = [...held];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  return (
    <div>
      {urls.map((url) => (
        <input key={url} type="hidden" name="imageUrl" value={url} />
      ))}

      {urls.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {urls.map((url, i) => (
            <li key={url} className="rounded-lg border border-border p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={i === 0 ? "Main photo" : `Photo ${i + 1}`}
                className="aspect-square w-full rounded object-cover"
              />
              <div className="mt-2 flex items-center justify-between gap-1">
                <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
                  {i === 0 ? "Main" : i + 1}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => move(i, i - 1)}
                    disabled={i === 0}
                    aria-label={`Move photo ${i + 1} earlier`}
                    className="rounded border border-border px-2 py-1 text-xs disabled:opacity-40"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, i + 1)}
                    disabled={i === urls.length - 1}
                    aria-label={`Move photo ${i + 1} later`}
                    className="rounded border border-border px-2 py-1 text-xs disabled:opacity-40"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(url)}
                    aria-label={`Remove photo ${i + 1}`}
                    className="border-flame-1/40 text-flame-ink rounded border px-2 py-1 text-xs"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <label className="mt-3 inline-flex cursor-pointer items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          accept={UPLOAD_ACCEPT}
          multiple
          className="hidden"
          onChange={(e) => void add(e.target.files)}
        />
        <span className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase">
          {busy > 0 ? `Adding ${busy}…` : urls.length > 0 ? "Add more photos" : "Add photos"}
        </span>
      </label>

      <p className="mt-2 text-xs text-muted">
        Any size, any shape. They are shrunk in your browser before they are sent, so a photo
        straight off a phone is fine. The first one is the thumbnail everywhere else.
      </p>

      {error && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-2 rounded-lg border px-4 py-2 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
