import Link from "next/link";

import ArtProfileForm from "@/components/artCollective/ArtProfileForm";
import MediaManager from "@/components/portal/MediaManager";
import PortalNotices, { flag, text, type PortalSearchParams } from "@/components/portal/PortalNotices";
import { getArtProfile } from "@/lib/artCollective";
import { allowedKinds, listMedia } from "@/lib/media";
import { portalPath } from "@/lib/portalNav";
import { requirePortalTab } from "@/lib/portalAccess";

export const metadata = {
  title: "Art Collective settings · WHOA",
};

const ERROR_MESSAGES: Record<string, string> = {
  missing: "Artist name is required.",
  server: "Something went wrong saving your profile — try again.",
};

/**
 * The artist's profile, on its own page.
 *
 * It used to be a tall form in the middle of the ART tab, between the
 * sales figures and the submissions, pushing both off the screen for
 * something that is filled in once and then left alone. The tab has a
 * SETTINGS button now and this is what it opens.
 */
export default async function PortalArtSettingsPage(
  props: PageProps<"/portal/art/settings">,
) {
  const { account } = await requirePortalTab("art");
  const params = (await props.searchParams) as PortalSearchParams;

  const [profile, media] = await Promise.all([
    getArtProfile(account.code),
    listMedia(account.code).catch(() => []),
  ]);

  const saved = flag(params, "artSaved");
  const photoError = flag(params, "artPhotoError");
  const error = text(params, "artError");
  const errorMessage = error ? (ERROR_MESSAGES[error] ?? ERROR_MESSAGES.server) : null;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link
        href={portalPath("art")}
        className="text-xs font-semibold tracking-wide text-muted uppercase hover:underline"
      >
        ← Back to the ART tab
      </Link>

      <h1 className="font-display mt-4 text-3xl tracking-wide">Your Art Collective profile</h1>
      <p className="mt-2 text-sm text-muted">
        This is what shows on your artist page. Keep it up to date any time.
      </p>

      {saved && (
        <p className="border-flame-2/40 bg-flame-2/10 text-flame-ink mt-5 rounded-lg border px-4 py-2 text-sm">
          Profile saved.
        </p>
      )}
      {/* Shown alongside the success notice, not instead of it: the text
          saved, the image did not, and saying only "saved" would be a
          lie. */}
      {saved && photoError && (
        <div className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-4 rounded-xl border px-5 py-4 text-sm">
          Your details saved, but the image couldn&apos;t be uploaded. Try again with a smaller JPG
          or PNG. If it keeps failing, tell us at info@wearewhoa.com and we&apos;ll sort it out.
        </div>
      )}
      {errorMessage && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-5 rounded-lg border px-4 py-3 text-sm">
          {errorMessage}
        </p>
      )}

      <ArtProfileForm code={account.code} profile={profile} />

      {/* The uploads panel, here with the profile rather than on the
          tab: both are the artist's setup, and both were pushing the
          sales figures and the queue down the page. */}
      {allowedKinds(account.permissions).includes("art") && (
        <MediaManager
          code={account.code}
          kind="art"
          items={media}
          returnTo="/portal/art/settings"
        />
      )}

      {/* Upload and delete both notice here without reloading, so this
          only ever fires on the no-JavaScript path. */}
      <PortalNotices params={params} />
    </div>
  );
}
