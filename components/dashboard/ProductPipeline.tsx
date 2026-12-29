import Link from "next/link";

import { formatCents } from "@/lib/money";
import ArtProductRequest from "@/components/dashboard/tabs/ArtProductRequest";
import ArtProductSubmitForm from "@/components/artCollective/ArtProductSubmitForm";
import { ART_SIZES, totalSizeStock } from "@/lib/artCollective";
import type { ArtProduct } from "@/lib/artCollective";
import { ARTIST_LABEL, artistNextStep } from "@/lib/artRetailFlow";

const PRODUCT_ERROR_MESSAGES: Record<string, string> = {
  "missing-choice":
    "Choose whether you'd also like to submit for retail store / events.",
  "invalid-price": "Enter a valid price for each product you're submitting.",
  empty: "Add at least one product before submitting.",
  server: "Something went wrong submitting your products — try again.",
  // From the wizard. Each one means the browser let something through
  // that the server re-checked and did not agree with, so they are
  // written as "start again here" rather than as a field to fix: the
  // wizard itself says which field, in place, while you are in it.
  "wizard-type": "That product type wasn't recognised — pick one again on step 2.",
  "wizard-channels": "Choose retail, online, or both.",
  "wizard-invalid": "Something in that submission didn't come through — try the wizard again.",
  "wizard-checks": "Some of the checks on the last screen weren't passing — open the wizard and have another look.",
  "wizard-photos": "None of your photos made it to storage, so nothing was submitted. Try again, or email info@wearewhoa.com.",
  // Not the artist's fault and not fixable by them, so it says what is
  // actually wrong rather than asking them to try again.
  // The shop could not reach its own database to check who was
  // submitting. Said as "ours, not yours" because there is nothing in
  // the listing to go back and fix.
  "wizard-offline":
    "We couldn't reach the shop's database, so nothing was saved. That's on our side, not your listing. Try again shortly.",
  // PostgREST answered from its cached copy of the schema, which means
  // one of two things and CANNOT TELL THEM APART (lib/schemaCache.ts
  // has the long version): either the column is there and the cache
  // predates it, or the column really is missing. This used to claim
  // the first with confidence, which cost three rounds of "try again
  // shortly" on what turned out to be a migration that had half
  // applied. So it now says what it actually knows, and the column's
  // name is printed underneath by the caller.
  "wizard-schema-cache":
    "The shop's database refused the listing: its API can't find one of the columns the form writes. Nothing you entered was wrong. Try again in a minute, and if it still fails send the line below to info@wearewhoa.com.",
  "wizard-migration":
    "The shop isn't ready to take wizard submissions yet — a database migration is still to be run. Nothing you entered was wrong. Tell us at info@wearewhoa.com.",
};

const STATUS_LABEL: Record<ArtProduct["status"], string> = {
  // Never rendered here: this list is submissions, and a draft has not
  // been submitted. Present because the type is total, and a draft
  // leaking into this list should read as a draft rather than crash.
  draft: "Draft",
  pending: "Pending review",
  // THE SAME STATE THE STAFF BUTTON CALLS "Needs review", named from
  // the other side. "Needs review" here would read as "we have not
  // looked at it yet", which is precisely what Pending review above
  // already says, and would leave the artist waiting on us when we are
  // waiting on them. See 0073.
  needs_changes: "Needs your changes",
  approved: "Live in the shop",
  declined: "Not approved",
  removed: "Taken down",
};

/**
 * Submitting products into the shop, and seeing what happened to what you
 * already submitted.
 *
 * Lifted out of ArtTab so vendors and musicians get the same pipeline
 * rather than a second one built alongside it. There is only ever one
 * route into the shop — the same table, the same review queue, the same
 * Square item on approval — and which tab you reached it from doesn't
 * change any of that. All that varies is the wording, since "your art"
 * reads oddly to someone submitting a record or a rack of hats.
 */
export default function ProductPipeline({
  code,
  products,
  blurb,
  submitted,
  error,
  errorColumn,
  wizardPath,
  photoError,
  showSubmitForm = true,
}: {
  code: string;
  products: ArtProduct[];
  /** One line under the heading, in the language of the tab it sits in. */
  blurb: string;
  submitted?: boolean;
  error?: string;
  /**
   * The column the database could not find, when that is what went
   * wrong. Printed verbatim under the message, because it is the one
   * thing that says whether this is a cache catching up or a migration
   * that did not finish.
   */
  errorColumn?: string;
  /**
   * Where the wizard lives, when this tab has one.
   *
   * ART passes it and Music and Vendor do not, because only ART has a
   * wizard to reopen a listing in. Without it a sent-back listing still
   * shows what needs changing; it just cannot offer the button, which
   * is the honest result for a tab where there is nothing to press.
   */
  wizardPath?: string;
  /** A photo didn't make it to storage, even though the rest saved. */
  photoError?: boolean;
  /**
   * Whether to show the five-product form.
   *
   * ART turns it off: that tab has an Add products button to the wizard
   * instead, which asks the right questions for what is actually being
   * listed. Music and vendor keep it, because they have no wizard yet,
   * which is why this is a flag rather than a deletion.
   */
  showSubmitForm?: boolean;
}) {
  const errorMessage = error
    ? (PRODUCT_ERROR_MESSAGES[error] ?? PRODUCT_ERROR_MESSAGES.server)
    : null;

  // OUTSIDE THE FORM BOX, deliberately. These used to live inside it,
  // which meant turning the box off would have silently swallowed the
  // "submitted" and the error notices: the wizard redirects back here
  // carrying exactly those, and an artist would have submitted into
  // apparent silence.
  const notices = (
    <>
      {submitted && (
        <p className="border-flame-2/40 bg-flame-2/10 text-flame-ink rounded-lg border px-4 py-2 text-sm">
          Submitted — we&apos;ll email you once it&apos;s reviewed.
        </p>
      )}
      {submitted && photoError && (
        <div className="border-flame-1/40 bg-flame-1/10 text-flame-ink rounded-xl border px-5 py-4 text-sm">
          Your details saved, but an image couldn&apos;t be uploaded. Try again with a smaller JPG
          or PNG — if it keeps failing, tell us at info@wearewhoa.com and we&apos;ll sort it out.
        </div>
      )}
      {errorMessage && (
        <div className="border-flame-1/40 bg-flame-1/10 text-flame-ink rounded-lg border px-4 py-3 text-sm">
          <p>{errorMessage}</p>
          {errorColumn && (
            <p className="mt-2 font-mono text-xs break-all opacity-80">
              art_products.{errorColumn}
            </p>
          )}
        </div>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      {notices}

      {showSubmitForm && (
        <div className="card-surface rounded-xl p-6">
          <h3 className="font-semibold">Submit products</h3>
          <p className="mt-1 text-sm text-muted">{blurb}</p>
          <ArtProductSubmitForm code={code} />
        </div>
      )}

      {products.length > 0 && (
        <div>
          <h3 className="font-display text-xl">Your submissions</h3>
          <div className="mt-4 flex flex-col gap-3">
            {products.map((product) => (
              <div
                key={product.id}
                className="card-surface rounded-xl border border-border p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{product.name}</p>
                    <p className="text-xs text-muted">
                      {formatCents(product.priceCents)}
                      {product.size ? ` · ${product.size}` : ""}
                      {totalSizeStock(product.sizeStock) > 0
                        ? ` · ${totalSizeStock(product.sizeStock)} in stock`
                        : ""}
                    </p>
                    {totalSizeStock(product.sizeStock) > 0 && (
                      <p className="mt-1 text-xs text-muted">
                        {ART_SIZES.filter(
                          (size) => (product.sizeStock[size] ?? 0) > 0,
                        )
                          .map((size) => `${size} ×${product.sizeStock[size]}`)
                          .join("  ·  ")}
                      </p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold tracking-wide uppercase ${
                      product.status === "approved"
                        ? "bg-tier-icon text-foreground"
                        : product.status === "pending"
                          ? "bg-flame-2/15 text-flame-ink"
                          : // Waiting on them, not on us, and not a no.
                            // Grey would file it with the declines and
                            // it is the one status here that asks for
                            // something to be done.
                            product.status === "needs_changes"
                            ? "bg-flame-1/20 text-flame-ink"
                            : "border border-border-strong text-muted"
                    }`}
                  >
                    {STATUS_LABEL[product.status]}
                  </span>
                </div>

                {/* WHAT WE SAID ABOUT IT.

                    The badge is a word and a word is not an answer:
                    "Not approved" on its own leaves somebody staring at
                    their own listing with nothing to do about it, which
                    is how this used to work and why it needed fixing.
                    Staff now write a response with every decision and it
                    lives here, next to the piece it is about, rather
                    than only in an email that gets buried.

                    Shown for an approval too, when there is one. A note
                    on a yes is usually encouragement, and there is no
                    reason to hide it. */}
                {product.reviewNote && (
                  <div
                    className={`mt-3 rounded-lg border px-4 py-3 ${
                      product.status === "approved"
                        ? "border-flame-2/40 bg-flame-2/5"
                        : "border-flame-1/40 bg-flame-1/5"
                    }`}
                  >
                    <p className="text-flame-ink text-xs font-semibold tracking-wide uppercase">
                      {product.status === "needs_changes"
                        ? "What needs changing"
                        : product.status === "approved"
                          ? "From the WHOA team"
                          : "Why"}
                    </p>
                    {/* whitespace-pre-line, because staff write these in
                        a textarea and a list of three things typed on
                        three lines should read as three lines. */}
                    <p className="mt-1 text-sm whitespace-pre-line text-foreground">
                      {product.reviewNote}
                    </p>
                    {/* THE WAY BACK IN. A listing that says "Needs your
                        changes" and offers no way to change it is worse
                        than a decline: it asks for something and then
                        refuses to let them do it. Reopens in the wizard
                        with everything they typed and every photo still
                        on it, and re-submits the same row rather than
                        making a second listing of the same piece. */}
                    {product.status === "needs_changes" && wizardPath && (
                      <Link
                        href={`${wizardPath}?draft=${encodeURIComponent(product.id)}`}
                        className="bg-tier-icon text-foreground mt-3 inline-block rounded-full px-4 py-2 text-xs font-semibold tracking-wide uppercase"
                      >
                        Fix it and send again
                      </Link>
                    )}
                  </div>
                )}

                {/* WHERE THE PHYSICAL ONE IS, which the status badge
                    above cannot say. "Approved" on a piece going into
                    the shop means we have agreed to take it, not that
                    it is on a shelf: the thing is still with the
                    artist until they bring it in. Said here so nobody
                    reads a green badge as "it is selling". */}
                {product.retailState !== "NOT_RETAIL" && (
                  <div className="border-border mt-3 rounded-lg border px-4 py-3">
                    <p className="text-xs font-semibold tracking-wide uppercase">
                      In the shop: {ARTIST_LABEL[product.retailState]}
                    </p>
                    {artistNextStep(product.retailState) && (
                      <p className="mt-1 text-xs text-muted">
                        {artistNextStep(product.retailState)}
                      </p>
                    )}
                    {product.retailUnitsReceived !== null && (
                      <p className="mt-1 text-xs text-muted">
                        {product.retailUnitsReceived} counted in
                        {product.shelfLocation ? ` · ${product.shelfLocation}` : ""}
                      </p>
                    )}
                  </div>
                )}

                {/* Only a live listing can be changed or pulled. A pending
                    one is already in review, and a declined or removed one
                    has nothing in the shop to act on. */}
                {product.status === "approved" && (
                  <ArtProductRequest code={code} product={product} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
