import { saveArtProfileAction } from "@/lib/actions";
import type { ArtProfile } from "@/lib/artCollective";

/**
 * The artist's own page, as they edit it.
 *
 * Lifted out of the ART tab, where it was a tall form sitting between
 * the stats and the submissions and pushing both out of view. The tab
 * now has a SETTINGS button and this lives behind it, which is also
 * where somebody looks for it: a profile is set up once and touched
 * rarely, and the tab is for the work.
 */

const LINK_LABELS = ["Instagram", "Etsy", "Website", "TikTok"] as const;

const FIELD =
  "mt-2 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm outline-none focus:border-flame-2";

export default function ArtProfileForm({
  code,
  profile,
}: {
  code: string;
  profile?: ArtProfile;
}) {
  const linkByLabel = new Map((profile?.links ?? []).map((link) => [link.label, link.url]));

  return (
    <form action={saveArtProfileAction} className="mt-6 flex flex-col gap-4">
      <input type="hidden" name="code" value={code} />

      {profile?.profileImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={profile.profileImageUrl}
          alt=""
          className="h-20 w-20 rounded-full border border-border-strong object-cover"
        />
      )}

      <div>
        <label htmlFor="profileImage" className="text-sm font-medium">
          Profile photo <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id="profileImage"
          name="profileImage"
          type="file"
          accept="image/*"
          className="mt-2 w-full text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-surface-raised file:px-4 file:py-2 file:text-sm file:font-medium file:text-foreground"
        />
      </div>

      <div>
        <label htmlFor="artistName" className="text-sm font-medium">
          Artist name
        </label>
        <input
          id="artistName"
          name="artistName"
          type="text"
          required
          defaultValue={profile?.artistName ?? ""}
          className={FIELD}
        />
      </div>

      <div>
        <label htmlFor="medium" className="text-sm font-medium">
          Medium <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id="medium"
          name="medium"
          type="text"
          defaultValue={profile?.medium ?? ""}
          className={FIELD}
        />
      </div>

      <div>
        <label htmlFor="tagline" className="text-sm font-medium">
          Tagline <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id="tagline"
          name="tagline"
          type="text"
          defaultValue={profile?.tagline ?? ""}
          className={FIELD}
        />
      </div>

      <div>
        <label htmlFor="bio" className="text-sm font-medium">
          Bio
        </label>
        <textarea
          id="bio"
          name="bio"
          rows={4}
          defaultValue={profile?.bio ?? ""}
          className={`${FIELD} resize-none`}
        />
      </div>

      <div>
        <span className="text-sm font-medium">Links</span>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {LINK_LABELS.map((label) => (
            <div key={label}>
              <label htmlFor={`link${label}`} className="text-xs text-muted">
                {label}
              </label>
              <input
                id={`link${label}`}
                name={`link${label}`}
                type="url"
                placeholder="https://"
                defaultValue={linkByLabel.get(label) ?? ""}
                className="mt-1 w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-2.5 text-sm outline-none focus:border-flame-2"
              />
            </div>
          ))}
        </div>
      </div>

      <button
        type="submit"
        className="btn-flame self-start rounded-full px-6 py-2.5 text-sm font-bold tracking-wide uppercase"
      >
        Save profile
      </button>
    </form>
  );
}
