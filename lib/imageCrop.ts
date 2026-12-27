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
 *
 * ─────────────────────────────────────────────────────────────────
 * THE BUG THIS FILE WAS REWRITTEN FOR, because it is the kind that
 * hides for months and the next person deserves to know:
 *
 *   canvas.toBlob(cb, "image/webp", quality)
 *
 * does NOT fail when the browser cannot encode WebP. Per the spec it
 * silently produces a PNG instead, and PNG ignores the quality
 * argument completely. So on Safari before 16.4 every rung of the
 * quality ladder produced the same multi-megabyte PNG, the loop ran
 * all six times for nothing, and the result was labelled .webp while
 * actually being a PNG. Three photos came to 7.8MB, the Server Action
 * body cap is 4.5MB, and the submission was rejected before any of
 * our code ran.
 *
 * The fix is to ask the browser what it actually produced rather than
 * what it was asked for. See pickFormat below.
 * ─────────────────────────────────────────────────────────────────
 */

import { MIN_PHOTO_LONG_EDGE, PHOTO_ASPECT } from "@/lib/artProductTypes";

/**
 * What the cropped file is stored at. Comfortably above what the
 * biggest card on the site renders at even on a 2x screen, and small
 * enough that several clear the Server Action cap together.
 */
const TARGET_LONG_EDGE = 1600;

/**
 * Steps down, when quality alone will not get a photo inside budget.
 *
 * Tried in order after the quality search has gone as low as it is
 * willing to. Dropping pixels beats crushing quality: a 1280px photo
 * that still looks like a photograph is worth more to a buyer than a
 * 1600px one covered in compression artefacts.
 */
const SIZE_LADDER = [1600, 1360, 1150, 980] as const;

/**
 * How much of the request the photos may use, between them.
 *
 * The cap is 4.5MB. The rest of the form is a few KB of text, and
 * multipart boundaries and part headers add 10-20KB per file, so 3.4MB
 * of image data leaves an honest margin and matches the guard the
 * wizard checks before sending.
 */
const TOTAL_PHOTO_BUDGET = 3.4 * 1024 * 1024;

/**
 * The most and least one photo may have.
 *
 * AS GOOD AS THE BUDGET ALLOWS, which is the whole point of budgeting
 * by count rather than using one flat number. A three-photo listing
 * gets about 1.1MB a photo and looks it; an eight-photo one gets about
 * 425KB each, which at 1600px is still a clean image. The old code
 * used 420KB for everybody, so the common case paid for the rare one.
 */
const MAX_PER_PHOTO = 1.1 * 1024 * 1024;
const MIN_PER_PHOTO = 240 * 1024;

/**
 * Where the quality search starts, and how low it will go.
 *
 * 0.85 is the quality every photo gets unless its budget forces
 * worse, and in practice almost nothing does: a detailed 1280x1600
 * photograph lands around 220KB at this setting in WebP, against a
 * budget of 435KB even when eight are being sent. So the usual case
 * is ONE encode, which is both the smallest file and the fastest
 * path.
 *
 * THE BUDGET IS A CEILING, NOT A TARGET. An earlier draft of this
 * noticed the spare room and encoded a second time at a higher
 * quality to use it up. That is backwards twice over: it makes the
 * file bigger for a difference nobody can see, and it doubles the
 * time the artist waits. If a photo compresses well, it stays small.
 *
 * When a photo genuinely will not fit, the first encode measures how
 * compressible it is and the next aims straight at the budget from
 * that measurement, rather than stepping blindly down a ladder that
 * spends the same six encodes on a white mug as on a dense collage.
 */
const FIRST_QUALITY = 0.85;
const MIN_QUALITY = 0.45;
const MAX_ATTEMPTS = 4;

export interface PreparedPhoto {
  /** Cropped, scaled, compressed, ready to put in a FormData. */
  file: File;
  /**
   * The file the artist picked.
   *
   * Kept so the photo can be re-fitted later without asking for it
   * again: adding a seventh photo shrinks everybody's budget, and
   * re-compressing an already-compressed file would stack one lot of
   * artefacts on another.
   */
  source: File;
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

/**
 * What this browser can actually encode.
 *
 * ASKED, NOT ASSUMED. toBlob answers a type it does not support by
 * quietly giving back a PNG, so the only honest test is to encode
 * something tiny and look at what comes out. WebP is preferred where
 * it exists, because it is roughly 25-30% smaller than JPEG at the
 * same visual quality, which is 25-30% more detail inside the same
 * budget. JPEG is the fallback and is universally supported; PNG is
 * never a destination here, only the thing we are avoiding.
 *
 * Probed once per page, because the answer cannot change.
 */
let formatProbe: Promise<"image/webp" | "image/jpeg"> | null = null;

function pickFormat(): Promise<"image/webp" | "image/jpeg"> {
  formatProbe ??= (async () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.8),
      );
      return blob?.type === "image/webp" ? "image/webp" : "image/jpeg";
    } catch {
      return "image/jpeg";
    }
  })();
  return formatProbe;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Draw the crop at a given long edge. Never upscales. */
function draw(bitmap: ImageBitmap, longEdge: number): HTMLCanvasElement {
  const { sx, sy, sw, sh } = cropBox(bitmap.width, bitmap.height);
  const scale = Math.min(1, longEdge / sh);
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser would not give us a canvas to resize the photo on.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
  return canvas;
}

/**
 * The smallest good-looking encode of this canvas that fits.
 *
 * Takes the first encode when it fits, which it nearly always does.
 * Only a photo that is over budget costs more than one encode, and
 * then it measures rather than guesses: size scales roughly with
 * quality over this range, so the next attempt aims straight at the
 * budget from the ratio it just observed, damped so one unusual photo
 * cannot send the quality to the floor in a single step.
 *
 * Returns the best it managed even when nothing fits, because the
 * caller may still want it: dropping the dimensions is the next move,
 * and refusing the photo outright never is.
 */
async function encodeWithin(
  canvas: HTMLCanvasElement,
  type: string,
  budget: number,
): Promise<Blob | null> {
  let quality = FIRST_QUALITY;
  let best: Blob | null = null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const blob = await encode(canvas, type, quality);
    if (!blob) break;
    // Smaller is better, as long as it fits: a file under budget is
    // already at a quality nobody will question.
    if (!best || (blob.size <= budget && (best.size > budget || blob.size < best.size))) {
      best = blob;
    }
    if (blob.size <= budget) return best;

    const aim = quality * Math.sqrt(budget / blob.size);
    const next = Math.max(MIN_QUALITY, Math.min(quality - 0.04, aim));
    if (next >= quality - 0.005) break;
    quality = next;
  }

  return best;
}

const EXTENSION: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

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
export async function preparePhoto(file: File, budget = MAX_PER_PHOTO): Promise<PreparedPhoto> {
  const type = await pickFormat();
  const bitmap = await decode(file);
  const sourceLongEdge = Math.max(bitmap.width, bitmap.height);

  let blob: Blob | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    for (const longEdge of SIZE_LADDER) {
      canvas = draw(bitmap, longEdge);
      blob = await encodeWithin(canvas, type, budget);
      if (blob && blob.size <= budget) break;
      // Already at the source's own size: there are no pixels left to
      // drop, so this is as small as this photo gets.
      if (canvas.height >= bitmap.height) break;
    }
  } finally {
    bitmap.close?.();
  }

  if (!blob || !canvas) throw new Error("The photo could not be converted. Try a JPEG or PNG.");

  // LABELLED AS WHAT IT IS, not as what was asked for. The old code
  // hardcoded .webp and image/webp regardless, so a browser that fell
  // back to PNG uploaded a PNG under a WebP name and content type.
  const actual = blob.type || type;
  const name = file.name.replace(/\.[^.]+$/, "") || "photo";
  const prepared = new File([blob], `${name}.${EXTENSION[actual] ?? "jpg"}`, { type: actual });

  return {
    file: prepared,
    source: file,
    previewUrl: URL.createObjectURL(prepared),
    sourceLongEdge,
    width: canvas.width,
    height: canvas.height,
    bytes: prepared.size,
  };
}

/**
 * What one photo may weigh, given how many there will be.
 *
 * Exported so the wizard can say the same number the compressor used.
 */
export function budgetPerPhoto(count: number): number {
  const share = TOTAL_PHOTO_BUDGET / Math.max(1, count);
  return Math.round(Math.max(MIN_PER_PHOTO, Math.min(MAX_PER_PHOTO, share)));
}

/**
 * A whole selection at once, keeping the good ones.
 *
 * `rejected` only ever holds files that genuinely are not images, or
 * that this browser could not decode. Being small is no longer a
 * rejection: one unreadable file should not throw away the others.
 *
 * `existing` is how many photos are already on the draft, so a second
 * batch is budgeted against the total rather than against itself.
 */
export async function preparePhotos(
  files: File[],
  existing = 0,
): Promise<{ photos: PreparedPhoto[]; rejected: { name: string; reason: string }[] }> {
  const photos: PreparedPhoto[] = [];
  const rejected: { name: string; reason: string }[] = [];
  const budget = budgetPerPhoto(existing + files.length);

  for (const file of files) {
    try {
      photos.push(await preparePhoto(file, budget));
    } catch (err) {
      rejected.push({
        name: file.name,
        reason: err instanceof Error ? err.message : "That file could not be read as an image.",
      });
    }
  }

  return { photos, rejected };
}

/**
 * Bring a whole set back inside the budget after it has changed.
 *
 * Adding a photo shrinks everybody's share, so the ones already
 * prepared can be collectively too big even though each was fine when
 * it was made. This re-compresses from each ORIGINAL rather than from
 * the already-compressed copy, so a listing that has been added to
 * three times does not end up with three layers of artefacts on the
 * first photo.
 *
 * Returns the set unchanged, and does no work at all, when it already
 * fits: the common case is three photos that were never near the
 * limit.
 */
export async function refitPhotos(photos: PreparedPhoto[]): Promise<PreparedPhoto[]> {
  const total = photos.reduce((n, p) => n + p.bytes, 0);
  if (total <= TOTAL_PHOTO_BUDGET) return photos;

  const budget = budgetPerPhoto(photos.length);
  const out: PreparedPhoto[] = [];

  for (const photo of photos) {
    if (photo.bytes <= budget) {
      out.push(photo);
      continue;
    }
    try {
      const redone = await preparePhoto(photo.source, budget);
      URL.revokeObjectURL(photo.previewUrl);
      out.push(redone);
    } catch {
      // Could not redo it: keep what we have rather than lose the
      // photo. The wizard's own size guard will still catch a set that
      // cannot be made to fit, and will say which to remove.
      out.push(photo);
    }
  }

  return out;
}

/**
 * Where the wizard refuses outright, rather than compressing harder.
 *
 * Above TOTAL_PHOTO_BUDGET on purpose: that is what the compressor
 * aims for, and this is the line past which a set cannot be sent at
 * all. The slack between them absorbs the odd photo that will not come
 * down, and keeping both here means the aim and the refusal cannot
 * drift apart in two different files.
 */
export const MAX_PHOTO_BYTES_PER_SUBMISSION = 4.1 * 1024 * 1024;

export { TARGET_LONG_EDGE, TOTAL_PHOTO_BUDGET };
