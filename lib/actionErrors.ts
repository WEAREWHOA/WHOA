/**
 * Reading a Server Action's rejection.
 *
 * A client component that calls a Server Action imperatively, rather
 * than through a form's action or useActionState, has to catch the
 * promise itself, and two of the things it catches are not failures at
 * all. Getting either wrong is worse than a crash, because the person
 * is told something untrue about work they just did:
 *
 *   A redirect     is thrown, not returned. Reported as an error, it
 *                  tells somebody their submission failed at the exact
 *                  moment it succeeded and the page is navigating away.
 *
 *   A stale build  is a page left open across a deploy, calling an
 *                  action id that no longer exists. Reported as a
 *                  failure it looks like the shop is broken, when a
 *                  reload fixes it and nothing was wrong.
 *
 * Pure and shared, so the next form to need them does not write its
 * own slightly different version. Exercised directly, because these
 * are string tests against strings Next owns and can reword.
 */

/**
 * A redirect on its way out.
 *
 * `includes`, not `startsWith`. The digest is
 * `NEXT_REDIRECT;replace;/path;307;` and nothing else in this app
 * produces that substring, while the exact prefix has moved between
 * Next versions. The cost of being too strict here is telling an
 * artist their listing did not save when it did.
 */
export function isRedirectError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const digest = (err as { digest?: unknown }).digest;
  return typeof digest === "string" && digest.includes("NEXT_REDIRECT");
}

/**
 * Where a redirect was heading.
 *
 * A redirect's digest carries the URL, which is the only thing on the
 * client that can tell "we saved it, off you go" from "we refused it,
 * here is why" — both of which leave the action by throwing a
 * redirect, and both of which otherwise look identical from a
 * `.catch`. The wizard needs the difference to know whether it may
 * throw away the artist's draft.
 *
 * Returns the path, or nothing when this was not a redirect at all.
 */
export function redirectTarget(err: unknown): string | undefined {
  if (!isRedirectError(err)) return undefined;
  const digest = String((err as { digest: string }).digest);
  // NEXT_REDIRECT;<type>;<url>;<status>;
  const parts = digest.split(";");
  const url = parts.find((part) => part.startsWith("/") || part.startsWith("http"));
  return url || undefined;
}

/**
 * A page open across a deploy, calling an action that is gone.
 *
 * Every Server Action is addressed by an id baked into the build, and
 * a new build mints new ids, so a tab left open calls an id the server
 * no longer knows. Next surfaces it as "Failed to find Server Action"
 * and its own guidance is to offer a retry rather than a hard failure,
 * because a reload genuinely recovers it.
 *
 * Matched on the message, loosely, because there is no code and the
 * wording has moved. A false positive costs a suggestion to reload,
 * which is good advice after a failed submit regardless.
 */
export function isStaleActionError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? "");
  return /failed to find server action|server action .* (?:was )?not found/i.test(message);
}
