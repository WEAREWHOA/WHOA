/**
 * Photos, made ready in the browser before they are ever sent.
 *
 * WHY THIS RUNS CLIENT-SIDE, which is the first question anyone will
 * have. Two reasons, and both are hard limits rather than preferences:
 *
 *   There is no `sharp` in this project, so there is nothing on the
 *   server that can decode and resample a JPEG.
 *
 *   A Server Action body is capped at 4.5MB (see next.config.ts, and
 *   Vercel's own function limit behind it). Three photos off a modern
 *   phone are 15-30MB between them. Sent untouched they do not arrive
 *   at all, and the failure looks like the form silently doing nothing.
 *
 * So the work happens here: decode, crop to the shop's 4:5, scale down
 * to a sane long edge, and compress until it fits. What reaches
 * uploadMedia is already small enough for the bucket's own limit.
 *
 * ANY SIZE, ANY SHAPE. A square render, a phone panorama and a
 * portrait photograph all come out as the same 4:5 the shop lays out
 * on. Nothing is refused for being small: that used to be a hard stop
 * and it was the wrong call, because "this photo is a bit soft" is a
 * judgement for a person looking at it, not a rule the uploader should
 * enforce on somebody holding the only picture they have.
 *
 * WHAT IS DELIBERATELY NOT DONE: nothing is ever scaled UP. A photo
 * that arrives at 900px stays 900px of real detail, cropped. Stretching
 * it to 1500 would be the same photo with more pixels and no more
 * detail, and would hide from the reviewer that it was ever small.
 * The original's size is reported instead, and the checks note it.
 */

import { MIN_PHOTO_LONG_EDGE, PHOTO_ASPECT } from "@/lib/artProductTypes";

/**
 * What the cropped file is stored at. Comfortably above what the
 * biggest card on the site renders at even on a 2x screen, and small
 * enough that three of them clear the Server Action cap together.
 */
const TARGET_LONG_EDGE = 1600;

/**
 * Per-file ceiling. MAX_MEDIA_BYTES in lib/media.ts is 4MB per file,
 * but the whole submission travels in ONE Server Action body with a
 * 4.5MB cap, so a per-file budget is what actually matters: eight
 * photos at this size still fit with room for the rest of the form.
 */
const MAX_BYTES = 420 * 1024;

/** Tried in order until one comes in under MAX_BYTES. */
const QUALITY_LADDER = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46] as const;

export interface PreparedPhoto {
  /** Cropped, scaled, compressed, ready to put in a FormData. */
  file: File;
  /** For the thumbnail in the wizard. Revoke it when done. */
  previewUrl: string;
  /** The ORIGINAL's long edge, which is what the resolution check judges. */
  sourceLongEdge: number;
  width: number;
  height: number;
  bytes: number;
}

/** Below this the wizard says so, but still takes the photo. */
export function isLowResolution(longEdge: number): boolean {
  return longEdge > 0 && longEdge < MIN_PHOTO_LONG_EDGE;
}

async function decode(file: File): Promise<ImageBitmap> {
  // createImageBitmap handles orientation from EXIF, which matters:
  // without it every photo taken in portrait on a phone arrives on its
  // side, and the crop then takes the wrong part of it.
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Safari has been slow to support the options bag. A bitmap the
    // wrong way up is far better than a failed upload.
    return await createImageBitmap(file);
  }
}

/**
 * The biggest 4:5 rectangle that fits, centred.
 *
 * Centred rather than smart-cropped on purpose. A product shot has its
 * subject in the middle, and a clever crop that is wrong once is worse
 * than a dumb crop that is predictable every time: the artist can see
 * the result in the wizard and reshoot if they do not like it.
 */
function cropBox(w: number, h: number) {
  const target = PHOTO_ASPECT.w / PHOTO_ASPECT.h;
  const current = w / h;
  if (current > target) {
    const cw = Math.round(h * target);
    return { sx: Math.round((w - cw) / 2), sy: 0, sw: cw, sh: h };
  }
  const ch = Math.round(w / target);
  return { sx: 0, sy: Math.round((h - ch) / 2), sw: w, sh: ch };
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
}

/**
 * One photo, ready to upload.
 *
 * TAKES ANY SIZE AND ANY SHAPE. It used to refuse anything under
 * MIN_PHOTO_LONG_EDGE outright, which turned a judgement call into a
 * locked door: an artist with a 1024px render of their own work could
 * not list it at all, however good it looked. The resolution still
 * matters and is still reported, but it is now a note on the listing
 * (see the resolution check in lib/artProductChecks.ts) rather than a
 * refusal at the gate. A human decides whether a small photo is good
 * enough to sell from.
 *
 * `sourceLongEdge` is the original's, measured before the crop, so
 * that check has something true to judge.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const bitmap = await decode(file);
  const sourceLongEdge = Math.max(bitmap.width, bitmap.height);

  const { sx, sy, sw, sh } = cropBox(bitmap.width, bitmap.height);

  // Never bigger than the crop actually contains: scaling 4:5 out of a
  // small original up to TARGET_LONG_EDGE is the upscale this file
  // refuses to do.
  const scale = Math.min(1, TARGET_LONG_EDGE / sh);
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close?.();
    throw new Error("This browser would not give us a canvas to resize the photo on.");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
  bitmap.close?.();

  let blob: Blob | null = null;
  for (const quality of QUALITY_LADDER) {
    blob = await canvasToBlob(canvas, quality);
    if (blob && blob.size <= MAX_BYTES) break;
  }
  if (!blob) throw new Error("The photo could not be converted. Try a JPEG or PNG.");

  const name = file.name.replace(/\.[^.]+$/, "") || "photo";
  const prepared = new File([blob], `${name}.webp`, { type: "image/webp" });

  return {
    file: prepared,
    previewUrl: URL.createObjectURL(prepared),
    sourceLongEdge,
    width: outW,
    height: outH,
    bytes: prepared.size,
  };
}

/**
 * A whole selection at once, keeping the good ones.
 *
 * `rejected` now only ever holds files that genuinely are not images,
 * or that this browser could not decode. Being small is no longer a
 * rejection: one unreadable file should not throw away the others, and
 * nothing else gets turned away.
 */
export async function preparePhotos(
  files: File[],
): Promise<{ photos: PreparedPhoto[]; rejected: { name: string; reason: string }[] }> {
  const photos: PreparedPhoto[] = [];
  const rejected: { name: string; reason: string }[] = [];

  for (const file of files) {
    try {
      photos.push(await preparePhoto(file));
    } catch (err) {
      rejected.push({
        name: file.name,
        reason: err instanceof Error ? err.message : "That file could not be read as an image.",
      });
    }
  }

  return { photos, rejected };
}

export { MAX_BYTES as MAX_PREPARED_PHOTO_BYTES, TARGET_LONG_EDGE };
