import Link from "next/link";
import { LockIcon } from "@/components/LockedBadge";
import { MUSIC_CLOSED_BLURB, MUSIC_CLOSED_CTA, MUSIC_CLOSED_LABEL } from "@/lib/musicOpenCall";

/**
 * The shut door, said once and reused.
 *
 * Shown wherever a way in used to be. It explains rather than just
 * refusing: somebody who reads why the collective is small is more
 * likely to come back for the next call than somebody who meets a
 * padlock and nothing else.
 */
export default function OpenCallNotice({
  tone = "page",
  showLabel = true,
  className = "",
}: {
  /**
   * "page" sits straight on the field; "surface" sits on a card.
   *
   * It was called "light" when the site was near-black and this was
   * the light thing on it. The name outlived the palette by about a
   * day: on the overworld the field is the light thing and the text
   * on it is ink, so a tone called "light" now meant white on cream.
   */
  tone?: "page" | "surface";
  /**
   * Off where the heading above already says it. A page titled
   * "Applications are closed" with "APPLICATIONS CLOSED" under it is a
   * stutter, not emphasis.
   */
  showLabel?: boolean;
  className?: string;
}) {
  const muted = tone === "page" ? "text-ink/70" : "text-muted";
  const strong = tone === "page" ? "text-ink" : "text-foreground";
  const border = tone === "page" ? "border-ink/20" : "border-border";

  return (
    <div className={`rounded-2xl border ${border} p-6 text-center ${className}`}>
      {showLabel && (
        <p
          className={`inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] uppercase ${strong}`}
        >
          <LockIcon className="h-3.5 w-3.5 shrink-0" />
          {MUSIC_CLOSED_LABEL}
        </p>
      )}
      <p className={`mx-auto max-w-md text-sm leading-relaxed ${showLabel ? "mt-3" : ""} ${muted}`}>
        {MUSIC_CLOSED_BLURB}
      </p>
      <Link
        href={MUSIC_CLOSED_CTA.href}
        className="btn-flame mt-5 inline-flex rounded-full px-6 py-3 text-sm font-semibold"
      >
        {MUSIC_CLOSED_CTA.label}
      </Link>
    </div>
  );
}
