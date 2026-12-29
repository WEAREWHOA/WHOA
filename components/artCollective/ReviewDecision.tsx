"use client";

import { useRef, useState } from "react";

/**
 * Answering a submission, with something to say about it.
 *
 * WHY THIS IS NOT THREE BUTTONS IN THREE FORMS, which is what it
 * replaced. Staff had Approve and Decline, each a bare submit, and no
 * way to say anything. So a decline was a status change and a silence:
 * the artist saw "Not approved" on a listing and had to email and ask
 * why, and staff wrote the explanation by hand in a mail client, where
 * it never reached the listing it was about.
 *
 * Now every answer opens the same window and carries a sentence. The
 * three outcomes are deliberately the same shape, because the point is
 * that a reply is normal rather than something you do when the news is
 * bad: approving with "love this one, the photos are great" is worth as
 * much to somebody as a decline with a reason.
 *
 * A NATIVE <dialog>, no library and no portal. showModal() gives the
 * focus trap, the backdrop, Escape to close and the inert background
 * for free, and all of those are things a hand-rolled modal gets wrong.
 *
 * AND A <noscript> FALLBACK, because this is staff tooling and the
 * three plain forms it replaces worked with no JavaScript at all.
 * Losing that would mean a bad deploy or a blocked script leaves
 * nobody able to answer the queue. Without JS the fallback submits the
 * decision with no note; the server still refuses a decline or a
 * send-back that arrives without one, so the degraded path cannot
 * quietly do the thing this change exists to prevent.
 */

export type ReviewOutcome = "approved" | "needs_changes" | "declined";

interface Outcome {
  value: ReviewOutcome;
  /** On the button staff press. */
  label: string;
  /** The window's heading, which says what is about to happen. */
  heading: string;
  /** One line under it, in plain words. */
  blurb: string;
  /** The button that commits it. */
  confirm: string;
  className: string;
}

const OUTCOMES: Record<ReviewOutcome, Outcome> = {
  approved: {
    value: "approved",
    label: "Approve",
    heading: "Approve and list it",
    blurb:
      "It goes into the shop now, online and on the register. Anything you add here reaches the artist with the good news.",
    confirm: "Approve",
    className: "bg-tier-icon text-foreground",
  },
  // The user's own word for it. "Needs review" from the artist's side
  // would read as "we haven't looked yet", which is what pending
  // already means, so their screen calls the same state "Needs your
  // changes". One state, named for whoever is reading it.
  needs_changes: {
    value: "needs_changes",
    label: "Needs review",
    heading: "Send it back for changes",
    blurb:
      "Not listed and not refused. It goes back to the artist to finish, so say what needs doing.",
    confirm: "Send it back",
    className: "border border-flame-2/60 bg-flame-2/10 text-flame-ink",
  },
  declined: {
    value: "declined",
    label: "Decline",
    heading: "Decline it",
    blurb:
      "This one is not going in the shop. Tell them why, so they are not left guessing at a listing that just says no.",
    confirm: "Decline",
    className: "border border-border-strong text-muted hover:text-foreground",
  },
};

const ORDER: ReviewOutcome[] = ["approved", "needs_changes", "declined"];

export default function ReviewDecision({
  action,
  /** productId or batchId: whichever this answer is about. */
  idName,
  idValue,
  /**
   * Leave out "needs_changes" where it makes no sense. A change request
   * on a live listing is a yes or a no: there is nothing to go away and
   * fix, so offering a third button there would be offering a dead end.
   */
  outcomes = ORDER,
  /** Named on the window so staff can see what they are answering. */
  subject,
  /** "all 4 products" rather than a single piece, on a batch. */
  countLabel,
  /**
   * Wording for a context where the default does not fit, merged over
   * it field by field. The change-request card needs this: approving
   * there means "take it down" or "apply their changes", not "list it",
   * and a button labelled Approve above a removal request is a button
   * nobody should have to think twice about.
   */
  overrides,
}: {
  action: (formData: FormData) => void | Promise<void>;
  idName: "productId" | "batchId";
  idValue: string;
  outcomes?: ReviewOutcome[];
  subject: string;
  countLabel?: string;
  overrides?: Partial<Record<ReviewOutcome, Partial<Outcome>>>;
}) {
  const wording = (key: ReviewOutcome): Outcome => ({ ...OUTCOMES[key], ...overrides?.[key] });
  const [open, setOpen] = useState<ReviewOutcome | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  function openFor(outcome: ReviewOutcome) {
    setOpen(outcome);
    // Opened imperatively rather than through the `open` attribute: only
    // showModal() gives the modal behaviour, and the attribute gives a
    // non-modal dialog that the page scrolls behind.
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
    setOpen(null);
  }

  const current = open ? wording(open) : null;
  // Required for the two that need a reason, matching the server, which
  // refuses them anyway. The attribute is the courtesy; the server is
  // the rule.
  const noteRequired = open === "declined" || open === "needs_changes";

  return (
    <>
      <div className="flex shrink-0 flex-wrap gap-2">
        {outcomes.map((key) => {
          const outcome = wording(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => openFor(key)}
              className={`rounded-full px-4 py-2 text-xs font-semibold tracking-wide uppercase ${outcome.className}`}
            >
              {outcome.label}
              {countLabel && key === "approved" ? ` ${countLabel}` : ""}
            </button>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        // Escape and the backdrop both close it, and both must clear the
        // state as well or reopening shows the previous outcome.
        onClose={() => setOpen(null)}
        className="card-surface w-[min(32rem,calc(100vw-2rem))] rounded-2xl p-0 text-foreground backdrop:bg-black/60"
      >
        {current && (
          <form action={action} className="flex flex-col gap-4 p-6">
            <input type="hidden" name={idName} value={idValue} />
            <input type="hidden" name="decision" value={current.value} />

            <div>
              <h3 className="text-base font-semibold">{current.heading}</h3>
              <p className="mt-1 text-xs break-words text-muted">{subject}</p>
            </div>

            <p className="text-sm text-muted">{current.blurb}</p>

            <label className="flex flex-col gap-2 text-sm">
              <span className="font-semibold">
                Your response
                {noteRequired ? (
                  <span className="text-flame-ink"> (required)</span>
                ) : (
                  <span className="font-normal text-muted"> (optional)</span>
                )}
              </span>
              <textarea
                name="note"
                rows={5}
                required={noteRequired}
                maxLength={2000}
                autoFocus
                placeholder={
                  current.value === "approved"
                    ? "Anything you want to tell them. Leave it blank if there is nothing to add."
                    : "What needs to change, in plain words. They see this on the listing and in their email."
                }
                className="rounded-xl border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-border-strong"
              />
              <span className="text-xs text-muted">
                The artist reads this on their own listing and gets it by email.
              </span>
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={close}
                className="rounded-full px-4 py-2 text-xs font-semibold tracking-wide text-muted uppercase hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`rounded-full px-5 py-2 text-xs font-semibold tracking-wide uppercase ${current.className}`}
              >
                {current.confirm}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <noscript>
        <div className="flex shrink-0 flex-wrap gap-2">
          {outcomes.map((key) => (
            <form key={key} action={action}>
              <input type="hidden" name={idName} value={idValue} />
              <input type="hidden" name="decision" value={key} />
              <button
                type="submit"
                className={`rounded-full px-4 py-2 text-xs font-semibold tracking-wide uppercase ${wording(key).className}`}
              >
                {wording(key).label}
              </button>
            </form>
          ))}
        </div>
      </noscript>
    </>
  );
}
