import Link from "next/link";

import ProductWizard from "@/components/artCollective/wizard/ProductWizard";
import { canSubmitProducts, getArtProfile, getLiveTitlesForAccount } from "@/lib/artCollective";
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
export default async function PortalArtNewProductPage() {
  const { account } = await requirePortalTab("art");

  // The tab itself is enough to see the ART page; submitting into the
  // shop is a separate permission, and the wizard is nothing but a
  // submission.
  if (!canSubmitProducts(account.permissions)) redirect(portalPath("art"));

  const [profile, existingTitles] = await Promise.all([
    getArtProfile(account.code),
    getLiveTitlesForAccount(account.code).catch(() => [] as string[]),
  ]);

  return (
    <div className="mx-auto w-full max-w-4xl pb-16">
      <Link
        href={portalPath("art")}
        className="text-xs font-semibold tracking-wide text-muted uppercase hover:underline"
      >
        ← Back to the ART tab
      </Link>

      <h1 className="font-display mt-4 text-3xl tracking-wide sm:text-4xl">Add a product</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        {profile?.artistName ? `${profile.artistName}, ` : ""}this takes about five minutes. Every
        screen only asks what applies to the kind of thing you are listing, and the last one shows
        you exactly what a buyer and a reviewer will see.
      </p>

      <ProductWizard code={account.code} existingTitles={existingTitles} />
    </div>
  );
}
