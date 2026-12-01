/**
 * Whether we are taking Sell For Us applications.
 *
 * The events crew is a fixed number of people who have to be booked,
 * briefed and paid for every pop up and festival we run. When it is
 * full, taking applications is collecting hope we cannot answer, and
 * an application nobody replies to costs more goodwill than a shut
 * door that explains itself.
 *
 * In one place because "closed" has to be told the same way in every
 * one of them, and because a visitor who finds one entrance still open
 * has effectively found the whole thing open. Opening it again is
 * flipping the boolean below to true, and nothing else: the form, its
 * server action, the page's metadata and the sitemap entry all read
 * from here.
 *
 * Deliberately NOT part of LOCKED_ROUTES, for the same reason the
 * Music Collective is not. That list padlocks a whole section out of
 * the nav; here the page stays reachable and worth reaching, because
 * the newsletter signup on it is how anybody finds out we reopened.
 */
export const SELL_FOR_US_APPLICATIONS_OPEN = false;

/** Next to the padlock, wherever a way in used to be. */
export const SELL_FOR_US_CLOSED_LABEL = "Applications closed";

/** The short version, for a tile or a line in a paragraph. */
export const SELL_FOR_US_CLOSED_BLURB =
  "Our events crew is full right now, so we have stopped taking applications. " +
  "We reopen when spots come up, and there is no date for that yet.";

/**
 * What to say above the signup on the shut door.
 *
 * The newsletter rather than a dead end: interest that turns up at a
 * closed door is worth keeping hold of, and when there is no date to
 * give, "we will tell you" is the only honest answer.
 */
export const SELL_FOR_US_CLOSED_CTA =
  "Leave your email and we will tell you the day it opens again.";
