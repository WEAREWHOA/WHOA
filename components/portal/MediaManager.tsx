"use client";

import Image from "next/image";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { deleteMediaAction, deleteMediaInline, uploadMediaAction, uploadMediaInline } from "@/lib/actions";
// From mediaKinds rather than media: this runs in a browser and that
// one opens with `crypto` and an image codec.
import { MEDIA_KINDS, UPLOAD_ACCEPT, type MediaItem, type MediaKind } from "@/lib/mediaKinds";
import { MEDIA_CHANGED_EVENT, type MediaChangedDetail } from "@/lib/mediaEvents";
import { formatBytes, shrinkBatch } from "@/lib/imageShrink";

/**
 * One account's files for one tab: upload, see what is there, delete
 * any of it.
 *
 * NOTHING HERE NAVIGATES, and that is the point of the rewrite. Both
 * jobs used to be a plain form post to a Server Action that finished
 * with a redirect, and a redirect is a fresh page. Two things fell out
 * of that:
 *
 *   The redirect went to the wrong tab. Uploading a flyer or deleting
 *   one from EVENTS ADMIN landed on SETTINGS, because the kind-to-tab
 *   table had no case for flyers and the delete action never looked at
 *   the kind at all. Both are fixed at source, but they were only ever
 *   symptoms of the navigation.
 *
 *   The page you were on was thrown away. The flyer panel sits directly
 *   under the event editor, so the moment you uploaded a flyer for the
 *   event you were writing, the half-written event went with it. That
 *   one is not fixable by redirecting better. The answer is not to
 *   redirect.
 *
 * So the actions return a result (uploadMediaInline, deleteMediaInline)
 * and the grid below is state. The <form action> attributes are still
 * wired to the redirecting versions, so this keeps working with no
 * JavaScript; onSubmit takes over when there is some.
 *
 * Big files are shrunk here before they are sent, so there is no size
 * limit to explain. See lib/imageShrink.ts.
 */

/**
 * What one request may carry.
 *
 * Not a policy, a platform fact: Vercel caps a serverless function's
 * request body at 4.5MB and next.config.ts asks for exactly that. A
 * whole multi-select travels in one body. The margin is for the
 * multipart overhead wrapped around the bytes.
 */
const BATCH_BUDGET = 3.6 * 1024 * 1024;

/** Enough for a flyer at 2000px, and nine of them still fit in a batch. */
const PER_FILE_CAP = 1.2 * 1024 * 1024;

export default function MediaManager({
  code,
  kind,
  items,
  returnTo,
}: {
  code: string;
  kind: MediaKind;
  items: MediaItem[];
  /**
   * Where the no-JavaScript fallback should land.
   *
   * Only needed when the panel is somewhere other than the tab its
   * kind maps to in tabForMediaKind: the art panel sits on
   * /portal/art/settings, not on the ART tab. With JavaScript nothing
   * navigates at all and this is never used.
   */
  returnTo?: string;
}) {
  const meta = MEDIA_KINDS[kind];
  const [mine, setMine] = useState<MediaItem[]>(() => items.filter((i) => i.kind === kind));
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [chosen, setChosen] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  // `items` seeds the state once and is not synced back afterwards, on
  // purpose. This panel is the only thing on the site that adds or
  // removes these files, so after the first render its own state is the
  // newer of the two; re-syncing from the server prop would briefly put
  // a deleted thumbnail back. A navigation remounts this and reseeds it
  // properly.

  function announce(detail: MediaChangedDetail) {
    window.dispatchEvent(new CustomEvent<MediaChangedDetail>(MEDIA_CHANGED_EVENT, { detail }));
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    setChosen(event.target.files?.length ?? 0);
    setProblem(null);
    setNote(null);
  }

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const files = Array.from(fileInput.current?.files ?? []);
    if (files.length === 0 || busy) return;

    setProblem(null);
    setNote(null);
    setBusy("Preparing…");

    // Shrunk first, so what goes over the wire is already small. A photo
    // the browser cannot decode (an iPhone HEIC outside Safari) comes
    // back untouched and the server converts it instead.
    const prepared = await shrinkBatch(files, {
      batchBytes: BATCH_BUDGET,
      perFileCap: PER_FILE_CAP,
    });

    const total = prepared.reduce((sum, p) => sum + p.bytes, 0);
    if (total > BATCH_BUDGET) {
      // Only reachable with several files this cannot compress, which
      // in practice means a pile of iPhone photos at once.
      setBusy(null);
      setProblem(
        `Those ${files.length} photos come to ${formatBytes(total)} and they all travel in one upload. ` +
          `Add them a few at a time and each one will be shrunk as it goes.`,
      );
      return;
    }

    setBusy(files.length === 1 ? "Uploading…" : `Uploading ${files.length}…`);

    const body = new FormData();
    body.set("code", code);
    body.set("kind", kind);
    for (const p of prepared) body.append("media", p.file);

    try {
      const result = await uploadMediaInline(body);
      if (!result.ok || !result.items) {
        setProblem(result.error ?? "Something went wrong with that upload.");
        return;
      }

      setMine((current) => [...result.items!, ...current]);
      announce({ kind, added: result.items });

      const saved = prepared.reduce((sum, p) => sum + (p.changed ? p.originalBytes - p.bytes : 0), 0);
      setNote(
        `${result.items.length === 1 ? "Uploaded" : `${result.items.length} uploaded`}` +
          (saved > 1024 * 100 ? `, shrunk by ${formatBytes(saved)}` : "") +
          ".",
      );
      if (result.partial) setProblem(result.partial);

      if (fileInput.current) fileInput.current.value = "";
      setChosen(0);
    } catch (err) {
      console.error("Upload failed:", err);
      setProblem("That upload did not go through. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function onDelete(event: FormEvent<HTMLFormElement>, item: MediaItem) {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setNote(null);
    setBusy("Deleting…");

    const body = new FormData();
    body.set("code", code);
    body.set("mediaId", item.id);

    try {
      const result = await deleteMediaInline(body);
      if (!result.ok) {
        setProblem(result.error ?? "Something went wrong deleting that.");
        return;
      }
      setMine((current) => current.filter((i) => i.id !== item.id));
      announce({ kind, removedUrl: item.publicUrl });
      setNote("Deleted.");
    } catch (err) {
      console.error("Delete failed:", err);
      setProblem("That delete did not go through. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card-surface mt-8 rounded-2xl border border-border p-5 sm:p-6">
      <h3 className="font-display text-xl tracking-wide">{meta.label}</h3>
      <p className="mt-1 text-sm text-muted">{meta.blurb}</p>

      {/* action= keeps this working with no JavaScript; onSubmit takes
          over when there is some. */}
      <form
        action={uploadMediaAction}
        onSubmit={onUpload}
        className="mt-4 flex flex-wrap items-center gap-3"
      >
        <input type="hidden" name="code" value={code} />
        <input type="hidden" name="kind" value={kind} />
        {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
        <input
          ref={fileInput}
          type="file"
          name="media"
          multiple
          required
          accept={UPLOAD_ACCEPT}
          onChange={onPick}
          className="max-w-full text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-raised file:px-4 file:py-2 file:text-sm file:font-semibold file:text-foreground"
        />
        <button
          type="submit"
          disabled={busy !== null || chosen === 0}
          className="btn-flame rounded-full px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ?? "Upload"}
        </button>
      </form>

      {problem ? (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-3 rounded-lg border px-4 py-3 text-sm">
          {problem}
        </p>
      ) : note ? (
        <p className="border-flame-2/40 bg-flame-2/10 text-flame-ink mt-3 rounded-lg border px-4 py-3 text-sm">
          {note}
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted">
          JPG, PNG, WebP, GIF, or an iPhone HEIC photo. Any size: anything large is shrunk here
          before it is sent, so there is nothing to resize first.
        </p>
      )}

      {mine.length === 0 ? (
        <p className="mt-5 rounded-xl border border-border px-4 py-3 text-sm text-muted">
          Nothing uploaded here yet.
        </p>
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {mine.map((item) => (
            <li key={item.id} className="overflow-hidden rounded-xl border border-border">
              <div className="relative aspect-square bg-surface-raised">
                <Image
                  src={item.publicUrl}
                  alt={item.fileName ?? "Uploaded image"}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  className="object-cover"
                  // Supabase Storage hostnames vary per project, so these
                  // aren't in next.config's remotePatterns — serving them
                  // unoptimized keeps them working on any project without
                  // a config change per deployment.
                  unoptimized
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="truncate text-xs text-muted" title={item.fileName ?? undefined}>
                  {item.sizeBytes ? formatBytes(item.sizeBytes) : ""}
                </span>
                <form action={deleteMediaAction} onSubmit={(e) => onDelete(e, item)}>
                  <input type="hidden" name="code" value={code} />
                  <input type="hidden" name="kind" value={kind} />
                  {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
                  <input type="hidden" name="mediaId" value={item.id} />
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="text-xs font-semibold text-muted uppercase transition-colors hover:text-flame-ink disabled:opacity-40"
                  >
                    Delete
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
