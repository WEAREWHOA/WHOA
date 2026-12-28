import Link from "next/link";

import ProductWizard from "@/components/artCollective/wizard/ProductWizard";
import { canSubmitProducts, getArtProfile, getLiveTitlesForAccount } from "@/lib/artCollective";
import { checkWizardHealth } from "@/lib/artWizardHealth";
import { getDraft } from "@/lib/artDrafts";
import { savedToDraft } from "@/components/artCollective/wizard/fromSaved";
import { portalPath } from "@/lib/portalNav";
import { requirePortalTab } from "@/lib/portalAccess";
import { redirect } from "next/navigation";

export const metadata = {
  title: "Add a product · WHOA Art Collective",
};

/**
 * The wizard's own page, rather than a section of the ART tab.
 *
 * Nine screens do not belong inside a tab that is also showing a
 * profile form, a stats row and a pipeline: the artist is doing one
 * thing for the next five minutes and the page should be that thing.
 * It still sits under /portal, so the portal shell, its nav and its
 * auth all apply unchanged.
 */
export default async function PortalArtNewProductPage(
  props: PageProps<"/portal/art/new">,
) {
  const access = await requirePortalTab("art");
  const { account } = access;
  // Whoever can clear a database problem, as opposed to whoever is
  // merely blocked by one.
  const isStaff = access.can["art-admin"] || account.isSuperAdmin;

  // The tab itself is enough to see the ART page; submitting into the
  // shop is a separate permission, and the wizard is nothing but a
  // submission.
  if (!canSubmitProducts(account.permissions)) redirect(portalPath("art"));

  // Reopening a saved draft, when one was asked for. Scoped to the
  // owner inside getDraft, so a draft id in somebody else's URL finds
  // nothing rather than somebody else's work.
  const params = await props.searchParams;
  const wanted = typeof params.draft === "string" ? params.draft : "";
  const saved = wanted
    ? await getDraft(account.code, wanted).catch((err) => {
        console.error("Couldn't open that draft:", err);
        return undefined;
      })
    : undefined;
  const reopened = saved ? savedToDraft(saved) : null;

  const [profile, existingTitles, health] = await Promise.all([
    getArtProfile(account.code),
    getLiveTitlesForAccount(account.code).catch(() => [] as string[]),
    // CHECKED BEFORE THEY START, not after. If the shop cannot take a
    // submission today, the worst moment to find out is on the last
    // screen with five minutes of typing and three photos behind you.
    // See lib/artWizardHealth.ts.
    checkWizardHealth().catch(() => ({ ok: true }) as const),
  ]);

  return (
    <div className="mx-auto w-full max-w-4xl pb-16">
      <Link
        href={portalPath("art")}
        className="text-xs font-semibold tracking-wide text-muted uppercase hover:underline"
      >
        ← Back to the ART tab
      </Link>

      <h1 className="font-display mt-4 text-3xl tracking-wide sm:text-4xl">
        {saved ? "Carry on with a draft" : "Add a product"}
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        {profile?.artistName ? `${profile.artistName}, ` : ""}this takes about five minutes. Every
        screen only asks what applies to the kind of thing you are listing, and the last one shows
        you exactly what a buyer and a reviewer will see.
      </p>

      {!health.ok && (
        <div className="border-flame-1/40 bg-flame-1/10 mt-6 rounded-xl border px-5 py-4">
          <p className="text-flame-ink text-sm font-semibold">
            Submissions are not going through right now.
          </p>
          <p className="mt-1 text-sm">{health.message}</p>
          {/* The one line that fixes it, for whoever can. Shown only to
              somebody who already holds the keys to the shop: an
              artist does not need to read about PostgREST, and the
              person who can clear it should not have to ask us what
              to run. */}
          {health.fix && isStaff && (
            <p className="border-border-strong mt-3 rounded-lg border bg-surface-raised px-3 py-2 font-mono text-xs">
              {health.fix}
            </p>
          )}
          <p className="mt-2 text-xs text-muted">
            You can still fill this in and see what it will look like. Nothing will save until the
            above is sorted, so it is worth waiting rather than typing it twice.
          </p>
        </div>
      )}

      {wanted && !saved && (
        <p className="mt-6 rounded-lg border border-border px-4 py-3 text-sm text-muted">
          That draft is not there any more. It may already have been submitted. This is a blank
          one.
        </p>
      )}

      <ProductWizard
        code={account.code}
        existingTitles={existingTitles}
        draftId={saved?.id}
        initialDraft={reopened?.draft}
        initialSavedPhotos={reopened?.savedPhotos}
      />
    </div>
  );
}
