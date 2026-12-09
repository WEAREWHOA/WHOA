import type { MediaItem, MediaKind } from "@/lib/mediaKinds";

/**
 * How two panels on one page hear about each other.
 *
 * The event editor has a flyer picker near the top and the uploads
 * panel underneath it. They are separate islands by design: the editor
 * is a long server-rendered form and the panel is interactive, and
 * wrapping the whole page in one client component to let them share a
 * `useState` would make every field in that form a client field for the
 * sake of a thumbnail strip.
 *
 * They do have to agree, though. Uploading a flyer and then not finding
 * it in the picker is exactly the dead end this was all meant to fix,
 * and now that the upload no longer reloads the page, nothing else
 * would tell the picker.
 *
 * So the panel says what changed and anyone who cares listens. One
 * event, one direction, no shared store: the window is already the
 * thing both islands have in common.
 */
export const MEDIA_CHANGED_EVENT = "whoa:media-changed";

export interface MediaChangedDetail {
  kind: MediaKind;
  /** Newly uploaded, newest first. */
  added?: MediaItem[];
  /** Gone. Sent as the URL because that is what a picker holds. */
  removedUrl?: string;
}
