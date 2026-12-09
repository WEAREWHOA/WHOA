/**
 * Making a photo fit, without telling anybody to go and resize it.
 *
 * WHY THIS EXISTS. Uploads used to be refused above 4MB, with a message
 * explaining the limit and suggesting a screenshot. The limit was real
 * (see MAX_MEDIA_BYTES) but it was the platform's problem being handed
 * to whoever was holding the flyer, and a flyer off a phone or out of
 * Canva clears 4MB routinely. The work is small and the browser can do
 * it, so the browser does it.
 *
 * WHY IT IS NOT lib/imageCrop.ts. That one crops to the shop's 4:5,
 * which is right for a product in a grid and wrong for a flyer: posters
 * are tall, square, wide and occasionally panoramic, and cropping one to
 * fit a column would cut the date off the bottom. Nothing here changes
 * the shape of the picture. It only makes it smaller.
 *
 * WHAT IT LEAVES ALONE, each for a reason:
 *
 *   A GIF. Canvas has one frame and an animated GIF has many, so
 *   re-encoding one is how you silently turn an animation into a still.
 *
 *   Anything already inside the budget. A 300KB PNG re-encoded as WebP
 *   would be smaller, but it would also be lossy for no reason.
 *
 *   A file the browser cannot decode, which in practice means HEIC
 *   outside Safari. Those go up as they are and the server converts them
 *   (see heifToJpeg in lib/media.ts), which is the path they have always
 *   taken.
 *
 * So this never fails an upload. The worst case is that it hands back
 * exactly what it was given.
 */

/**
 * Longest edge of what gets stored.
 *
 * A flyer is shown at most full-width on a phone at 3x, and on the
 * events page inside a card. 2000px is generous for both and still
 * compresses to a few hundred KB.
 */
export const SHRINK_LONG_EDGE = 2000;

/** Tried in order until one lands inside the budget. */
const QUALITY_LADDER = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38] as const;

/**
 * How far it will scale down before giving up on quality alone.
 *
 * A photograph of a poster taken in a dark room is noisy enough that
 * even quality 0.38 can miss a tight budget, and at that point fewer
 * pixels beat fewer bits: halving the edge quarters the data and looks
 * better than a heavily quantised full-size image.
 */
const MIN_LONG_EDGE = 900;

export interface ShrunkImage {
  file: File;
  /** False when the original was handed straight back, and why. */
  changed: boolean;
  reason?: "already-small" | "animated" | "undecodable" | "no-canvas";
  originalBytes: number;
  bytes: number;
  width?: number;
  height?: number;
}

function untouched(file: File, reason: ShrunkImage["reason"]): ShrunkImage {
  return { file, changed: false, reason, originalBytes: file.size, bytes: file.size };
}

function looksAnimated(file: File): boolean {
  // A static GIF would be safe to re-encode and an animated one would
  // not, and telling them apart means parsing the frame blocks. They
  // are rare as flyers and small, so both are left alone.
  return file.type === "image/gif" || /\.gif$/i.test(file.name);
}

async function decode(file: File): Promise<ImageBitmap | null> {
  try {
    // from-image so a portrait photo off a phone is not stored on its
    // side: EXIF orientation is metadata the canvas would otherwise
    // throw away.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    try {
      return await createImageBitmap(file);
    } catch {
      return null;
    }
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function draw(bitmap: ImageBitmap, w: number, h: number): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas;
}

/**
 * One image, small enough to send, the same shape it arrived.
 *
 * Never throws: an image it cannot handle comes back as it was, flagged
 * with the reason, and the caller sends the original.
 */
export async function shrinkImage(
  file: File,
  { maxBytes, maxLongEdge = SHRINK_LONG_EDGE }: { maxBytes: number; maxLongEdge?: number },
): Promise<ShrunkImage> {
  if (looksAnimated(file)) return untouched(file, "animated");

  const bitmap = await decode(file);
  if (!bitmap) return untouched(file, "undecodable");

  const longEdge = Math.max(bitmap.width, bitmap.height);

  // Small enough and not oversized: leave it exactly as it is. Being
  // lossy for nothing is worse than a slightly larger upload.
  if (file.size <= maxBytes && longEdge <= maxLongEdge) {
    bitmap.close?.();
    return untouched(file, "already-small");
  }

  // Never enlarged. Scaling a 600px flyer up to 2000 adds pixels and no
  // detail, and makes the file bigger in the process.
  let scale = Math.min(1, maxLongEdge / longEdge);
  const type = "image/webp";

  for (;;) {
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = draw(bitmap, w, h);
    if (!canvas) {
      bitmap.close?.();
      return untouched(file, "no-canvas");
    }

    for (const quality of QUALITY_LADDER) {
      const blob = await toBlob(canvas, type, quality);
      if (blob && blob.size <= maxBytes) {
        bitmap.close?.();
        const base = file.name.replace(/\.[^.]+$/, "") || "image";
        return {
          file: new File([blob], `${base}.webp`, { type }),
          changed: true,
          originalBytes: file.size,
          bytes: blob.size,
          width: w,
          height: h,
        };
      }
    }

    // Quality alone was not enough. Drop the resolution and try again.
    const nextEdge = Math.round(Math.max(w, h) * 0.75);
    if (nextEdge < MIN_LONG_EDGE) {
      // As small as this is willing to go. Send whichever of the two is
      // actually smaller rather than insisting on our own version.
      const blob = await toBlob(canvas, type, QUALITY_LADDER[QUALITY_LADDER.length - 1]);
      bitmap.close?.();
      if (blob && blob.size < file.size) {
        const base = file.name.replace(/\.[^.]+$/, "") || "image";
        return {
          file: new File([blob], `${base}.webp`, { type }),
          changed: true,
          originalBytes: file.size,
          bytes: blob.size,
          width: w,
          height: h,
        };
      }
      return untouched(file, "already-small");
    }
    scale = nextEdge / longEdge;
  }
}

/**
 * A whole selection, sized so the batch fits in one request.
 *
 * The batch budget is the thing that actually binds: every file in a
 * multi-select travels in ONE Server Action body, so ten photos of 1MB
 * fail together however reasonable each one looks on its own. Each file
 * gets an equal share, capped so a single upload is not needlessly
 * degraded just because it is alone.
 *
 * Files this cannot compress (HEIC, GIF) are weighed at their real size
 * first, and what is left is divided between the rest, so one 3MB HEIC
 * makes its companions smaller rather than bursting the request.
 */
export async function shrinkBatch(
  files: File[],
  { batchBytes, perFileCap }: { batchBytes: number; perFileCap: number },
): Promise<ShrunkImage[]> {
  if (files.length === 0) return [];

  // What we cannot touch is spent before anything is divided up.
  const fixed = files.filter((f) => looksAnimated(f));
  const fixedBytes = fixed.reduce((sum, f) => sum + f.size, 0);
  const shrinkable = files.length - fixed.length;
  const share = shrinkable > 0 ? Math.max(0, batchBytes - fixedBytes) / shrinkable : 0;
  const budget = Math.max(120 * 1024, Math.min(perFileCap, share));

  const out: ShrunkImage[] = [];
  for (const file of files) {
    out.push(await shrinkImage(file, { maxBytes: budget }));
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}
