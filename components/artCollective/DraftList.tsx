import Link from "next/link";

import { deleteArtDraftAction } from "@/lib/actions";
import { formatCents } from "@/lib/money";
import { portalPath } from "@/lib/portalNav";
import type { DraftSummary } from "@/lib/artDrafts";

/**
 * Listings an artist has kept but not sent.
 *
 * SEPARATE FROM THE SUBMITTED LIST BELOW IT, and that separation is
 * the feature. A draft has no status anybody is waiting on: nobody is
 * reviewing it, nothing will happen to it, and it is not in a queue.
 * Mixed in with real submissions it reads as one that went wrong.
 *
 * Absent entirely when there are none, which is the normal state. A
 * permanently empty "Drafts (0)" panel is a line of furniture.
 */

export default function DraftList({ code, drafts }: { code: string; drafts: DraftSummary[] }) {
  if (drafts.length === 0) return null;

  return (
    <section className="card-surface mt-6 rounded-2xl p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg tracking-wide">
          Drafts ({drafts.length})
        </h3>
        <p className="text-xs text-muted">Not sent. Nobody is waiting on these.</p>
      </div>

      <ul className="mt-4 flex flex-col gap-2">
        {drafts.map((draft) => (
          <li
            key={draft.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{draft.name}</span>
              <span className="block truncate text-xs text-muted">
                {describe(draft)} · last worked on {howLongAgo(draft.updatedAt)}
              </span>
            </span>

            <Link
              href={`${portalPath("art")}/new?draft=${encodeURIComponent(draft.id)}`}
              className="border-border-strong rounded-full border px-4 py-2 text-xs font-semibold tracking-wide uppercase"
            >
              Carry on
            </Link>

            {/* Its own form, so deleting one cannot be reached by
                pressing Enter anywhere else on the page. */}
            <form action={deleteArtDraftAction}>
              <input type="hidden" name="code" value={code} />
              <input type="hidden" name="draftId" value={draft.id} />
              <button
                type="submit"
                className="text-xs text-muted underline underline-offset-2"
              >
                Delete
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What is in it so far, in the order somebody would want to know. */
function describe(draft: DraftSummary): string {
  const bits: string[] = [];
  bits.push(`${draft.photoCount} ${draft.photoCount === 1 ? "photo" : "photos"}`);
  if (draft.variantCount > 0) {
    bits.push(`${draft.variantCount} ${draft.variantCount === 1 ? "option" : "options"}`);
  }
  if (draft.fromCents > 0) bits.push(`from ${formatCents(draft.fromCents)}`);
  return bits.join(" · ");
}

/**
 * "two days ago", in words.
 *
 * A date on its own makes somebody do arithmetic to answer the only
 * question they have, which is whether this is the one they were in
 * the middle of.
 */
function howLongAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "a while ago";

  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;

  const days = Math.round(hours / 24);
  if (days < 31) return `${days} ${days === 1 ? "day" : "days"} ago`;

  const months = Math.round(days / 30);
  return `${months} ${months === 1 ? "month" : "months"} ago`;
}
