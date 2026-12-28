"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  diagnoseArtWizardAction,
  saveArtDraftAction,
  submitArtProductWizardAction,
} from "@/lib/actions";
import { isRedirectError, isStaleActionError, redirectTarget } from "@/lib/actionErrors";
import { fulfilledBy, fulfilmentSummary } from "@/lib/artFulfilment";
import { checksPass, type Check } from "@/lib/artProductChecks";
import {
  ART_PRODUCT_TYPES,
  MIN_PHOTOS,
  MIN_PHOTO_LONG_EDGE,
  STORY_MAX,
  STORY_MIN,
  artProductType,
  type ArtProductTypeId,
} from "@/lib/artProductTypes";
import {
  MAX_PHOTO_BYTES_PER_SUBMISSION,
  isLowResolution,
  preparePhotos,
  refitPhotos,
} from "@/lib/imageCrop";
import ChecksList from "@/components/artCollective/ChecksList";
import { formatCents } from "@/lib/money";
import { portalPath } from "@/lib/portalNav";
import {
  clearDraft,
  draftsAvailable,
  howLongAgo,
  loadDraft,
  saveDraft,
  type StoredDraft,
} from "@/lib/wizardDraftStore";
import {
  STEP_TITLES,
  activeSteps,
  draftSummary,
  draftToStored,
  storedToDraft,
  dollarsToCents,
  draftChecks,
  emptyDraft,
  newKey,
  startingVariants,
  stepComplete,
  toInt,
  type Draft,
  type StepId,
} from "@/components/artCollective/wizard/draft";

/**
 * Listing a piece, one question at a time.
 *
 * The goal this was built against is five minutes for the artist and
 * one minute for the reviewer, and nearly every decision here comes
 * from the first half of that:
 *
 * IT ONLY ASKS WHAT APPLIES. The type chosen on step 2 decides the
 * rest. A painter is never shown a fit; a t-shirt is never asked about
 * framing. The table doing that is lib/artProductTypes.ts, and the
 * submit action reads the same table, so the form and the server agree
 * about what was required without either restating it.
 *
 * IT DOES NOT BLOCK ON JUDGEMENT. A missing photo stops you; a price
 * outside the usual band does not. The checks have levels for exactly
 * this reason, and pricing somebody else's work for them is not this
 * form's job.
 *
 * NOTHING IS LOST ON THE WAY. The draft is kept in one object and
 * every step edits part of it, so going back never clears a later
 * answer. Photos are the exception worth knowing about: they are
 * processed on selection, not on submit, so the five minutes is spent
 * filling the form rather than waiting at the end of it.
 *
 * WHY THE PHOTOS ARE PREPARED IN THE BROWSER: there is no `sharp` in
 * this project and a Server Action body is capped at 4.5MB. Three
 * photos off a phone do not fit. See lib/imageCrop.ts.
 */
export default function ProductWizard({
  code,
  existingTitles,
  draftId,
  initialDraft,
  initialSavedPhotos = [],
}: {
  code: string;
  existingTitles: string[];
  /** Set when this wizard was opened on a saved draft. */
  draftId?: string;
  initialDraft?: Draft;
  /**
   * Photographs already uploaded, on a draft being reopened.
   *
   * KEPT APART FROM `draft.photos`, which are files chosen in this
   * session and still have to be uploaded. The two are genuinely
   * different things, and folding them into one list would mean
   * every place that re-compresses, measures or re-crops a photo
   * having to cope with one that is not a file.
   */
  initialSavedPhotos?: string[];
}) {
  const [draft, setDraft] = useState<Draft>(() => initialDraft ?? emptyDraft());
  const [savedPhotos, setSavedPhotos] = useState<string[]>(initialSavedPhotos);
  const [savingDraft, setSavingDraft] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [photoErrors, setPhotoErrors] = useState<{ name: string; reason: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);
  /** Set when the submission itself failed, rather than a field being wrong. */
  const [sendError, setSendError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // --- Coming back to it later ---------------------------------------
  /** An unfinished listing found on arrival, until they answer. */
  const [found, setFound] = useState<StoredDraft | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [clearing, setClearing] = useState(false);
  /**
   * Nothing is written until the artist has typed something.
   *
   * Opening the form and closing it again must not leave a draft
   * behind, or the next visit opens with "you have an unfinished
   * listing" about a form nobody touched.
   */
  const touched = useRef(false);

  const steps = useMemo(() => activeSteps(draft), [draft]);
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const checks = useMemo(
    () => draftChecks(draft, existingTitles, savedPhotos.length),
    [draft, existingTitles, savedPhotos.length],
  );
  const ready = checksPass(checks);

  /**
   * Every change to the listing goes through here.
   *
   * One place to notice that the artist has actually started, rather
   * than nine call sites that each have to remember. Nothing is saved
   * until this has been called once, so opening the form and closing
   * it leaves no draft behind to be asked about next time.
   */
  const edit = useCallback((change: (d: Draft) => Draft) => {
    touched.current = true;
    setDraft(change);
  }, []);

  const set = useCallback(
    <K extends keyof Draft>(key: K, value: Draft[K]) => {
      edit((d) => ({ ...d, [key]: value }));
    },
    [edit],
  );

  // Object URLs are a real allocation, not a string. Released when the
  // wizard goes away so a long session does not hold every photo the
  // artist ever previewed.
  useEffect(() => {
    const urls = draft.photos.map((p) => p.previewUrl);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
    // Only on unmount: revoking on every photo change would kill the
    // preview of the photos that are still there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Is there something to come back to? Asked once, on arrival, and
  // answered by the artist rather than restored behind their back: a
  // form that silently fills itself in with yesterday's work is worse
  // than one that asks.
  useEffect(() => {
    let live = true;
    void loadDraft(code).then((stored) => {
      if (live && stored) setFound(stored);
    });
    return () => {
      live = false;
    };
  }, [code]);

  /**
   * Keep it, quietly, as they work.
   *
   * Debounced, because the alternative is a write to IndexedDB on
   * every keystroke of a 400-character story. A second of stillness
   * is the signal that a thought is finished.
   *
   * Not while the resume prompt is up: the draft on screen is an
   * empty one until they decide, and saving it would overwrite the
   * very thing they are being asked about.
   */
  useEffect(() => {
    if (!touched.current || found || submitting) return;
    const timer = window.setTimeout(() => {
      void saveDraft({ ...draftToStored(draft, code, stepIndex), savedAt: Date.now() }).then(
        (ok) => {
          setSaveFailed(!ok);
          if (ok) setSavedAt(Date.now());
        },
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [draft, stepIndex, code, found, submitting]);

  function resume() {
    if (!found) return;
    const { draft: restored, step: at } = storedToDraft(found);
    setDraft(restored);
    setStepIndex(at);
    setSavedAt(found.savedAt);
    touched.current = true;
    setFound(null);
  }

  /**
   * AWAITED, not fired and forgotten.
   *
   * The delete is a transaction against IndexedDB, and dropping the
   * promise means it is still in flight when the empty form appears.
   * Somebody who presses this and immediately closes the tab gets the
   * old draft offered back to them next time, having explicitly
   * thrown it away. Found by a test that closed the page a beat too
   * early, which is exactly what a person does.
   */
  async function startFresh() {
    setClearing(true);
    await clearDraft(code);
    setClearing(false);
    setFound(null);
  }

  const canAdvance = stepComplete(draft, step);
  const atEnd = step === "preview";

  function go(delta: number) {
    setStepIndex((i) => Math.max(0, Math.min(steps.length - 1, i + delta)));
    // A long step scrolled down leaves the next one starting halfway.
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function onPickPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setPhotoErrors([]);
    try {
      // BUDGETED AGAINST THE TOTAL, not against this batch. Every photo
      // shares one request, so adding a fourth has to make room rather
      // than being sized as though it were alone. See budgetPerPhoto.
      const already = draft.photos.length;
      const { photos, rejected } = await preparePhotos(Array.from(files), already);
      setPhotoErrors(rejected);

      // And bring the ones already here back inside the new, smaller
      // share. Re-done from each original, so a listing added to three
      // times does not end up with three layers of artefacts on its
      // first photo. Does nothing at all when the set already fits,
      // which is the usual case.
      const refitted = await refitPhotos([
        ...draft.photos.map((p) => ({
          file: p.file,
          source: p.source,
          previewUrl: p.previewUrl,
          sourceLongEdge: p.sourceLongEdge,
          width: 0,
          height: 0,
          bytes: p.bytes,
        })),
        ...photos,
      ]);

      edit((d) => ({
        ...d,
        photos: refitted.map((p, i) => ({
          // Keep the key of a photo that was already here, so React
          // does not tear down and rebuild a thumbnail that did not
          // change.
          key: d.photos[i]?.previewUrl === p.previewUrl ? d.photos[i].key : newKey(),
          file: p.file,
          source: p.source,
          previewUrl: p.previewUrl,
          sourceLongEdge: p.sourceLongEdge,
          bytes: p.bytes,
          // The first photo added is the clean shot; the next is the
          // likeliest "in use", so it is ticked by default and the
          // artist can move it. A photo already here keeps whatever
          // was chosen for it.
          showsScale: d.photos[i]?.showsScale ?? i === 1,
        })),
      }));
    } finally {
      setBusy(false);
    }
  }

  function removePhoto(key: string) {
    edit((d) => {
      const gone = d.photos.find((p) => p.key === key);
      if (gone) URL.revokeObjectURL(gone.previewUrl);
      return { ...d, photos: d.photos.filter((p) => p.key !== key) };
    });
  }

  function chooseType(id: ArtProductTypeId) {
    edit((d) => ({
      ...d,
      type: id,
      // Changing type changes what a variant even is, so the rows are
      // rebuilt rather than carried over as sizes that no longer apply.
      variants: startingVariants(id, d.oneOfOne),
      typeFields: {},
    }));
  }

  function setVariant(key: string, patch: Partial<{ label: string; price: string; quantity: string }>) {
    edit((d) => ({
      ...d,
      variants: d.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)),
    }));
  }

  function setOneOfOne(on: boolean) {
    edit((d) => ({
      ...d,
      oneOfOne: on,
      // One of one means one. Locking the quantities here rather than
      // just validating it means the artist never has to go and change
      // them by hand.
      variants: on ? d.variants.map((v) => ({ ...v, quantity: "1" })) : d.variants,
    }));
  }

  /**
   * The listing as a form, for whichever button was pressed.
   *
   * ONE BUILDER FOR BOTH, because saving a draft and submitting send
   * the same thirty fields and the server parses them the same way.
   * Two copies would be two copies to keep in step, and the one to
   * fall behind would be the draft: it is used less, so a field
   * missing from it would be noticed weeks later by somebody whose
   * work came back incomplete.
   */
  const buildFormData = useCallback(() => {
    const fd = new FormData();
    fd.set("code", code);
    fd.set("name", draft.name.trim());
    fd.set("productType", draft.type ?? "");
    fd.set("story", draft.story.trim());
    fd.set("materials", draft.materials.trim());
    fd.set("care", draft.care.trim());
    fd.set("oneOfOne", draft.oneOfOne ? "1" : "0");
    fd.set("sellsOnline", draft.sellsOnline ? "1" : "0");
    fd.set("sellsRetail", draft.sellsRetail ? "1" : "0");
    fd.set("fragile", draft.fragile ? "1" : "0");
    fd.set("promosOptIn", draft.promosOptIn ? "1" : "0");
    // DERIVED, NOT ANSWERED. A piece going to the shop is a drop-off
    // request by definition; one that is online only is posted by the
    // artist. The server derives both again from the channels rather
    // than trusting these, so a hand-built form cannot ask us to hold
    // stock for something that is not sold in the shop.
    fd.set("consignmentNote", draft.consignmentNote.trim());
    fd.set("weightGrams", draft.weightGrams);
    fd.set("pkgL", draft.pkgL);
    fd.set("pkgW", draft.pkgW);
    fd.set("pkgH", draft.pkgH);
    fd.set("processingDays", draft.processingDays);
    fd.set("typeFields", JSON.stringify(draft.typeFields));
    fd.set(
      "variants",
      JSON.stringify(
        draft.variants
          .filter((v) => v.label.trim() !== "" && dollarsToCents(v.price) > 0)
          .map((v) => ({
            label: v.label.trim(),
            priceCents: dollarsToCents(v.price),
            quantity: toInt(v.quantity),
          })),
      ),
    );
    draft.photos.forEach((p) => fd.append("photos", p.file));
    fd.set("scaleIndex", String(Math.max(0, draft.photos.findIndex((p) => p.showsScale))));
    // The draft this came from, so submitting promotes that row
    // rather than leaving it behind as a second copy, and saving
    // again replaces it rather than making another.
    if (draftId) fd.set("draftId", draftId);
    // Photographs already uploaded, sent as URLs so the server keeps
    // them rather than deciding the listing has none.
    for (const url of savedPhotos) fd.append("keepPhotoUrl", url);
    return fd;
  }, [code, draft, draftId, savedPhotos]);

  /**
   * Keep it without sending it.
   *
   * AVAILABLE ON EVERY STEP, unlike submitting, and that is the whole
   * feature: the point of a draft is somewhere to put work that is
   * not finished, so a draft you could only save once it was finished
   * would be no use to anybody.
   *
   * It redirects on success, like every other write in this portal,
   * so a redirect arriving here as a rejection has to be let through
   * rather than reported as a failure. Same shape as onSubmit below,
   * for the same reason.
   */
  function onSaveDraft() {
    if (savingDraft || submitting) return;
    setSavingDraft(true);
    setSendError(null);

    saveArtDraftAction(buildFormData()).catch((err: unknown) => {
      if (isRedirectError(err)) {
        // Saved. The browser is navigating and this component is
        // going away, so the local autosave has done its job and
        // should not offer to restore this later.
        void clearDraft(code);
        return;
      }
      console.error("Couldn't save the draft:", err);
      setSavingDraft(false);
      setSendError("That draft didn't save. Try again, and tell us if it keeps failing.");
    });
  }

  // Everything travels in one FormData. Built at submit from the draft
  // rather than from named inputs, because the inputs of steps that are
  // not currently rendered do not exist in the DOM.
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Nothing submits this form but the button on the last screen.
    //
    // Enter pressed in any of the thirty-odd text fields would
    // otherwise send a half-filled listing, and the browser will submit
    // on its own in one other case: see the `key` on the Next and
    // Submit buttons below.
    if (step !== "preview" || !ready || submitting) return;
    setSubmitting(true);
    setSendError(null);

    const fd = buildFormData();

    // THE ONE FAILURE WE CAN SEE COMING. A Server Action request body
    // is capped at 4.5MB (next.config.ts, and Vercel's own ceiling
    // behind it). Over that, Next rejects the request before any of our
    // code runs, and what comes back is a bare network failure with
    // nothing in it to explain itself. The photos are compressed to
    // about 420KB each so eight of them fit with room to spare, but a
    // browser whose WebP encoder will not hit the target can push a
    // batch over, and the artist should be told which photo to drop
    // rather than shown a shrug.
    const bytes = draft.photos.reduce((n, p) => n + p.bytes, 0);
    if (bytes > MAX_PHOTO_BYTES_PER_SUBMISSION) {
      setSubmitting(false);
      setSendError(
        `Those photos come to ${(bytes / 1024 / 1024).toFixed(1)}MB, which is more than one ` +
          `submission can carry. Remove the largest one or two and send it again.`,
      );
      return;
    }

    // AWAITED AND CAUGHT, which it was not.
    //
    // This used to be `void submitArtProductWizardAction(fd)`: fired and
    // forgotten. On success that is fine, because the action redirects
    // and this component goes away. On ANY failure it was the worst
    // possible behaviour: the rejection had nowhere to go, `submitting`
    // stayed true, and the button sat on "Sending…" for ever with
    // nothing on screen saying why. Five minutes of work and no way
    // forward.
    //
    // A redirect arrives here as a rejection too, so it has to be let
    // through rather than reported: see isRedirect below.
    submitArtProductWizardAction(fd).catch((err: unknown) => {
      if (isRedirectError(err)) {
        // IT SAVED, SO THE DRAFT IS DONE WITH. But only on the
        // redirect that means it saved: a refusal leaves by throwing a
        // redirect too, and throwing away five minutes of work because
        // the server disagreed about a field would be the worst
        // possible reading of "we are navigating". The success URL
        // carries artProductSubmitted; every refusal carries
        // artProductError.
        if (redirectTarget(err)?.includes("artProductSubmitted")) void clearDraft(code);
        return;
      }
      console.error("Submitting the product failed:", err);
      setSubmitting(false);

      // A TAB OPENED BEFORE THE LAST DEPLOY. Every Server Action is
      // addressed by an id baked into the build, and a new build mints
      // new ids, so a page left open across a deploy calls an action
      // that no longer exists. Next's own guidance is to make this a
      // retry rather than a failure, because a reload genuinely fixes
      // it; nothing was wrong with the listing.
      if (isStaleActionError(err)) {
        setSendError(
          "The shop was updated while you had this open, so the form was talking to the old " +
            "version. Reload the page and your answers will still be here.",
        );
        return;
      }

      setSendError(
        "That didn't go through, and nothing was saved. Finding out why…",
      );
      // ASK THE SERVER WHAT IS ACTUALLY WRONG. There are several
      // different things behind this banner and the artist can act on
      // none of them without being told which. See lib/artWizardHealth.ts.
      diagnoseArtWizardAction()
        .then((why) => {
          setSendError(
            why ??
              "That didn't go through, and nothing was saved. Everything on our side looks " +
                "healthy, so this may be your connection. Try again, and if it keeps failing " +
                "send this to info@wearewhoa.com.",
          );
        })
        .catch(() => {
          setSendError(
            "That didn't go through, and nothing was saved. Try again, and if it keeps failing " +
              "send this to info@wearewhoa.com.",
          );
        });
    });
  }

  const type = artProductType(draft.type);

  // ASKED, NOT RESTORED BEHIND THEIR BACK. A form that silently fills
  // itself in with yesterday's half-finished listing is worse than one
  // that asks: the artist cannot tell what is theirs from this session
  // and what is left over, and "start fresh" becomes a hunt through
  // nine screens deleting things.
  if (found) {
    const { draft: preview } = storedToDraft(found);
    return (
      <div className="card-surface mt-8 rounded-2xl p-6 sm:p-8">
        <h2 className="font-display text-2xl tracking-wide">You have one on the go</h2>
        <p className="mt-2 text-sm text-muted">
          Saved {howLongAgo(found.savedAt)} on this device: {draftSummary(preview)}.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={resume}
            className="btn-flame rounded-full px-6 py-3 text-xs font-semibold tracking-wide uppercase"
          >
            Pick up where I left off
          </button>
          <button
            type="button"
            onClick={() => void startFresh()}
            disabled={clearing}
            className="border-border-strong rounded-full border px-6 py-3 text-xs font-semibold tracking-wide text-muted uppercase hover:text-foreground disabled:opacity-50"
          >
            {clearing ? "Clearing…" : "Start a new one"}
          </button>
        </div>
        <p className="mt-4 text-xs text-muted">
          Starting a new one throws this away, photos included.
        </p>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-8">
      <Rail steps={steps} current={step} draft={draft} onJump={(i) => setStepIndex(i)} />

      <div className="card-surface mt-6 rounded-2xl p-6 sm:p-8">
        <p className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">
          Step {steps.indexOf(step) + 1} of {steps.length}
        </p>
        <h2 className="font-display mt-1 text-2xl tracking-wide">{STEP_TITLES[step]}</h2>

        <div className="mt-6">
          {step === "channels" && (
            <Channels draft={draft} set={set} />
          )}

          {step === "type" && (
            <div className="grid gap-3 sm:grid-cols-2">
              {ART_PRODUCT_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => chooseType(t.id)}
                  aria-pressed={draft.type === t.id}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    draft.type === t.id
                      ? "border-flame-2 bg-flame-2/10"
                      : "border-border-strong hover:border-flame-2/60"
                  }`}
                >
                  <span className="font-display block text-lg tracking-wide">{t.label}</span>
                  <span className="mt-1 block text-xs text-muted">{t.blurb}</span>
                </button>
              ))}
            </div>
          )}

          {step === "photos" && (
            <Photos
              draft={draft}
              busy={busy}
              errors={photoErrors}
              onPick={onPickPhotos}
              onRemove={removePhoto}
              savedPhotos={savedPhotos}
              onRemoveSaved={(url) =>
                setSavedPhotos((held) => held.filter((u) => u !== url))
              }
              onScale={(key) =>
                edit((d) => ({
                  ...d,
                  photos: d.photos.map((p) => ({ ...p, showsScale: p.key === key })),
                }))
              }
            />
          )}

          {step === "details" && <Details draft={draft} set={set} setOneOfOne={setOneOfOne} />}

          {step === "pricing" && (
            <Pricing
              draft={draft}
              setVariant={setVariant}
              onAdd={() =>
                edit((d) => ({
                  ...d,
                  variants: [
                    ...d.variants,
                    { key: newKey(), label: "", price: "", quantity: d.oneOfOne ? "1" : "" },
                  ],
                }))
              }
              onRemove={(key) =>
                edit((d) => ({ ...d, variants: d.variants.filter((v) => v.key !== key) }))
              }
              code={code}
            />
          )}

          {step === "shipping" && <Shipping draft={draft} set={set} />}

          {step === "where" && <WhereItSells draft={draft} set={set} />}

          {step === "promos" && <Promos draft={draft} set={set} />}

          {step === "preview" && <Preview draft={draft} checks={checks} />}
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-border pt-6">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={steps.indexOf(step) === 0}
            className="rounded-full border border-border-strong px-5 py-2.5 text-xs font-semibold tracking-wide uppercase transition-colors enabled:hover:border-flame-2/60 disabled:opacity-40"
          >
            Back
          </button>

          {/*
            The keys matter, and not for list order.

            Without them React sees a <button> in the same slot before
            and after the step changes, reconciles the two into ONE DOM
            node and simply swaps its type from "button" to "submit".
            The click still being dispatched on that node then finds a
            submit button under it, and the browser submits the form:
            pressing Next on the Promos step sent the listing. Distinct
            keys make them distinct nodes, so the click that advances
            dies with the button it landed on.
          */}
          {!atEnd ? (
            <button
              key="next"
              type="button"
              onClick={() => go(1)}
              disabled={!canAdvance}
              className="btn-flame rounded-full px-6 py-2.5 text-xs font-bold tracking-wide uppercase disabled:opacity-40"
            >
              Next
            </button>
          ) : (
            <button
              key="submit"
              type="submit"
              disabled={!ready || submitting}
              className="btn-flame rounded-full px-6 py-2.5 text-xs font-bold tracking-wide uppercase disabled:opacity-40"
            >
              {submitting ? "Sending…" : "Submit for review"}
            </button>
          )}

          {/* ON EVERY STEP, which is the point of it. A draft you
              could only save once it was finished would be no use:
              the reason to have one is somewhere to put work that is
              not finished. Quiet styling, because it is the safety
              net rather than the thing to press. */}
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={savingDraft || submitting}
            className="rounded-full border border-border-strong px-5 py-2.5 text-xs font-semibold tracking-wide uppercase transition-colors enabled:hover:border-flame-2/60 disabled:opacity-40"
          >
            {savingDraft ? "Saving…" : draftId ? "Save draft" : "Save as draft"}
          </button>

          {!canAdvance && !atEnd && (
            <span className="text-xs text-muted">
              {whatIsMissing(draft, step, savedPhotos.length)}
            </span>
          )}
          {atEnd && !ready && (
            <span className="text-xs text-muted">
              Fix the red lines above and this turns on.
            </span>
          )}

          {/* STOPPING IS NOT FAILING. Half the reasons somebody breaks
              off are physical: the piece needs photographing in
              daylight, they have to go and measure it, the price is a
              conversation with somebody else. The form should hold
              their place rather than make them choose between
              submitting something wrong and losing the lot.

              Pushed to the right so it reads as the quiet option next
              to Next, which is what it is. */}
          {draftsAvailable() && (
            <span className="ml-auto flex items-center gap-3 text-xs text-muted">
              {saveFailed ? (
                <span className="text-flame-ink">
                  This device will not keep a draft, so finish in one go.
                </span>
              ) : (
                savedAt !== null && <span>Saved {howLongAgo(savedAt)}</span>
              )}
              <Link
                href={portalPath("art")}
                className="border-border-strong rounded-full border px-4 py-2 font-semibold tracking-wide uppercase hover:text-foreground"
              >
                Finish later
              </Link>
            </span>
          )}
        </div>

        {draftsAvailable() && !saveFailed && (
          <p className="mt-3 text-xs text-muted">
            This is kept as you go, on this device, so you can close the page and come back to it.
            It is not submitted and nobody reviews it until you press the button above.
          </p>
        )}

        {sendError && (
          <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-4 rounded-lg border px-4 py-3 text-sm">
            {sendError}
          </p>
        )}
      </div>

      {/* No article in front of the label: "a Original art" and "a
          Jewelry" are both wrong, and the type names are a fixed list
          that cannot be bent into one grammar. */}
      {type && step !== "preview" && (
        <p className="mt-4 text-center text-xs text-muted">
          Listing: {type.label}. Change that on step 2.
        </p>
      )}
    </form>
  );
}


/** One line per step, so somebody can see where they are and go back. */
function Rail({
  steps,
  current,
  draft,
  onJump,
}: {
  steps: StepId[];
  current: StepId;
  draft: Draft;
  onJump: (index: number) => void;
}) {
  return (
    <ol className="flex flex-wrap gap-2">
      {steps.map((s, i) => {
        const done = stepComplete(draft, s);
        const here = s === current;
        return (
          <li key={s}>
            <button
              type="button"
              onClick={() => onJump(i)}
              aria-current={here ? "step" : undefined}
              className={`rounded-full border px-3 py-1.5 text-[0.65rem] font-semibold tracking-wide uppercase transition-colors ${
                here
                  ? "border-flame-2 bg-flame-2/15 text-flame-ink"
                  : done
                    ? "border-border-strong text-foreground"
                    : "border-border text-muted"
              }`}
            >
              {done && !here ? "✓ " : ""}
              {STEP_TITLES[s]}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function whatIsMissing(draft: Draft, step: StepId, savedPhotoCount: number): string {
  switch (step) {
    case "channels":
      return "Pick at least one.";
    case "type":
      return "Pick a type.";
    case "photos":
      return `${draft.photos.length + savedPhotoCount} of ${MIN_PHOTOS} photos.`;
    case "details":
      return "Title, story and materials are needed.";
    case "pricing":
      return "Every variant needs a price and a quantity.";
    case "shipping":
      return "Weight and box size are needed for a live postage rate.";
    default:
      return "";
  }
}

// --- Steps -----------------------------------------------------------

const INPUT =
  "mt-1 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-2.5 text-sm outline-none focus:border-flame-2";
const LABEL = "text-xs text-muted";

function BigChoice({
  on,
  onClick,
  title,
  blurb,
}: {
  on: boolean;
  onClick: () => void;
  title: string;
  blurb: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex-1 rounded-2xl border p-6 text-left transition-colors ${
        on ? "border-flame-2 bg-flame-2/10" : "border-border-strong hover:border-flame-2/60"
      }`}
    >
      <span className="font-display block text-xl tracking-wide">{title}</span>
      <span className="mt-2 block text-sm text-muted">{blurb}</span>
      <span className="mt-4 block text-xs font-semibold tracking-wide uppercase text-flame-ink">
        {on ? "Selected" : "Tap to select"}
      </span>
    </button>
  );
}

function Channels({ draft, set }: { draft: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void }) {
  const chosen = draft.sellsOnline || draft.sellsRetail;
  return (
    <>
      <p className="text-sm text-muted">
        Where should this piece be sold? Pick one or both. Everything after this is the same
        either way: the only thing that changes is what happens once it is approved.
      </p>
      <div className="mt-5 flex flex-col gap-4 sm:flex-row">
        <BigChoice
          on={draft.sellsRetail}
          onClick={() => set("sellsRetail", !draft.sellsRetail)}
          title="RETAIL"
          blurb="In the WHOADEGA and at events. Approval means bring it in, and we tag it and shelve it."
        />
        <BigChoice
          on={draft.sellsOnline}
          onClick={() => set("sellsOnline", !draft.sellsOnline)}
          title="ONLINE"
          blurb="On the shop, posted out. Live as soon as it is approved."
        />
      </div>
      {chosen && (
        <p className="mt-5 rounded-xl border border-border-strong bg-surface-raised p-4 text-sm">
          {fulfilmentSummary(draft)}
        </p>
      )}
    </>
  );
}

function Photos({
  draft,
  busy,
  errors,
  onPick,
  onRemove,
  onScale,
  savedPhotos,
  onRemoveSaved,
}: {
  draft: Draft;
  busy: boolean;
  errors: { name: string; reason: string }[];
  /** Already uploaded, on a draft being reopened. */
  savedPhotos: string[];
  onRemoveSaved: (url: string) => void;
  onPick: (files: FileList | null) => void;
  onRemove: (key: string) => void;
  onScale: (key: string) => void;
}) {
  return (
    <>
      <p className="text-sm text-muted">
        At least {MIN_PHOTOS}. The first is the clean product shot. Mark one that shows it in use
        or next to something for scale.
      </p>
      <p className="mt-2 text-xs text-muted">
        Any size, any shape. They are cropped to the shop&rsquo;s 4:5 from the middle and
        compressed here in your browser, so a photo straight off a phone, a square render or a
        wide one are all fine. Anything under {MIN_PHOTO_LONG_EDGE}px on the long side still
        works; it is flagged below so you can decide whether it looks good enough.
      </p>

      <label className={`${LABEL} mt-5 block`}>
        Add photos
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          onChange={(e) => {
            onPick(e.target.files);
            e.target.value = "";
          }}
          className="mt-1 w-full text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-surface-raised file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground"
        />
      </label>
      {busy && (
        <p className="mt-2 text-xs text-muted">
          Preparing… big photos take a few seconds each, and this all happens on your device.
        </p>
      )}

      {errors.length > 0 && (
        <ul className="mt-3 space-y-1">
          {errors.map((e) => (
            <li key={e.name} className="text-xs text-flame-ink">
              <strong>{e.name}</strong>: {e.reason}
            </li>
          ))}
        </ul>
      )}

      {/* ALREADY UPLOADED, on a draft being reopened. Shown apart
          from the ones chosen in this session and labelled as saved,
          because they behave differently: these cannot be re-cropped
          or re-compressed, they already exist in the artist's media
          library, and removing one here only takes it off the
          listing. */}
      {savedPhotos.length > 0 && (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {savedPhotos.map((url, i) => (
            <li key={url} className="rounded-xl border border-border-strong p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="aspect-[4/5] w-full rounded-lg object-cover" />
              <p className="mt-2 text-[0.65rem] text-muted">
                {i === 0 && draft.photos.length === 0 ? "Product shot" : `Saved photo ${i + 1}`}
              </p>
              <button
                type="button"
                onClick={() => onRemoveSaved(url)}
                className="mt-1 text-[0.65rem] text-muted underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {draft.photos.length > 0 && (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {draft.photos.map((p, i) => (
            <li key={p.key} className="rounded-xl border border-border-strong p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.previewUrl} alt="" className="aspect-[4/5] w-full rounded-lg object-cover" />
              <p className="mt-2 text-[0.65rem] text-muted">
                {i === 0 ? "Product shot" : `Photo ${i + 1}`} · {Math.round(p.bytes / 1024)}KB
              </p>
              {/* Said per photo, not just once on the preview, so it is
                  obvious WHICH one is soft while they can still swap it. */}
              {isLowResolution(p.sourceLongEdge) && (
                <p className="text-flame-ink mt-0.5 text-[0.65rem]">
                  {p.sourceLongEdge}px · may look soft
                </p>
              )}
              <label className="mt-1 flex items-center gap-1.5 text-[0.65rem] text-muted">
                <input
                  type="radio"
                  name="scale-photo"
                  checked={p.showsScale}
                  onChange={() => onScale(p.key)}
                />
                In use / to scale
              </label>
              <button
                type="button"
                onClick={() => onRemove(p.key)}
                className="mt-1 text-[0.65rem] font-semibold tracking-wide text-muted underline uppercase"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Details({
  draft,
  set,
  setOneOfOne,
}: {
  draft: Draft;
  set: <K extends keyof Draft>(k: K, v: Draft[K]) => void;
  setOneOfOne: (on: boolean) => void;
}) {
  const type = artProductType(draft.type);
  const storyLen = draft.story.trim().length;
  return (
    <div className="grid gap-4">
      <label className={LABEL}>
        Title
        <input
          type="text"
          value={draft.name}
          onChange={(e) => set("name", e.target.value)}
          className={INPUT}
          placeholder="What it is called"
        />
      </label>

      <label className={LABEL}>
        Story
        <textarea
          value={draft.story}
          onChange={(e) => set("story", e.target.value)}
          rows={4}
          className={INPUT}
          placeholder="What it is, how it was made, why it exists."
        />
        <span className={storyLen > STORY_MAX || (storyLen > 0 && storyLen < STORY_MIN) ? "text-flame-ink" : ""}>
          {storyLen}/{STORY_MAX} · {STORY_MIN} minimum
        </span>
      </label>

      <label className={LABEL}>
        Materials
        <input
          type="text"
          value={draft.materials}
          onChange={(e) => set("materials", e.target.value)}
          className={INPUT}
          placeholder="Acrylic on birch panel"
        />
      </label>

      <label className={LABEL}>
        Care <span className="text-muted">(optional)</span>
        <input
          type="text"
          value={draft.care}
          onChange={(e) => set("care", e.target.value)}
          className={INPUT}
          placeholder="Wipe with a dry cloth. Keep out of direct sun."
        />
      </label>

      {type && type.fields.length > 0 && (
        <fieldset className="rounded-xl border border-border-strong p-4">
          <legend className="px-2 text-xs font-semibold tracking-wide text-muted uppercase">
            {type.label}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {type.fields.map((f) => (
              <label key={f.id} className={LABEL}>
                {f.label}
                {!f.required && <span className="text-muted"> (optional)</span>}
                {f.kind === "select" ? (
                  <select
                    value={draft.typeFields[f.id] ?? ""}
                    onChange={(e) => set("typeFields", { ...draft.typeFields, [f.id]: e.target.value })}
                    className={INPUT}
                  >
                    <option value="">Choose…</option>
                    {f.options?.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={f.kind === "number" ? "number" : "text"}
                    min={f.min}
                    max={f.max}
                    value={draft.typeFields[f.id] ?? ""}
                    onChange={(e) => set("typeFields", { ...draft.typeFields, [f.id]: e.target.value })}
                    className={INPUT}
                  />
                )}
                {f.hint && <span className="mt-1 block text-[0.65rem] text-muted">{f.hint}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex items-start gap-3 rounded-xl border border-border-strong p-4">
        <input
          type="checkbox"
          checked={draft.oneOfOne}
          onChange={(e) => setOneOfOne(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          <span className="block text-sm font-semibold">One of one</span>
          <span className="mt-1 block text-xs text-muted">
            There will never be another. Locks every quantity to 1.
          </span>
        </span>
      </label>
    </div>
  );
}

function Pricing({
  draft,
  setVariant,
  onAdd,
  onRemove,
  code,
}: {
  draft: Draft;
  setVariant: (key: string, patch: Partial<{ label: string; price: string; quantity: string }>) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
  code: string;
}) {
  const type = artProductType(draft.type);
  return (
    <>
      {type && (
        <p className="text-sm text-muted">
          {type.label} usually goes for{" "}
          <strong className="text-foreground">
            {formatCents(type.priceHintCents.low)}–{formatCents(type.priceHintCents.high)}
          </strong>
          . A price outside that is fine; it just gets a note for the reviewer.
        </p>
      )}

      <ul className="mt-5 space-y-3">
        {draft.variants.map((v) => (
          <li key={v.key} className="grid gap-3 rounded-xl border border-border-strong p-3 sm:grid-cols-[1fr_7rem_6rem_auto] sm:items-end">
            <label className={LABEL}>
              Option
              <input
                type="text"
                value={v.label}
                onChange={(e) => setVariant(v.key, { label: e.target.value })}
                className={INPUT}
                placeholder="M"
              />
            </label>
            <label className={LABEL}>
              Price (USD)
              <input
                type="number"
                step="0.01"
                min="0"
                value={v.price}
                onChange={(e) => setVariant(v.key, { price: e.target.value })}
                className={INPUT}
              />
            </label>
            <label className={LABEL}>
              Qty
              <input
                type="number"
                min="0"
                step="1"
                value={v.quantity}
                disabled={draft.oneOfOne}
                onChange={(e) => setVariant(v.key, { quantity: e.target.value })}
                className={`${INPUT} disabled:opacity-60`}
              />
            </label>
            <button
              type="button"
              onClick={() => onRemove(v.key)}
              className="mb-1 text-xs font-semibold tracking-wide text-muted underline uppercase"
            >
              Remove
            </button>
            <p className="font-mono-code text-[0.65rem] text-muted sm:col-span-4">
              SKU {skuPreview(code, v.label)}
            </p>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={onAdd}
        className="mt-3 rounded-full border border-border-strong px-4 py-2 text-xs font-semibold tracking-wide uppercase transition-colors hover:border-flame-2/60"
      >
        Add an option
      </button>

      <p className="mt-4 text-xs text-muted">
        The number in the SKU is assigned when you submit, so it cannot clash with another
        listing.
      </p>
    </>
  );
}

/** What the SKU will look like. The real one is minted server-side. */
function skuPreview(code: string, label: string): string {
  const part = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 8) || "STD";
  return `AC-${part(code)}-####-${part(label)}`;
}

function Shipping({ draft, set }: { draft: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void }) {
  return (
    <>
      <p className="text-sm text-muted">
        Packed weight and box size, so the shop can quote a real postage rate instead of guessing.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className={LABEL}>
          Packed weight (grams)
          <input
            type="number"
            min="1"
            value={draft.weightGrams}
            onChange={(e) => set("weightGrams", e.target.value)}
            className={INPUT}
          />
        </label>
        <label className={LABEL}>
          Processing time (days)
          <input
            type="number"
            min="1"
            value={draft.processingDays}
            onChange={(e) => set("processingDays", e.target.value)}
            className={INPUT}
          />
        </label>
      </div>

      <fieldset className="mt-4 rounded-xl border border-border-strong p-4">
        <legend className="px-2 text-xs font-semibold tracking-wide text-muted uppercase">
          Box, in centimetres
        </legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {([["pkgL", "Length"], ["pkgW", "Width"], ["pkgH", "Height"]] as const).map(([key, label]) => (
            <label key={key} className={LABEL}>
              {label}
              <input
                type="number"
                min="1"
                value={draft[key]}
                onChange={(e) => set(key, e.target.value)}
                className={INPUT}
              />
            </label>
          ))}
        </div>
      </fieldset>

      <label className="mt-4 flex items-start gap-3 rounded-xl border border-border-strong p-4">
        <input
          type="checkbox"
          checked={draft.fragile}
          onChange={(e) => set("fragile", e.target.checked)}
          className="mt-0.5"
        />
        <span>
          <span className="block text-sm font-semibold">Fragile</span>
          <span className="mt-1 block text-xs text-muted">
            Packed with more care, and marked on the label.
          </span>
        </span>
      </label>
    </>
  );
}

/**
 * WHO POSTS IT, SAID RATHER THAN ASKED.
 *
 * This step used to be two checkboxes, "ships from me" and "request
 * consignment", and they could disagree with the channels on screen
 * one: a piece marked RETAIL and "ships from me" is a piece in two
 * places at once, and the artist had no way to know which of their two
 * answers the shop would act on. It follows from the channels, so it is
 * now stated.
 */
function WhereItSells({ draft, set }: { draft: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void }) {
  const whoa = fulfilledBy(draft) === "WHOA";
  return (
    <>
      <p className="text-sm text-muted">
        This follows from where it sells, so there is nothing to pick here. It is worth reading
        once, because it is how you get paid.
      </p>

      <div className="mt-5 rounded-xl border border-border-strong bg-surface-raised p-5">
        <p className="font-display text-lg tracking-wide">
          {whoa ? "We send it" : "You send it"}
        </p>
        <p className="mt-2 text-sm">{fulfilmentSummary(draft)}</p>
        <ul className="mt-4 space-y-2 text-sm text-muted">
          {whoa ? (
            <>
              <li>• Your stock sits in the WHOADEGA, so handing it over is all you do.</li>
              {draft.sellsOnline ? (
                <>
                  <li>• We pack and post anything sold online, out of that same stock.</li>
                  <li>
                    • We buy the box and the postage, and we keep what the buyer paid for shipping.
                  </li>
                  <li>
                    • You are paid your share of the piece itself, exactly as you would be on a sale
                    over the counter. Nothing is deducted for this.
                  </li>
                </>
              ) : (
                <>
                  <li>• It is sold over the counter, so there is no postage involved at all.</li>
                  <li>• You are paid your share of each one as it sells.</li>
                </>
              )}
            </>
          ) : (
            <>
              <li>• You keep the stock and post it yourself when it sells.</li>
              <li>• The shipping the buyer paid is passed on to you in full, on top of your share.</li>
              <li>• That is why the last screen asked for a weight and a box: it is what we quote from.</li>
            </>
          )}
        </ul>
      </div>

      {draft.sellsRetail && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted">
            Once this is approved you can bring it in whenever suits. We count it in, tag it with its
            QR code and put it out. Nothing sits on a shelf before you have handed it over.
          </p>
          <label className={LABEL}>
            Anything staff should know about dropping it off{" "}
            <span className="text-muted">(optional)</span>
            <input
              type="text"
              value={draft.consignmentNote}
              onChange={(e) => set("consignmentNote", e.target.value)}
              className={INPUT}
              placeholder="I can drop off most weekday afternoons"
            />
          </label>
        </div>
      )}
    </>
  );
}

function Promos({ draft, set }: { draft: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void }) {
  return (
    <>
      {/*
        DISCOUNTS ONLY. This used to ask about gift cards in the same
        breath, which made it look as though opting out would stop
        somebody paying with a gift card or store credit. It never did,
        and it should not: those are ways of paying, not a reduction in
        price, and the piece is sold for its full amount either way.
        The only real question is whether it joins a sale.
      */}
      <p className="text-sm text-muted">
        WHOA runs sitewide sales now and then. Taking part means your piece can be discounted
        during one, and the reduction comes out of your share.
      </p>
      <div className="mt-5 flex flex-col gap-4 sm:flex-row">
        <BigChoice
          on={draft.promosOptIn}
          onClick={() => set("promosOptIn", true)}
          title="Yes, include it"
          blurb="It can be discounted when there is a sale on."
        />
        <BigChoice
          on={!draft.promosOptIn}
          onClick={() => set("promosOptIn", false)}
          title="No, full price"
          blurb="Never discounted. This is what most consignment work does."
        />
      </div>
      <p className="mt-4 text-xs text-muted">
        Either way it can be bought with a gift card or store credit. Those are just ways of
        paying: you are paid the same.
      </p>
    </>
  );
}

function Preview({ draft, checks }: { draft: Draft; checks: Check[] }) {
  const type = artProductType(draft.type);
  const priced = draft.variants.filter((v) => dollarsToCents(v.price) > 0);
  const from = priced.length > 0 ? Math.min(...priced.map((v) => dollarsToCents(v.price))) : 0;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <div>
        <p className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">
          As a buyer will see it
        </p>

        <div className="mt-3 grid gap-5 sm:grid-cols-2">
          <div>
            {draft.photos[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={draft.photos[0].previewUrl}
                alt=""
                className="aspect-[4/5] w-full rounded-xl object-cover"
              />
            ) : (
              <div className="aspect-[4/5] w-full rounded-xl border border-border-strong" />
            )}
            {draft.photos.length > 1 && (
              <div className="mt-2 grid grid-cols-4 gap-2">
                {draft.photos.slice(1).map((p) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={p.key} src={p.previewUrl} alt="" className="aspect-[4/5] w-full rounded-lg object-cover" />
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="font-display text-2xl tracking-wide">{draft.name || "Untitled"}</h3>
            {from > 0 && (
              <p className="mt-1 text-lg">
                {priced.length > 1 ? "From " : ""}
                {formatCents(from)}
              </p>
            )}
            {draft.oneOfOne && (
              <p className="text-flame-ink mt-2 text-xs font-semibold tracking-wide uppercase">
                One of one
              </p>
            )}
            {draft.story && <p className="mt-3 text-sm leading-relaxed text-muted">{draft.story}</p>}

            <dl className="mt-4 space-y-1 text-xs">
              {draft.materials && <Row label="Materials" value={draft.materials} />}
              {draft.care && <Row label="Care" value={draft.care} />}
              {type?.fields.map((f) => {
                const v = draft.typeFields[f.id];
                if (!v || !String(v).trim()) return null;
                return <Row key={f.id} label={f.label} value={`${v}${f.suffix ? ` ${f.suffix}` : ""}`} />;
              })}
            </dl>

            {priced.length > 1 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {priced.map((v) => (
                  <li
                    key={v.key}
                    className="rounded-full border border-border-strong px-3 py-1 text-xs"
                  >
                    {v.label} · {formatCents(dollarsToCents(v.price))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <ChecksPanel checks={checks} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ChecksPanel({ checks }: { checks: Check[] }) {
  return (
    <aside>
      <ChecksList checks={checks} />
    </aside>
  );
}
